import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import { verifyCloudflareAccess } from "./cloudflare-access.ts";

function createToken(privateKey, claims) {
  const protectedHeader = Buffer.from(JSON.stringify({ alg: "RS256", kid: "access-test-key" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const content = `${protectedHeader}.${payload}`;
  return `${content}.${sign("RSA-SHA256", Buffer.from(content), privateKey).toString("base64url")}`;
}

test("Cloudflare Access verification enforces issuer, audience, expiry, and signature", async () => {
  const teamDomain = "aura-access-test.cloudflareaccess.com";
  const adminAudience = "test-admin-access-audience";
  const memberAudience = "test-member-access-audience";
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const { privateKey: otherPrivateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const originalFetch = globalThis.fetch;
  const originalEnvironment = {
    nodeEnv: process.env.NODE_ENV,
    teamDomain: process.env.CLOUDFLARE_ACCESS_TEAM_DOMAIN,
    adminAudience: process.env.CLOUDFLARE_ACCESS_ADMIN_AUD,
    memberAudience: process.env.CLOUDFLARE_ACCESS_MEMBER_AUD,
  };
  const alternateAudience = "second-test-access-audience";
  const accessPublicKey = { ...publicKey.export({ format: "jwk" }), kid: "access-test-key" };

  globalThis.fetch = async () => Response.json({ keys: [accessPublicKey] });
  process.env.NODE_ENV = "production";
  process.env.CLOUDFLARE_ACCESS_TEAM_DOMAIN = teamDomain;
  process.env.CLOUDFLARE_ACCESS_ADMIN_AUD = adminAudience;
  process.env.CLOUDFLARE_ACCESS_MEMBER_AUD = memberAudience;

  try {
    const claims = {
      iss: `https://${teamDomain}`,
      aud: [adminAudience],
      sub: "member@example.test",
      exp: Math.floor(Date.now() / 1000) + 60,
    };
    const validToken = createToken(privateKey, claims);
    assert.deepEqual(
      await verifyCloudflareAccess(new Headers({ "cf-access-jwt-assertion": validToken }), "admin"),
      { ok: true },
    );
    assert.deepEqual(
      await verifyCloudflareAccess(new Headers({ "cf-access-jwt-assertion": validToken }), "member"),
      { ok: false, status: 401, message: "A valid Cloudflare Access identity is required." },
    );

    const memberToken = createToken(privateKey, { ...claims, aud: [memberAudience] });
    assert.deepEqual(
      await verifyCloudflareAccess(new Headers({ "cf-access-jwt-assertion": memberToken }), "member"),
      { ok: true },
    );

    const invalidTokens = [
      createToken(privateKey, { ...claims, iss: "https://other.cloudflareaccess.com" }),
      createToken(privateKey, { ...claims, aud: [alternateAudience] }),
      createToken(privateKey, { ...claims, exp: Math.floor(Date.now() / 1000) - 1 }),
      createToken(otherPrivateKey, claims),
      "not-a-jwt",
    ];
    for (const token of invalidTokens) {
      assert.deepEqual(
        await verifyCloudflareAccess(new Headers({ "cf-access-jwt-assertion": token }), "admin"),
        { ok: false, status: 401, message: "A valid Cloudflare Access identity is required." },
      );
    }

    delete process.env.CLOUDFLARE_ACCESS_ADMIN_AUD;
    assert.deepEqual(await verifyCloudflareAccess(new Headers(), "admin"), {
      ok: false,
      status: 503,
      message: "Cloudflare Access verification is not configured or available.",
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEnvironment.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnvironment.nodeEnv;
    if (originalEnvironment.teamDomain === undefined) delete process.env.CLOUDFLARE_ACCESS_TEAM_DOMAIN;
    else process.env.CLOUDFLARE_ACCESS_TEAM_DOMAIN = originalEnvironment.teamDomain;
    if (originalEnvironment.adminAudience === undefined) delete process.env.CLOUDFLARE_ACCESS_ADMIN_AUD;
    else process.env.CLOUDFLARE_ACCESS_ADMIN_AUD = originalEnvironment.adminAudience;
    if (originalEnvironment.memberAudience === undefined) delete process.env.CLOUDFLARE_ACCESS_MEMBER_AUD;
    else process.env.CLOUDFLARE_ACCESS_MEMBER_AUD = originalEnvironment.memberAudience;
  }
});
