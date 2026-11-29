# AURA website

The AURA site is built with Next.js. Its admin editor, approved-member login, PostgreSQL database, and S3-compatible image storage are configured in [LOCAL-SETUP.md](./LOCAL-SETUP.md). The Cloudflare production target is Workers using the OpenNext adapter; Pages is only appropriate for static Next.js exports.

## Quick start

1. Create a managed PostgreSQL database and private S3-compatible storage bucket.
2. Copy `.env.example` to `.env.local` and fill it with your private connection string and storage credentials.
3. Copy `.dev.vars.example` to `.dev.vars` and set its Hyperdrive local connection string to the same PostgreSQL database.
4. Install dependencies: `npm install`.
5. Create your administrator: `npm run admin:create`.
6. Run the site: `npm run dev`.

Open `http://localhost:3000` and choose **Members login**. Members can register but must be approved by the administrator before they can sign in.

For Cloudflare, the site uses a Worker named `aura` for the Next.js runtime, Hyperdrive for PostgreSQL, and R2 for media and Next.js cache storage. Enable R2 and create the `aura-media` and `aura-next-cache` buckets before deploying. Create a Hyperdrive configuration and replace the all-zero placeholder ID in `wrangler.jsonc` with its real ID; deployment will fail until this is done. In Workers Builds, use `npm run build:worker` (not `npm run build`) as the build command, then `npx wrangler deploy` as the deploy command. Follow [LOCAL-SETUP.md](./LOCAL-SETUP.md) before creating resources or deploying. Do not commit provider credentials.

To bring forward existing local SQLite accounts, site content, and uploaded images, follow the migration instructions in [LOCAL-SETUP.md](./LOCAL-SETUP.md).

Authentication endpoints use PostgreSQL-backed rate limits. For any deployment behind a proxy, see [LOCAL-SETUP.md](./LOCAL-SETUP.md) for trusted client-IP forwarding, HTTPS, and private storage requirements.

## Project history

The [AURA project progress and future scope report](./AURA_Project_Progress_and_Future_Scope.docx) records the earlier website redesign and interaction work, the later backend changes, why those changes were made, verification status, and recommended next steps.
