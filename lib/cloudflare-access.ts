type AccessClaims = {
  iss?: unknown;
  aud?: unknown;
  sub?: unknown;
  exp?: unknown;
  nbf?: unknown;
};

type AccessJwk = JsonWebKey & { kid?: string };
type AccessAudience = "admin" | "member";

type AccessKeySet = {
  teamDomain: string;
  expiresAt: number;
  keys: AccessJwk[];
};

export type AccessVerification =
  | { ok: true }
  | { ok: false; status: 401 | 503; message: string };

let cachedKeySet: AccessKeySet | null = null;

function decodeBase64Url(value: string) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function parseJsonSegment<T>(value: string): T | null {
  try {
    return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as T;
  } catch {
    return null;
  }
}

function unauthorized(): AccessVerification {
  return { ok: false, status: 401, message: "A valid Cloudflare Access identity is required." };
}

function unavailable(): AccessVerification {
  return { ok: false, status: 503, message: "Cloudflare Access verification is not configured or available." };
}

async function getAccessKeys(teamDomain: string): Promise<AccessJwk[] | null> {
  if (cachedKeySet?.teamDomain === teamDomain && cachedKeySet.expiresAt > Date.now()) {
    return cachedKeySet.keys;
  }

  let response: Response;
  try {
    response = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
  } catch {
    return null;
  }
  if (!response.ok) return null;

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return null;
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    !("keys" in payload) ||
    !Array.isArray(payload.keys)
  ) {
    return null;
  }

  const keys = payload.keys.filter(
    (key): key is AccessJwk =>
      Boolean(key) &&
      typeof key === "object" &&
      "kid" in key &&
      typeof key.kid === "string" &&
      "kty" in key &&
      key.kty === "RSA",
  );
  if (!keys.length) return null;

  cachedKeySet = { teamDomain, keys, expiresAt: Date.now() + 5 * 60 * 1000 };
  return keys;
}

export async function verifyCloudflareAccess(
  headers: Headers,
  accessAudience: AccessAudience,
): Promise<AccessVerification> {
  if (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") {
    return { ok: true };
  }

  const teamDomain = process.env.CLOUDFLARE_ACCESS_TEAM_DOMAIN?.trim().toLowerCase();
  const audienceVariable = accessAudience === "admin"
    ? process.env.CLOUDFLARE_ACCESS_ADMIN_AUD
    : process.env.CLOUDFLARE_ACCESS_MEMBER_AUD;
  const audiences = audienceVariable?.split(",").map((value) => value.trim()).filter(Boolean);
  if (
    !teamDomain ||
    !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(teamDomain) ||
    !audiences?.length
  ) {
    return unavailable();
  }

  const token = headers.get("cf-access-jwt-assertion");
  if (!token || token.length > 16_384) return unauthorized();

  const segments = token.split(".");
  if (segments.length !== 3 || segments.some((segment) => !segment)) return unauthorized();

  const protectedHeader = parseJsonSegment<{ alg?: unknown; kid?: unknown }>(segments[0]);
  const claims = parseJsonSegment<AccessClaims>(segments[1]);
  if (
    !protectedHeader ||
    protectedHeader.alg !== "RS256" ||
    typeof protectedHeader.kid !== "string" ||
    !claims ||
    claims.iss !== `https://${teamDomain}` ||
    (typeof claims.aud === "string"
      ? !audiences.includes(claims.aud)
      : !Array.isArray(claims.aud) ||
        !claims.aud.some((claimAudience) =>
          typeof claimAudience === "string" && audiences.includes(claimAudience),
        )) ||
    typeof claims.sub !== "string" ||
    !claims.sub ||
    typeof claims.exp !== "number" ||
    !Number.isFinite(claims.exp) ||
    claims.exp <= Date.now() / 1000 ||
    (claims.nbf !== undefined &&
      (typeof claims.nbf !== "number" ||
        !Number.isFinite(claims.nbf) ||
        claims.nbf > Date.now() / 1000))
  ) {
    return unauthorized();
  }

  const keys = await getAccessKeys(teamDomain);
  if (!keys) return unavailable();
  const jwk = keys.find((key) => key.kid === protectedHeader.kid);
  if (!jwk) return unauthorized();

  let publicKey: CryptoKey;
  try {
    publicKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
  } catch {
    return unavailable();
  }

  let validSignature: boolean;
  try {
    validSignature = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      decodeBase64Url(segments[2]),
      new TextEncoder().encode(`${segments[0]}.${segments[1]}`),
    );
  } catch {
    return unauthorized();
  }

  return validSignature ? { ok: true } : unauthorized();
}

export async function requireCloudflareAccess(
  headers: Headers,
  accessAudience: AccessAudience,
): Promise<Response | null> {
  const verification = await verifyCloudflareAccess(headers, accessAudience);
  if (verification.ok) return null;

  return Response.json(
    { error: verification.message },
    { status: verification.status, headers: { "Cache-Control": "no-store" } },
  );
}
