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

In the admin dashboard, follow **1. Add event** and **2. Add photos**. Each event becomes a public gallery album and gets its own folder automatically. In Step 2, select an event and choose one or more files; each photo uploads directly to that album and publishes immediately. Images over 10 MiB are compressed to at most 5 MiB before upload (up to 50 MiB source files); large GIFs must be optimized separately to preserve animation. Choose any uploaded event photo as the album cover in the same step.

The production site is hosted at https://aura.devstackhq.workers.dev using Cloudflare Workers, Hyperdrive, and R2. `wrangler.jsonc` contains the Worker, Hyperdrive and cache-bucket bindings, and non-secret media settings. Keep R2 access keys and `AUTH_RATE_LIMIT_SECRET` in Worker secrets, never in source control. The `aura-media` bucket is separate from the `aura-next-cache` bucket.

The app does not require Cloudflare Access or paid Zero Trust seats. Admin/member routes and protected writes rely on the app's database-backed sessions and role checks; see [LOCAL-SETUP.md](./LOCAL-SETUP.md) for the no-paid-feature security setup.

Production member registration is disabled by default in the current source. The local production checks confirmed the closed-registration pages and an HTTP 403 from the registration API. This registration-gate change has not been deployed. To intentionally reopen registration after deployment, set the Worker variable `PUBLIC_REGISTRATION_ENABLED=true`.

The latest gallery and team-management updates described below are also in the current source only. Deploy them before expecting the hosted site to show these changes.

In Workers Builds, use `npm run build:worker` (not `npm run build`) as the build command, then `npx wrangler deploy` as the deploy command. The GET-only hosted check is `npm run smoke:hosted -- https://aura.devstackhq.workers.dev`; it verifies public routes and the CMS read, not authenticated uploads or admin actions. Follow [LOCAL-SETUP.md](./LOCAL-SETUP.md) before deploying. Do not commit provider credentials.

To bring forward existing local SQLite accounts, site content, and uploaded images, follow the migration instructions in [LOCAL-SETUP.md](./LOCAL-SETUP.md).

Authentication endpoints use PostgreSQL-backed rate limits. For any deployment behind a proxy, see [LOCAL-SETUP.md](./LOCAL-SETUP.md) for trusted client-IP forwarding, HTTPS, and private storage requirements.

## Project progress

### Phase 1: CMS and media reliability (1 December 2026)

The current local source server-loads saved CMS content for public pages and site metadata. When the CMS cannot be read, the site displays an explicit unavailable state instead of presenting seed content as if it were current. Admin content loading also reports failures. Media deletion now commits the database metadata removal before deleting the corresponding object, avoiding loss of the object when the database operation fails.

Local validation passed: `npm run lint`, `npx tsc --noEmit`, and `npm run build`. An isolated local check with an unreachable database returned HTTP 200 with the CMS-unavailable message and no seed content. The standard build renders saved CMS content and CMS-derived metadata.

**Production verification is still incomplete.** Hosted read-only checks and CMS reads were successful, but an approved test administrator is unavailable and Cloudflare API access and local R2 credentials are not available for the remaining checks. Authentication flows, CMS writes and persistence, R2 upload/retrieval/deletion, and backup restoration have not been verified end to end. No production writes, migrations, or deployments were performed. `npm run build:worker` still fails during OpenNext packaging on Windows with a symlink `EPERM`; the Next.js build itself passes.

The current source includes:

- Admin-managed event albums with automatic event folders, multiple-photo uploads, selectable album covers, and direct navigation from event listings.
- Browser-side image compression for supported images over 10 MiB, targeting at most 5 MiB before upload. Source images over 50 MiB and animated GIFs over 10 MiB are not compressed by the uploader.
- A team editor with separate person name, position/title, team or department, bio, and photo fields.
- Year-based team handovers: the current team starts as **AURA Team 2025-26**; creating a new team archives the roster and its photos before opening an empty roster. The public Team page defaults to the current roster and provides tabs for archived teams.
- Backward-compatible handling of existing team entries. Their former `name` values continue to display as positions until an administrator enters the members' names.

These changes, including the Phase 1 reliability updates above, are **not deployed**. The production Worker remains on its previously deployed version until the local changes are reviewed and published. Authenticated production writes, R2 upload/read/delete, team handovers on production, and backup restoration still need end-to-end verification.

## Future scope

1. Provide Cloudflare API access through the local secure environment, an owner-controlled test identity, and confirmed backup/rollback readiness. Then review and deploy an approved change set and verify admin sign-in, CMS writes and persistence, album creation, signed R2 upload/retrieval/deletion, image compression, and team archiving.
2. Establish and test PostgreSQL and R2 backup/restore procedures; verify the production bindings, secret names, bucket privacy, and CORS; add monitoring and a deployment rollback checklist.
3. Add focused automated tests for CMS validation, team archive transitions, media-reference protection, and authenticated admin workflows; continue accessibility and responsive-layout checks.
4. Consider future publishing drafts/scheduling, richer image derivatives and orphan cleanup, and expanded member or department dashboards after the core hosted workflows are verified.

## Project history

The [AURA project progress and future scope report](./AURA_Project_Progress_and_Future_Scope.docx) records the earlier website redesign and interaction work, backend changes, recent gallery and team features, verification status, and recommended next steps.
