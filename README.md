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

In the admin dashboard, follow **1. Add event** and **2. Add photos**. Each event becomes a public gallery album and gets its own folder automatically. In Step 2, select an event and choose one or more files; each photo uploads directly to that album and publishes immediately. In the current source, static images up to 50 MiB are optimized in the browser to at most 1920 pixels on the longest edge and a 1.5 MiB target. The optimized image replaces the source. GIF animation is preserved; GIFs over 10 MiB are rejected.

The production site is hosted at https://aura.devstackhq.workers.dev using Cloudflare Workers, Hyperdrive, and R2. `wrangler.jsonc` contains the Worker, Hyperdrive and cache-bucket bindings, and non-secret media settings. Keep R2 access keys and `AUTH_RATE_LIMIT_SECRET` in Worker secrets, never in source control. The `aura-media` bucket is separate from the `aura-next-cache` bucket.

The app does not require Cloudflare Access or paid Zero Trust seats. Admin/member routes and protected writes rely on the app's database-backed sessions and role checks; see [LOCAL-SETUP.md](./LOCAL-SETUP.md) for the no-paid-feature security setup.

Production member registration is disabled by default in the current source. Prior checks confirmed the closed-registration pages and an HTTP 403 from the registration API; this has not been rechecked after the owner's latest redeployment. To intentionally reopen registration, set the Worker variable `PUBLIC_REGISTRATION_ENABLED=true`.

The owner reports redeploying the production Worker and confirming admin login. The upload/mobile fixes described in Project progress are newer local source changes and are not yet deployed.

In Workers Builds, use `npm run build:worker` (not `npm run build`) as the build command, then `npx wrangler deploy` as the deploy command. The GET-only hosted check is `npm run smoke:hosted -- https://aura.devstackhq.workers.dev`; it verifies public routes and the CMS read, not authenticated uploads or admin actions. Follow [LOCAL-SETUP.md](./LOCAL-SETUP.md) before deploying. Do not commit provider credentials.

To bring forward existing local SQLite accounts, site content, and uploaded images, follow the migration instructions in [LOCAL-SETUP.md](./LOCAL-SETUP.md).

Authentication endpoints use PostgreSQL-backed rate limits. For any deployment behind a proxy, see [LOCAL-SETUP.md](./LOCAL-SETUP.md) for trusted client-IP forwarding, HTTPS, and private storage requirements.

## Project progress

### Phase 1: CMS and media reliability (1 December 2026)

The current local source prerenders public pages as static shells and loads saved CMS data in the browser, avoiding a database read during public-page server rendering. If the content API fails, visitors see an explicit unavailable state rather than seed content. Media reads and upload completion use the `MEDIA_BUCKET` R2 binding; image responses stream from R2 instead of buffering and copying the full file in the Worker.

Static images are optimized in the browser to at most 1920 pixels on the longest edge and a 1.5 MiB target before upload. This stores the optimized image rather than the original. GIF animation is preserved; GIFs over 10 MiB are rejected.

Local validation passed: `npm run lint`, `npx tsc --noEmit`, and `npm run build`; public content pages are now statically prerendered. The OpenNext Worker build still fails during packaging on Windows with a symlink `EPERM`.

**Production status:** the owner reports redeploying the Worker and confirming admin login. A 17-image upload test published six images before stopping with a CPU-limit error. The supplied Worker logs show `exceededCpu` failures on `/api/media/complete`, media GETs, `/gallery`, and other public requests. Cloudflare Workers Free allows 10 ms CPU per request; the current local refactor has not yet been deployed or verified against that limit. The gallery's mobile loading failures are consistent with the logged `/gallery` CPU errors and the previous media handler buffering entire images. Production CMS writes and R2 uploads have therefore been partially exercised, but persistence, full R2 retrieval/deletion, and backups are not verified end to end.

The current source includes:

- Admin-managed event albums with automatic event folders, multiple-photo uploads, selectable album covers, and direct navigation from event listings.
- Browser-side image optimization for static supported images, targeting at most 1.5 MiB and 1920 pixels on the longest edge. Source images over 50 MiB and animated GIFs over 10 MiB are not accepted.
- A team editor with separate person name, position/title, team or department, bio, and photo fields.
- Year-based team handovers: the current team starts as **AURA Team 2025-26**; creating a new team archives the roster and its photos before opening an empty roster. The public Team page defaults to the current roster and provides tabs for archived teams.
- Backward-compatible handling of existing team entries. Their former `name` values continue to display as positions until an administrator enters the members' names.

The static-page, native R2 streaming, and updated image-optimization changes above are local source changes and are **not yet deployed**. The deployed Worker is the owner-reported redeployment; its admin login works, but the upload and mobile gallery issues remain. Complete hosted verification after deploying the local changes, including a full upload batch, image retrieval on mobile, CMS persistence, and backup restoration.

## Future scope

1. Review and deploy the local static-page/R2-streaming changes with the `MEDIA_BUCKET` binding attached to `aura-media`; then verify a full album upload, CMS persistence, image retrieval on mobile, and media deletion. Recheck Worker CPU outcomes on the Free plan.
2. Establish and test PostgreSQL and R2 backup/restore procedures; verify the production bindings, secret names, bucket privacy, and CORS; add monitoring and a deployment rollback checklist.
3. Add focused automated tests for CMS validation, team archive transitions, media-reference protection, and authenticated admin workflows; continue accessibility and responsive-layout checks.
4. Consider future publishing drafts/scheduling, richer image derivatives and orphan cleanup, and expanded member or department dashboards after the core hosted workflows are verified.

## Project history

The [AURA project progress and future scope report](./AURA_Project_Progress_and_Future_Scope.docx) records the earlier website redesign and interaction work, backend changes, recent gallery and team features, verification status, and recommended next steps.
