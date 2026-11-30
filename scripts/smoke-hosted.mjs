const target = process.argv[2] || process.env.SMOKE_BASE_URL;

if (!target) {
  throw new Error("Provide the hosted base URL: npm run smoke:hosted -- https://example.workers.dev");
}

const baseUrl = new URL(target);
if (baseUrl.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(baseUrl.hostname)) {
  throw new Error("The smoke check requires HTTPS except when testing localhost.");
}

async function checkPage(path) {
  const response = await fetch(new URL(path, baseUrl));
  if (!response.ok) throw new Error(`GET ${path} returned HTTP ${response.status}.`);
  if (!response.headers.get("content-type")?.includes("text/html")) {
    throw new Error(`GET ${path} did not return HTML.`);
  }
  return response;
}

const home = await checkPage("/");
console.log("PASS GET /");

for (const path of ["/login", "/join"]) {
  await checkPage(path);
  console.log(`PASS GET ${path}`);
}

const expectedHeaders = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
};
for (const [name, expected] of Object.entries(expectedHeaders)) {
  if (home.headers.get(name)?.toLowerCase() !== expected.toLowerCase()) {
    throw new Error(`The homepage is missing the expected ${name} header.`);
  }
}
if (!home.headers.get("permissions-policy")?.includes("camera=()")) {
  throw new Error("The homepage is missing the expected Permissions-Policy header.");
}
if (baseUrl.protocol === "https:" && !home.headers.get("strict-transport-security")) {
  throw new Error("The HTTPS homepage is missing the Strict-Transport-Security header.");
}
console.log("PASS security headers");

const contentResponse = await fetch(new URL("/api/content", baseUrl), {
  headers: { Accept: "application/json" },
});
if (!contentResponse.ok) {
  throw new Error(`GET /api/content returned HTTP ${contentResponse.status}.`);
}
if (!contentResponse.headers.get("content-type")?.includes("application/json")) {
  throw new Error("GET /api/content did not return JSON.");
}

const payload = await contentResponse.json();
const content = payload && typeof payload === "object" ? payload.content : null;
if (
  !content ||
  !Array.isArray(content.galleryCategories) ||
  !Array.isArray(content.galleryItems) ||
  !Array.isArray(content.events) ||
  !Array.isArray(content.departments) ||
  !Array.isArray(content.aurathonEditions) ||
  !Array.isArray(content.team) ||
  !content.about ||
  typeof content.about !== "object"
) {
  throw new Error("GET /api/content returned an invalid CMS payload.");
}
console.log("PASS GET /api/content");
