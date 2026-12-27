# Deployment

Production runs on Vercel from the public GitHub repository <https://github.com/nicemit/sideways>, production branch `main`, with the custom domain <https://sideways.carboralabs.com>. Pushes to `main` auto-deploy to production.

## Setup

1. Import `nicemit/sideways` in Vercel as a Next.js project (root directory = repository root).
2. Add the Production environment variables:
   - `OPENROUTER_API_KEY` (sensitive)
   - `OPENROUTER_MODEL` (current production model: `deepseek/deepseek-v4.1-flash`)
   - `OPENROUTER_APP_NAME=Sideways`
   - `OPENROUTER_APP_URL=https://sideways.carboralabs.com`
   - Optionally `OPENROUTER_BASE_URL` and database settings.
3. Connect a private Vercel Blob store (`sideways-wall`) to the project. Vercel injects `BLOB_READ_WRITE_TOKEN`; the wall uses it when `DATABASE_URL` is not set.
4. Add `sideways.carboralabs.com` as a custom domain on the Vercel project and create the DNS record Vercel shows (for this subdomain, a CNAME pointing at Vercel's DNS target).
5. For PostgreSQL wall storage and pgvector expression retrieval, attach a managed PostgreSQL database with the `vector` extension, set `DATABASE_URL` / `DATABASE_SSL`, and run `npm run db:migrate` and `npm run db:seed` against that database. Without a database the app still generates comparisons and the wall uses Blob; expression-library search degrades gracefully.

## Notes

- The generation route sets `maxDuration = 150`.
- The `/api/generate` limiter is in-memory and per instance (5 requests/minute and 15 requests per rolling day per IP by default). Put a shared rate limiter (for example a Vercel Firewall rate-limit rule) in front of `/api/generate` for stronger protection.
- The repository is public. Keep secrets in Vercel environment variables only; never commit real keys or connection strings.
