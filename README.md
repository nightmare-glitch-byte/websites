# AURA website

The AURA site is built with Next.js. Its admin editor, approved-member login, PostgreSQL database, and S3-compatible image storage are configured in [LOCAL-SETUP.md](./LOCAL-SETUP.md). The Cloudflare production target is Workers using the OpenNext adapter; Pages is only appropriate for static Next.js exports.

## Quick start

1. Create a managed PostgreSQL database and private S3-compatible storage bucket.
2. Copy `.env.example` to `.env.local` and fill it with your private connection string and storage credentials.
3. Copy `.dev.vars.example` to `.dev.vars` and set its Hyperdrive local connection string to the same PostgreSQL database.
4. Install dependencies: `npm install`.
5. Create your administrator: `npm run admin:create`.
6. Run the site: `npm run dev`.

Open `http://localhost:3000` and choose **Members login**. Local development allows member registration; accounts remain pending until an administrator approves them.

The production site is hosted at https://aura.devstackhq.workers.dev using Cloudflare Workers, Hyperdrive, and R2. `wrangler.jsonc` contains the Worker, Hyperdrive and cache-bucket bindings, and non-secret media settings. Keep R2 access keys and `AUTH_RATE_LIMIT_SECRET` in Worker secrets, never in source control. The `aura-media` bucket is separate from the `aura-next-cache` bucket.

Production member registration is disabled by default in the current source; registration requires an administrator approval before a member can sign in. The additional production signup gate has passed local checks but has **not yet been deployed**. To intentionally reopen registration after deployment, set the Worker variable `PUBLIC_REGISTRATION_ENABLED=true`.

In Workers Builds, use `npm run build:worker` (not `npm run build`) as the build command, then `npx wrangler deploy` as the deploy command. The GET-only hosted check is `npm run smoke:hosted -- https://aura.devstackhq.workers.dev`; it verifies public routes and the CMS read, not authenticated uploads or admin actions. Follow [LOCAL-SETUP.md](./LOCAL-SETUP.md) before deploying. Do not commit provider credentials.

To bring forward existing local SQLite accounts, site content, and uploaded images, follow the migration instructions in [LOCAL-SETUP.md](./LOCAL-SETUP.md).

Authentication endpoints use PostgreSQL-backed rate limits. For any deployment behind a proxy, see [LOCAL-SETUP.md](./LOCAL-SETUP.md) for trusted client-IP forwarding, HTTPS, and private storage requirements.

## Project history

The [AURA project progress and future scope report](./AURA_Project_Progress_and_Future_Scope.docx) records the earlier website redesign and interaction work, the later backend changes, why those changes were made, verification status, and recommended next steps.
