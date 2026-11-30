import { createHmac } from "node:crypto";
import { withDatabase } from "@/lib/database";

declare global {
  var auraRateLimitCleanupAt: number | undefined;
}

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export class AuthRateLimitConfigurationError extends Error {
  constructor() {
    super("Authentication rate limiting is not configured.");
    this.name = "AuthRateLimitConfigurationError";
  }
}

export function getClientAddress(request: Request) {
  const address =
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!address || address.length > 128 || /[\r\n]/.test(address)) return "unknown";
  return address;
}

export async function consumeRateLimit(
  scope: string,
  principal: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const secret = process.env.AUTH_RATE_LIMIT_SECRET;
  if (!secret || secret.length < 32) {
    throw new AuthRateLimitConfigurationError();
  }

  const keyHash = createHmac("sha256", secret)
    .update(`${scope}:${principal}`)
    .digest("hex");
  const now = Date.now();
  return withDatabase(async (database) => {
    if (!globalThis.auraRateLimitCleanupAt || now - globalThis.auraRateLimitCleanupAt >= 15 * 60 * 1000) {
      await database.query(
        "DELETE FROM auth_rate_limits WHERE window_started_at <= $1",
        [now - 24 * 60 * 60 * 1000],
      );
      globalThis.auraRateLimitCleanupAt = now;
    }
    const result = await database.query<{
      window_started_at: string;
      request_count: number;
    }>(
      `INSERT INTO auth_rate_limits (key_hash, window_started_at, request_count)
       VALUES ($1, $2, 1)
       ON CONFLICT (key_hash) DO UPDATE SET
         window_started_at = CASE
           WHEN auth_rate_limits.window_started_at <= $2 - $3 THEN $2
           ELSE auth_rate_limits.window_started_at
         END,
         request_count = CASE
           WHEN auth_rate_limits.window_started_at <= $2 - $3 THEN 1
           ELSE auth_rate_limits.request_count + 1
         END
       RETURNING window_started_at, request_count`,
      [keyHash, now, windowMs],
    );

    const row = result.rows[0];
    if (!row) throw new Error("The authentication rate limiter did not return its updated state.");

    const windowStartedAt = Number(row.window_started_at);
    const retryAfterSeconds = Math.max(1, Math.ceil((windowStartedAt + windowMs - now) / 1000));
    return {
      allowed: row.request_count <= limit,
      retryAfterSeconds,
    };
  });
}

export function rateLimitResponse(retryAfterSeconds: number) {
  return Response.json(
    { error: "Too many attempts. Please wait before trying again." },
    {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(retryAfterSeconds),
      },
    },
  );
}
