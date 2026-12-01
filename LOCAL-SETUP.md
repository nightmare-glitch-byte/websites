# Hosted backend and deployment setup

The application requires a PostgreSQL database, a private S3-compatible media bucket, and server-only credentials. Docker Desktop has been removed from the development PC; use managed services for local development and deployment.

## Cloudflare deployment

The app is full-stack: it needs server-side route handlers for authentication, member approvals, CMS writes, and image uploads. Cloudflare Pages is not the deployment target for these features; Cloudflare recommends Workers for full-stack Next.js. This repository is configured for Workers with the OpenNext adapter.

This project uses OpenNext to run Next.js 16 on Cloudflare Workers. `wrangler.jsonc` configures the `aura` Worker, its `HYPERDRIVE` PostgreSQL binding, the `NEXT_INC_CACHE_R2_BUCKET` cache binding, and non-secret media settings (`S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, and `S3_FORCE_PATH_STYLE`). The media upload implementation uses the R2 S3 API with short-lived signed URLs; it also requires `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` in Worker runtime settings, plus bucket CORS allowing `PUT` from the production origin with `Content-Type`.

Authentication rate limiting also requires the encrypted Worker secret `AUTH_RATE_LIMIT_SECRET`, with at least 32 characters. It is intentionally not stored in `wrangler.jsonc` or source control. The current source now returns a non-sensitive HTTP 503 when it is missing or too short, instead of an unhandled server error. Do not use a weak fallback or expose this value to the browser.

### Cloudflare Access, Worker routes, and hostnames

The public website remains available without Access. In production, the Next.js `proxy.ts` verifies the `Cf-Access-Jwt-Assertion` for admin/member pages; protected API handlers independently verify it before processing admin APIs, media upload/completion/deletion, and CMS writes. Both checks validate the signature against the configured Access team's public keys and check issuer, audience, and expiry. Protected requests fail closed if the assertion is invalid or the Access settings are missing. Public CMS and media reads remain public. Local `next dev` bypasses only this Access check; the application's own database-backed session and role checks still apply.

Configure these non-secret Worker variables in both production and every preview environment:

- `CLOUDFLARE_ACCESS_TEAM_DOMAIN`: the Access team's `<team-name>.cloudflareaccess.com` hostname, without `https://`.
- `CLOUDFLARE_ACCESS_ADMIN_AUD`: the audience tag(s) for admin Access applications; comma-separate tags only when multiple admin-scoped apps are necessary.
- `CLOUDFLARE_ACCESS_MEMBER_AUD`: the audience tag(s) for member Access applications; comma-separate tags only when multiple member-scoped apps are necessary.

In Cloudflare Zero Trust, create separate admin and member self-hosted Access applications with deny-by-default policies. The admin application should cover `/admin/*`, `/api/admin/*`, `/api/media/upload`, and `/api/media/complete`, and allow only the intended admin identities. The member application should cover `/member/*` and allow only the intended member identities. Set each matching Access application's audience tag in its corresponding Worker variable. Confirm the applications and policies cover every hostname that can serve the app, including the production custom domain, the `workers.dev` hostname if enabled, and each deployment/preview hostname. Do not publish an unprotected preview. If Pages is introduced later, explicitly cover both the production Pages hostname and `*.pages.dev` preview hostnames.

Admin writes use separate paths so Access path policies can protect them without blocking public reads: the CMS writes to `/api/admin/content`, and media deletion uses `/api/admin/media/:id`; public reads remain at `/api/content` and `/api/media/:id`. The Worker independently checks the role-specific JWT audience on every protected API request. Confirm the admin app covers all `/api/admin/*` paths and that member assertions cannot satisfy admin checks.

Enable Cloudflare Managed WAF rules, bot protections, and rate limits on every proxied hostname; rate-limit authentication and other high-cost API routes. The app already applies database-backed limits to login and registration, but those do not replace edge WAF controls. Check that the rules also apply to any preview hostname you keep enabled.

This deployment uses Workers, Hyperdrive, and R2 bindings and does not currently call a separately hosted application origin. There is therefore no web origin to firewall in this configuration. If an external origin is added, make it private with Cloudflare Tunnel or restrict it to Cloudflare ingress, use Authenticated Origin Pulls where supported, and require a high-entropy shared secret header stored only as an encrypted Worker secret and validated by the origin. Do not expose internal Worker endpoints; use service bindings for Worker-to-Worker calls. Keep exception handling fail-closed and do not use `passThroughOnException` to expose an origin fallback.

Give teammates and automation only the Cloudflare/GitHub permissions they need. Prefer a scoped deploy-only credential for the AURA Worker with no account administration, Access-policy management, or delete permissions; keep Access administration separate from routine deployments. Review and rotate credentials and audit deployment access regularly.

Public member registration is available in local development but disabled by default in production. The registration API enforces this server-side, and the login/join pages hide the signup flow while disabled. To intentionally reopen production registration, set the Worker variable `PUBLIC_REGISTRATION_ENABLED=true`; new registrations still require administrator approval before login.

The public GET smoke check passes for the deployed Worker, and `/api/content` can read from PostgreSQL through Hyperdrive. A live login probe before the Worker secrets were configured returned HTTP 500; the missing rate-limit secret was a likely contributing issue. A later dashboard screenshot showed `AUTH_RATE_LIMIT_SECRET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` present as encrypted secrets. No secret values were viewed. An earlier Wrangler snippet showed trailing newline characters in `S3_ENDPOINT`; the latest dashboard view truncates its value, so verify it contains no trailing whitespace and matches `wrangler.jsonc`. The last R2 bucket listing showed only `aura-next-cache`; verify that the separate `aura-media` bucket exists and that its privacy and CORS settings are correct. Use Workers Builds with `npm run build:worker` and `npx wrangler deploy`; plain `npm run build` does not produce the OpenNext Worker bundle.

Keep the non-secret `localConnectionString` fallback in the Hyperdrive entry; OpenNext uses Wrangler's local platform proxy during deployment/cache preparation, while local development overrides it through `.dev.vars`. OpenNext currently warns that Cache Components are not fully supported on Cloudflare; validate page behavior after deployment. Pages static export would remove the server features listed above.

Official references: [Next.js on Cloudflare Workers](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/), [OpenNext setup](https://opennext.js.org/cloudflare/get-started), [Hyperdrive with node-postgres](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/node-postgres/), [R2 S3 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/), [R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/), and [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/).

## Configure Cloudflare resources

1. Create or choose a PostgreSQL database supported by Cloudflare Hyperdrive. Create a Hyperdrive configuration for it and copy its ID into `wrangler.jsonc` in place of `00000000000000000000000000000000`. The all-zero value is only a placeholder and cannot be deployed. Keep the separate local connection fallback as-is; it is not the production database URL.
2. Enable R2 in the Cloudflare Dashboard for the account if it has not been activated yet. Then create the private R2 media bucket `aura-media` and the separate Next.js cache bucket `aura-next-cache`. The cache bucket is only for generated cache data; do not store user uploads there.
3. Create R2 S3 API credentials with object read, write, and delete access to the media bucket. Use `https://<account-id>.r2.cloudflarestorage.com` as `S3_ENDPOINT`, with region `auto`, and retain the access key pair privately.
4. Configure the `aura-media` bucket CORS policy for the exact production origin, method `PUT`, and header `Content-Type`. Add localhost origins only for development.
5. For local Node.js development and the admin/migration scripts, copy `.env.example` to `.env.local` and set `DATABASE_URL`, the R2 endpoint/credentials, and `AUTH_RATE_LIMIT_SECRET`. The Worker reads the production database connection from the `HYPERDRIVE` binding.
6. Copy `.dev.vars.example` to `.dev.vars` for OpenNext local preview and set its Hyperdrive local connection string to the same local PostgreSQL database. Keep `.dev.vars` and `.env.local` private; both are ignored by Git.
7. In the Worker’s production settings, ensure `S3_ENDPOINT` exactly matches the value in `wrangler.jsonc` (with no trailing whitespace) and add `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `AUTH_RATE_LIMIT_SECRET` as secrets. The repository config sets `S3_REGION=auto`, `S3_BUCKET=aura-media`, and path-style addressing.

Generate a rate-limit secret locally:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Do not commit `.env.local`. The `DATABASE_URL` and S3 credentials must never use a `NEXT_PUBLIC_` prefix or be sent to client-side code.

## Run locally without Docker

After `.env.local` is configured and reachable:

```powershell
npm install
npm run admin:create
npm run dev
```

The first-admin command prompts for a username and hidden password, stores a salted scrypt hash, and refuses to create a second administrator. Administrators sign in at `http://localhost:3000/admin/login`; members use `/login`. Members can register locally, but the admin must approve each account before login works.

Run `npm run db:migrate` before the first application request to initialize the PostgreSQL schema. `npm run admin:create` also applies pending migrations before prompting for the first administrator. Worker requests use short-lived PostgreSQL clients through Hyperdrive and do not run schema DDL. Each migration is recorded in `schema_migrations` and applied transactionally; add a new numbered migration rather than editing one that has already been deployed.

If a local SQLite database exists under `.aura-data/aura.sqlite`, use `npm run backend:migrate-local` **before** creating an admin or writing content to the hosted database. The importer refuses a non-empty target, copies users/sessions/content/media and image objects, and leaves the source directory unchanged. The current machine had no legacy SQLite database or uploaded user media when Docker was removed, so there is currently nothing to migrate.

## Deploy from GitHub to Cloudflare Workers

1. In Cloudflare, create a Worker named `aura` and connect the GitHub repository through **Workers Builds**. The Worker name must match `wrangler.jsonc` and its `WORKER_SELF_REFERENCE` service. Use the repository root as the project root.
2. Set the build command to `npm run build:worker` and the deploy command to `npx wrangler deploy`. Do not set the build command to `npm run build`; that creates only the regular Next.js `.next` output, so the deploy command fails with “Could not find compiled Open Next config.” `npm run preview` builds and runs the app locally in the Workers runtime; `npm run deploy` is for trusted local CLI deployments.
3. Confirm R2 is enabled and the `aura-next-cache` bucket exists; confirm the `wrangler.jsonc` bindings point to that bucket and to the real Hyperdrive ID. Configure the production Worker variables and secrets listed above. Use separate non-production resources for preview branches.
4. From a trusted local terminal, set `.env.local` to the production database and run `npm run db:migrate` before deploying schema changes. Run `npm run admin:create` only when the database has no administrator; it also applies pending migrations. Never commit production values.
5. Deploy from the connected GitHub branch and verify login, member approval, CMS changes, image upload/read, data persistence through a redeployment, and database/bucket backups.
6. Run the GET-only public smoke check after each deployment: `npm run smoke:hosted -- https://aura.devstackhq.workers.dev`. It checks public routes, response security headers, and the CMS read without submitting authentication or content changes.

Only configure the production HSTS header after the public domain is served over HTTPS. Store production credentials in Cloudflare Worker settings/secrets, not in GitHub source.

## Image uploads and R2 CORS

The upload flow requests a five-minute, one-object presigned URL from the Worker, sends the image directly from the browser to the private R2 bucket, then verifies object size, MIME metadata, and file signature before recording it in PostgreSQL. This keeps image bytes out of the Worker request. R2 CORS must permit `PUT` with `Content-Type` from the exact site origin. Never put S3 access keys in browser code; only the short-lived signed URL is returned to the browser.

In the admin dashboard, follow **1. Add event** and **2. Add photos**. Every event appears as a public gallery album and gets its own folder automatically. In Step 2, select an event, then choose one or more files in the system file picker; each image uploads directly to that album and publishes immediately. Images over 10 MB are compressed to 5 MB before upload, for source files up to 50 MB. Large GIFs are rejected so their animation is not silently lost. Select any uploaded photo as the album cover; the first photo is used by default. Public event cards link directly to the matching album. The guided admin and event-album workflow is in the current source and requires deployment.

The Team panel manages the current roster with separate person-name, position/title, team/department, bio, and photo fields. The current roster starts as **AURA Team 2025-26**. To hand over to a new team, enter its year and choose **Archive & start**; the current roster and its photos are preserved automatically. The public Team page shows the current roster by default and has year tabs for archived AURA teams.

An administrator can remove an image from its CMS item, save that change, then delete the now-unreferenced image from storage. The delete handler checks all saved CMS image references before removing the R2 object and its PostgreSQL metadata; it refuses to delete media still used by website content.

## Security, operations, backups

- Use a private database, private bucket, HTTPS, strong unique secrets, least-privilege storage keys, and separated production/preview data.
- Login requests are limited to 30 per client address per 15 minutes and 10 failed attempts per identity per 15 minutes; registration is limited to 5 per address per hour. On a reverse-proxied server, trust only forwarding headers set by the hosting proxy.
- The site sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy`. Production responses include a one-year HSTS header.
- Configure scheduled PostgreSQL backups and separately back up the object bucket. Test restoring both together; database backups alone do not contain image bytes.
- Configure monitoring, alerting, deployment rollback, access review, and a periodic dependency/security review. Add email verification, password recovery, and optional admin MFA before a broad public launch.
- Verify the latest provider pricing/limits and applicable data-privacy requirements before publishing.

## Current status

Application lint, TypeScript, the standard Next.js production build, and the OpenNext Cloudflare bundle succeeded. The latest Workers Builds run successfully deployed the `aura` Worker at https://aura.devstackhq.workers.dev. The log confirms that the Hyperdrive binding resolves, the `aura-next-cache` R2 bucket is available, static assets upload, and Worker triggers were created. Earlier deployment blockers (R2 not enabled, the placeholder Hyperdrive ID, and the Worker-name mismatch) are resolved.

The GET-only smoke check passes against the deployed Worker; after the owner reported a redeploy, `/login` and `/join` both returned 200 with registration shown as closed. A direct production registration POST was not sent, so the API-level 403 remains unverified. A versioned migration runner records schema versions and can adopt the existing schema as migration 1; this change did not connect to or alter the production database. Run `npm run db:migrate` with the production `DATABASE_URL` before deploying future schema changes. The production dashboard previously showed `AUTH_RATE_LIMIT_SECRET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` as encrypted secrets. Verify that `S3_ENDPOINT` has no trailing whitespace and that the separate `aura-media` bucket exists; the last bucket list showed only `aura-next-cache`. Its CORS and privacy settings also remain unverified. Unauthenticated admin APIs returned 401 and the dashboard redirected without returning protected content. The media URL previously returned 405 for `DELETE`; this has not been rechecked after the latest redeploy. Registration approval, successful login/session/logout, admin and member dashboards, CMS writes, R2 upload/read/delete, persistence after redeployment, and backup restoration remain unverified. The dedicated admin login and event-linked gallery-folder workflow are current source changes that still require deployment. The current workspace has no Cloudflare API token or `.env.local`, so it cannot provision a dedicated test administrator or perform authenticated production writes. PostgreSQL and S3-compatible storage were previously tested locally, including rate limits and media persistence. No production credentials are stored in the repository. There is no known legacy SQLite dataset.
