# Phase 2 migration plan

Written after inspecting the Phase 1 code and before changing it.

## 1. Current backend

Express 5 on Node. `controllers -> services -> repositories`, with a composition root in `container.ts`. Data is JSON files on disk, uploads are files on disk, and one shared `OWNER_KEY` bearer token guards writes. 19 API tests. Runtime data is identical to the seed (34 images, no user uploads), so nothing is lost by migrating from the seed.

## 2. Current deployment

None. One Node process serves the API, the images and the built web app. There is no git repository and no Cloudflare configuration.

## 3. What does not work on Workers

| Item | Problem | Change |
| --- | --- | --- |
| `node:fs` stores and uploads | No persistent disk | D1 and R2 |
| `express.static`, `res.sendFile` | No disk | Workers static assets |
| `dotenv`, `process.exit` | No `.env` file or process | Bindings from `cloudflare:workers` |
| `app.listen` | No sockets; the port is only a routing key | `httpServerHandler` from `cloudflare:node` |
| In-memory rate limiter | Many isolates, no shared memory | D1 counters |
| In-memory filtering of every row | Costs rows and CPU on each request | SQL |
| Native `bcrypt` | Native addon | `bcryptjs` (pure JavaScript, same hashes) |
| `multer`, `helmet`, `cors`, `zod`, `image-size` | Expected to work with `nodejs_compat` | Keep, and prove it by testing in workerd |

Limits that shape the design: 128 MB memory (so uploads are capped in size and count), 100 bound parameters per D1 query (so lists are passed as one JSON value), 50 D1 queries per request on the Free plan, 10 ms CPU per request on the Free plan (too little for bcrypt; see section 7).

## 4. Frontend contract

Kept unchanged: response envelope, `Project.image`, `/pin/:id` ids, `/uploads/...` and `/media/...` image paths, and every existing endpoint except `POST /api/owner/verify`, which is replaced by login. Fields are only added.

## 5. Target

One Worker on one origin: static assets serve the React app, `/api/*` and `/uploads/*` run Express, `DB` is D1, `IMAGES` is R2. One origin lets the session be an HttpOnly, SameSite=Strict cookie.

- Tables: the nine requested, plus `messages` (the inbox already exists), `admin_sessions` and `rate_limits`.
- Image bytes live in R2 only. D1 holds the key, type, size, dimensions, colour and order.
- Sample images stay static assets.
- Admin: bcrypt hash in D1, opaque random session token stored only as an HMAC, origin check on writes, login limits per address and per account.
- Dev: `wrangler dev` with local D1 and R2 behind the existing Vite proxy.

## 6. Order of work

1. Back up (`backups/phase-1-source.tar.gz`) and keep the JSON server runnable as `backend-json`.
2. Migrations, seed, repositories, services, auth, uploads, Worker entry.
3. Frontend: replace the owner key with sign-in. No visual redesign.
4. Tests against real workerd with local D1 and R2, then the browser suite.
5. Report. Nothing is deployed and no Cloudflare resource is created.

## 7. Decisions needed before production

- Password login needs the Workers Paid plan: bcrypt takes far more than the Free plan's 10 ms of CPU.
- A public image domain is optional. Without one the Worker serves images from R2.
