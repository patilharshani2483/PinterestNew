# Cloudflare D1 integration report

**Status: applied to the real Cloudflare database on 2026-12-02 and verified.** The Worker, R2 bucket and owner account are not deployed; the site still runs locally against the local database.

## Database connection

| Check | Result |
| --- | --- |
| API token | Valid and active (Cloudflare verify endpoint) |
| Accounts visible to the token | None. It cannot list accounts, so the account ID must be supplied |
| Database ID | `442016ac-1df4-47c5-8759-d7fd7104c2e1`, as supplied. **Not yet confirmed to be a D1 database**; tried as an account ID, it was refused |
| Database name | Unknown until connected |
| Local D1 (workerd) | Connected, all tests run against it |

## Tables

| Where | Tables |
| --- | --- |
| Remote (`pintrest`) | 12 tables plus `d1_migrations`. It was empty before, so no backup was needed |
| Local | admins, projects, project_images, categories, tags, project_tags, profiles, collections, collection_projects, plus messages, admin_sessions, rate_limits |

## Migrations

`0001_init.sql`: executed locally and remotely (recorded in `d1_migrations`).

## Data migrated

Local and remote: 264 projects (33 in each of 8 categories), 265 image records, 90 tags, 570 project tags, 8 categories, 3 collections, 1 profile. Remote has no admin yet. Sample images stay static files.

## APIs connected to D1

Projects (list, id, slug, related, create, update, delete), search and suggestions, categories, tags, profile, collections, messages, login / logout / session, and image metadata (bytes go to R2).

## Tests

| Suite | Result |
| --- | --- |
| API, real workerd with local D1 and R2 | 29 passed, 0 failed |
| Browser, dev server, three runs | 27 passed, 0 failed each |
| Browser, production build served by the Worker, one run | 27 passed, 0 failed |
| Project and uploaded image still there after a server restart | Passed |
| Original JSON backend (`backend-json`) | 19 passed, 0 failed |
| Type checks, Worker dry-run build (505 KiB gzip) | Passed |
| Remote D1: connect, migrate, seed, row counts, ids, foreign keys | Passed |
| Anything against R2 or a deployed Worker | **Not run** |

Browser runs: Chrome only, with emulated touch. The 400, 401 and 404 console entries come from deliberate bad requests.

## Remaining issues

1. Deploying to Cloudflare is a separate step and has not been approved or done.
2. The pasted API token should be rolled: it is in the chat history.
3. Password login needs the Workers Paid plan. bcrypt at cost 12 takes far more than the Free plan's 10 ms of CPU.
4. Deploying needs an R2 bucket, the `SESSION_SECRET` secret and a production admin. None exist yet, and the Worker has not been deployed.
5. `npm audit`: 3 high findings in development tooling (`wrangler` -> `miniflare` -> `ws`). Not part of the deployed Worker.
6. When starting `npm run dev`, a page opened before the API is ready shows "We couldn't load this"; Try again works.
7. Several images per project work through the API. The form still manages the cover only, to keep the interface unchanged.
8. Search ignores case for English letters only; accented capitals must match.
