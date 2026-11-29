# Hosted backend and deployment setup

The application requires a PostgreSQL database, a private S3-compatible media bucket, and server-only credentials. Docker Desktop has been removed from the development PC; use managed services for local development and deployment.

## Cloudflare deployment readiness

The app is full-stack: it needs server-side route handlers for authentication, member approvals, CMS writes, and image uploads. Cloudflare Pages is not the deployment target for these features; Cloudflare recommends Workers for full-stack Next.js. This repository is configured for Workers with the OpenNext adapter.

This existing Next.js project uses OpenNext to keep its Next.js runtime on Workers. Cloudflare recommends vinext for new projects; its current OpenNext adapter supports this project's Next.js 16 version. The code/configuration is prepared, but deployment still requires account-specific setup:

- Create a PostgreSQL database and a Cloudflare Hyperdrive configuration; replace the placeholder Hyperdrive ID in `wrangler.jsonc`.
- Enable R2 for the Cloudflare account, then create private R2 buckets named `aura-media` and `aura-next-cache`, and create R2 S3 API credentials with access to the media bucket.
- Add `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `AUTH_RATE_LIMIT_SECRET` as Worker runtime settings/secrets. Do not put credentials in GitHub or source files.
- Set the R2 media bucket CORS policy to allow `PUT` from the exact production site origin with the `Content-Type` request header.
- Connect the GitHub repository using Cloudflare Workers Builds; set the build command to `npm run build:worker` and the deploy command to `npx wrangler deploy`. Do not use the plain `npm run build`: it only creates `.next`, not the `.open-next` bundle required by deployment.
- Keep the non-secret `localConnectionString` fallback in the Hyperdrive entry in `wrangler.jsonc`. OpenNext uses Wrangler's local platform proxy during deploy/cache preparation; local development overrides this fallback with the connection string in `.dev.vars`.
- Validate the current Cache Components/PPR behavior in the Workers runtime; OpenNext reports that Cache Components are not fully supported on Cloudflare yet.
- Initialize the production database and create the first administrator, then test login, approval, content edits, upload/read, and persistence after redeployment.

Until these resources, secrets, and production-origin CORS policy exist, a live deployment and production storage checks cannot be completed. Pages static export would remove the server features listed above.

Official references: [Next.js on Cloudflare Workers](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/), [OpenNext setup](https://opennext.js.org/cloudflare/get-started), [Hyperdrive with node-postgres](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/node-postgres/), [R2 S3 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/), [R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/), and [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/).

## Configure Cloudflare resources

1. Create or choose a PostgreSQL database supported by Cloudflare Hyperdrive. Create a Hyperdrive configuration for it and copy its ID into `wrangler.jsonc` in place of `00000000000000000000000000000000`. The all-zero value is only a placeholder and cannot be deployed. Keep the separate local connection fallback as-is; it is not the production database URL.
2. Enable R2 in the Cloudflare Dashboard for the account if it has not been activated yet. Then create the private R2 media bucket `aura-media` and the separate Next.js cache bucket `aura-next-cache`. The cache bucket is only for generated cache data; do not store user uploads there.
3. Create R2 S3 API credentials and use `https://<account-id>.r2.cloudflarestorage.com` as `S3_ENDPOINT`, with region `auto`. Configure the R2 token for the media bucket and retain the access key pair privately.
4. Configure the `aura-media` bucket CORS policy for the exact production origin, method `PUT`, and header `Content-Type`. Add localhost origins only for development.
5. For local Node.js development and the admin/migration scripts, copy `.env.example` to `.env.local` and set `DATABASE_URL`, the R2 endpoint/credentials, and `AUTH_RATE_LIMIT_SECRET`. The Worker reads the production database connection from the `HYPERDRIVE` binding.
6. Copy `.dev.vars.example` to `.dev.vars` for OpenNext local preview and set its Hyperdrive local connection string to the same local PostgreSQL database. Keep `.dev.vars` and `.env.local` private; both are ignored by Git.
7. In the Worker’s production settings, add `S3_ENDPOINT` as a variable and add `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `AUTH_RATE_LIMIT_SECRET` as secrets. The repository config sets `S3_REGION=auto`, `S3_BUCKET=aura-media`, and path-style addressing.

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

The first-admin command prompts for a username and hidden password, stores a salted scrypt hash, and refuses to create a second administrator. Sign in at `http://localhost:3000/login`. Members can register, but the admin must approve each account before login works.

If a local SQLite database exists under `.aura-data/aura.sqlite`, use `npm run backend:migrate-local` **before** creating an admin or writing content to the hosted database. The importer refuses a non-empty target, copies users/sessions/content/media and image objects, and leaves the source directory unchanged. The current machine had no legacy SQLite database or uploaded user media when Docker was removed, so there is currently nothing to migrate.

## Deploy from GitHub to Cloudflare Workers

1. In Cloudflare, create a Worker named `aura` and connect the GitHub repository through **Workers Builds**. The Worker name must match `wrangler.jsonc` and its `WORKER_SELF_REFERENCE` service. Use the repository root as the project root.
2. Set the build command to `npm run build:worker` and the deploy command to `npx wrangler deploy`. Do not set the build command to `npm run build`; that creates only the regular Next.js `.next` output, so the deploy command fails with “Could not find compiled Open Next config.” `npm run preview` builds and runs the app locally in the Workers runtime; `npm run deploy` is for trusted local CLI deployments.
3. Confirm R2 is enabled and the `aura-next-cache` bucket exists; confirm the `wrangler.jsonc` bindings point to that bucket and to the real Hyperdrive ID. Configure the production Worker variables and secrets listed above. Use separate non-production resources for preview branches.
4. From a trusted local terminal, set `.env.local` to the production database and run `npm run admin:create` once. The command initializes tables and prompts for the initial administrator; never commit production values.
5. Deploy from the connected GitHub branch and verify login, member approval, CMS changes, image upload/read, data persistence through a redeployment, and database/bucket backups.

Only configure the production HSTS header after the public domain is served over HTTPS. Store production credentials in Cloudflare Worker settings/secrets, not in GitHub source.

## Image uploads and R2 CORS

The upload flow requests a five-minute, one-object presigned URL from the Worker, sends the image directly from the browser to the private R2 bucket, then verifies object size, MIME metadata, and file signature before recording it in PostgreSQL. This keeps image bytes out of the Worker request. R2 CORS must permit `PUT` with `Content-Type` from the exact site origin. Never put S3 access keys in browser code; only the short-lived signed URL is returned to the browser.

## Security, operations, backups

- Use a private database, private bucket, HTTPS, strong unique secrets, least-privilege storage keys, and separated production/preview data.
- Login requests are limited to 30 per client address per 15 minutes and 10 failed attempts per identity per 15 minutes; registration is limited to 5 per address per hour. On a reverse-proxied server, trust only forwarding headers set by the hosting proxy.
- The site sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy`. Production responses include a one-year HSTS header.
- Configure scheduled PostgreSQL backups and separately back up the object bucket. Test restoring both together; database backups alone do not contain image bytes.
- Configure monitoring, alerting, deployment rollback, access review, and a periodic dependency/security review. Add email verification, password recovery, and optional admin MFA before a broad public launch.
- Verify the latest provider pricing/limits and applicable data-privacy requirements before publishing.

## Current status

Application lint, TypeScript, the standard Next.js production build, and the OpenNext Cloudflare bundle succeeded in the supplied Workers Builds logs. The first deployment attempt stopped because R2 was not enabled (error 10042); the later log confirms that this was resolved: the remote cache populated successfully and static assets uploaded. The latest deployment then stopped because `wrangler.jsonc` still contained the all-zero placeholder Hyperdrive ID, which Cloudflare cannot find (error 10157). Create a Hyperdrive configuration for the production PostgreSQL database and replace that placeholder with its real ID before retrying. The latest log also reported a Worker-name mismatch (`wrangler.jsonc` used `aura-website`, while Workers Builds expected `aura`); the repository configuration now uses `aura` for both the Worker and self-reference service. Confirm the Cloudflare Worker is named `aura`. These remaining Hyperdrive/account-resource steps cannot be completed from the repository alone. OpenNext also warns that Cache Components are not fully supported on Cloudflare; this is separate from the deployment failure. PostgreSQL and S3-compatible storage were previously tested locally, including rate limits and media persistence. Cloudflare Workers runtime preview, live R2 browser uploads, production-origin CORS, and post-deployment persistence must still be verified after deployment. No production credentials are stored in the repository. There is no current admin account and no known legacy SQLite dataset.
