import { createSession, setSessionCookie } from "@/lib/auth";
import { withDatabase } from "@/lib/database";
import { errorResponse, hasSameOrigin } from "@/lib/http";
import { verifyPassword } from "@/lib/passwords.mjs";
import {
  AuthRateLimitConfigurationError,
  consumeRateLimit,
  getClientAddress,
  rateLimitResponse,
} from "@/lib/auth-rate-limit";

const MAX_AUTH_REQUEST_BYTES = 8 * 1024;

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) return errorResponse("Request origin is not allowed.", 403);

  let clientLimit;
  try {
    clientLimit = await consumeRateLimit("login-ip", getClientAddress(request), 30, 15 * 60 * 1000);
  } catch (error) {
    if (error instanceof AuthRateLimitConfigurationError) {
      return errorResponse("Authentication is temporarily unavailable. Please contact the site administrator.", 503);
    }
    throw error;
  }
  if (!clientLimit.allowed) return rateLimitResponse(clientLimit.retryAfterSeconds);

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_AUTH_REQUEST_BYTES) {
    return errorResponse("The sign-in request is too large.", 413);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Enter your username or email and password.", 400);
  }
  if (!body || typeof body !== "object") return errorResponse("Enter your username or email and password.", 400);

  const { identity, password, adminOnly } = body as Record<string, unknown>;
  if (
    typeof identity !== "string" ||
    typeof password !== "string" ||
    (adminOnly !== undefined && typeof adminOnly !== "boolean") ||
    !identity.trim() ||
    identity.length > 254 ||
    !password ||
    password.length > 128
  ) {
    return errorResponse("Enter your username or email and password.", 400);
  }

  const normalizedIdentity = identity.trim().toLowerCase();
  const result = await withDatabase((database) => database.query<{
      id: string;
      password_hash: string;
      role: "admin" | "member";
      status: "approved" | "pending" | "rejected";
      username: string;
      full_name: string;
    }>(`
      SELECT id, password_hash, role, status, username, full_name
      FROM users
      WHERE username_normalized = $1 OR email = $2
      LIMIT 1
    `, [normalizedIdentity, normalizedIdentity]));
  const row = result.rows[0];

  if (!row || !(await verifyPassword(password, row.password_hash))) {
    const identityLimit = await consumeRateLimit("login-identity", normalizedIdentity, 10, 15 * 60 * 1000);
    if (!identityLimit.allowed) return rateLimitResponse(identityLimit.retryAfterSeconds);
    return errorResponse("The username or password is incorrect.", 401);
  }
  if (adminOnly && row.role !== "admin") {
    return errorResponse("The username or password is incorrect.", 401);
  }
  if (row.status === "pending") return errorResponse("Your registration is awaiting admin approval.", 403);
  if (row.status !== "approved") return errorResponse("This registration was not approved. Contact an administrator.", 403);

  const session = await createSession(row.id);
  await setSessionCookie(session.token, session.expiresAt);
  return Response.json({ user: { username: row.username, fullName: row.full_name, role: row.role } });
}
