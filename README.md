# AURA website

The AURA site is built with Next.js. Its admin editor, approved-member login, PostgreSQL database, and S3-compatible image storage are configured in [LOCAL-SETUP.md](./LOCAL-SETUP.md). The Cloudflare production target is Workers using the OpenNext adapter; Pages is only appropriate for static Next.js exports.

## Quick start

1. Create a managed PostgreSQL database and private S3-compatible storage bucket.
2. Copy `.env.example` to `.env.local` and fill it with your private connection string and storage credentials.
3. Copy `.dev.vars.example` to `.dev.vars` and set its Hyperdrive local connection string to the same PostgreSQL database.
4. Install dependencies: `npm install`.
5. Create your administrator: `npm run admin:create`.
6. Run the site: `npm run dev`.

Open `http://localhost:3000/login` for member sign-in or `/admin/login` for administrator sign-in. Create the first administrator with `npm run admin:create`. Local development allows member registration; accounts remain pending until an administrator approves them.

In the admin dashboard, follow **1. Add event** and **2. Add photos**. Each event becomes a public gallery album and gets its own folder automatically. In Step 2, select an event and choose one or more files; each photo uploads directly to that album and publishes immediately. Images over 10 MB are compressed to 5 MB before upload (up to 50 MB source files); large GIFs must be optimized separately to preserve animation. Choose any uploaded event photo as the album cover in the same step.

The production site is hosted at https://aura.devstackhq.workers.dev using Cloudflare Workers, Hyperdrive, and R2. `wrangler.jsonc` contains the Worker, Hyperdrive and cache-bucket bindings, and non-secret media settings. Keep R2 access keys and `AUTH_RATE_LIMIT_SECRET` in Worker secrets, never in source control. The `aura-media` bucket is separate from the `aura-next-cache` bucket.

Production member registration is disabled by default. After the latest redeploy, `/login` and `/join` returned the closed-registration state; a direct production registration POST was not sent, so the API-level 403 has not been independently confirmed. To intentionally reopen registration, set the Worker variable `PUBLIC_REGISTRATION_ENABLED=true`.

The dedicated `/admin/login` route and event-linked gallery-folder workflow are in the current source and require a deployment before they appear on the hosted site.

In Workers Builds, use `npm run build:worker` (not `npm run build`) as the build command, then `npx wrangler deploy` as the deploy command. The GET-only hosted check is `npm run smoke:hosted -- https://aura.devstackhq.workers.dev`; it verifies public routes and the CMS read, not authenticated uploads or admin actions. Follow [LOCAL-SETUP.md](./LOCAL-SETUP.md) before deploying. Do not commit provider credentials.

To bring forward existing local SQLite accounts, site content, and uploaded images, follow the migration instructions in [LOCAL-SETUP.md](./LOCAL-SETUP.md).

Authentication endpoints use PostgreSQL-backed rate limits. For any deployment behind a proxy, see [LOCAL-SETUP.md](./LOCAL-SETUP.md) for trusted client-IP forwarding, HTTPS, and private storage requirements.

## Project history

The [AURA project progress and future scope report](./AURA_Project_Progress_and_Future_Scope.docx) records the earlier website redesign and interaction work, the later backend changes, why those changes were made, verification status, and recommended next steps.
