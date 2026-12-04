# Pinterest

A Pinterest-style platform for showcasing portfolio projects: masonry feed, pin details, search, boards, and an owner-only publishing flow.

> A learning project that recreates Pinterest's interface. Not affiliated with or endorsed by Pinterest. The name and logo belong to Pinterest, Inc.

## Run it on your PC, step by step

No coding and no account needed. Everything runs on your own computer with sample data already included.

### 1. Install two programs (one time only)

| Program | Download | How |
| --- | --- | --- |
| Node.js, version 22.12 or newer (choose **LTS**) | https://nodejs.org | Keep pressing Next, then Finish |
| Git | https://git-scm.com/downloads | Keep pressing Next, then Finish |

Restart the PC after installing.

### 2. Open a terminal

Windows: press the Windows key, type `cmd`, press Enter.

### 3. Download the project

Copy one line at a time, paste it, press Enter:

```
git clone https://github.com/patilharshani2483/pintrest.git
```

```
cd pintrest
```

### 4. Start it

```
npm start
```

The first start takes a few minutes: it installs packages, creates the database and adds sample pins. Your browser opens by itself. If it doesn't, open **http://localhost:5180**.

On Windows you can also double-click **start.bat** in the `Pinterest` folder instead.

### 5. Log in as owner (to add, edit or delete pins)

1. Open `backend/.admin.local` in Notepad. It has the username and password.
2. On the website, click the small arrow at the top right, then **Log in as owner**.
3. Type them in. Now **Create** works.

### Stop and start again

- Stop: press `Ctrl + C` in the terminal.
- Start again later: open a terminal, `cd pintrest`, then `npm start`.

### Get new changes

Stop the app first, then:

```
git pull
```

```
npm ci
```

```
npm start
```

### If something goes wrong

| Message | Fix |
| --- | --- |
| `node` or `npm` is not recognized | Install Node.js (step 1) and restart the PC |
| `git` is not recognized | Install Git (step 1) and restart the PC |
| Node.js 22.12 or newer is needed | Install the latest LTS from https://nodejs.org |
| Port 4100 or 5180 is already in use | It is already running: open http://localhost:5180, or close the other terminal |
| npm.ps1 cannot be loaded | You are in PowerShell. Use `cmd`, or double-click `start.bat` |
| Worker does not start, or a VCRUNTIME message (Windows) | Install https://aka.ms/vs/17/release/vc_redist.x64.exe and start again |
| You want to reset all data | Stop the app, delete the `backend/.wrangler` folder, run `npm start` |

## Environment files

Nothing to set up: these are included and only work on your own computer.

| File | What it is |
| --- | --- |
| `backend/.dev.vars` | Settings of the local API |
| `backend/.admin.local` | Local owner username and password |
| `backend-json/.env` | Settings of the older JSON-file server |

`backend/.env.cloudflare` is **not** included on purpose. It holds a Cloudflare API token and is only needed to deploy. Do not reuse the included values in production.

## Developer commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts without the first-run checks |
| `npm run build` | Builds the web app and checks the Worker bundle (nothing is deployed) |
| `npm test` | API tests against a real Worker with throwaway D1 and R2 |
| `npm run typecheck` | TypeScript checks |
| `npm run admin -w backend -- --username you` | Creates the owner or resets the password |
| `npm run test:json` | Tests of the previous JSON-file backend |

## Where data lives

D1 holds everything except image bytes, which are in R2. Sample images are static files in `frontend/public/media`. Visitor saves and boards stay in that browser's `localStorage`.

## Production

1. Copy `backend/.env.cloudflare.example` to `backend/.env.cloudflare` and fill it in.
2. `npm run d1:inspect -w backend` (read only), then `npm run d1:apply -w backend` (backup, migrate, seed an empty database, verify).
3. In `backend`, with the same variables in the environment: `npx wrangler r2 bucket create pinterest-images`, `npx wrangler secret put SESSION_SECRET`, `npm run admin -- --username you --remote`.
4. `npm run build`, then `npx wrangler deploy` in `backend`.

Login needs the Workers Paid plan because bcrypt exceeds the Free plan's CPU limit.

## API

Every response is `{ success: true, data, meta? }` or `{ success: false, error: { code, message, details? } }`. Endpoints marked * need the session cookie set by login.

| Method and path | Notes |
| --- | --- |
| GET `/api/projects` | `page`, `limit`, `category`, `tag`, `featured`, `q`, `sort=recent\|oldest\|trending\|title`, `ids` |
| GET `/api/projects/:id`, GET `/api/projects/:id/related` | |
| POST `/api/projects` *, PUT / DELETE `/api/projects/:id` * | PUT accepts partial bodies |
| GET `/api/categories`, GET `/api/tags` | |
| GET `/api/search?q=` | also `category`, `page`, `limit` |
| GET `/api/search/suggestions?q=` | empty `q` returns popular searches |
| GET `/api/profile`, PUT `/api/profile` * | |
| POST `/api/upload` * | multipart field `image`; JPEG, PNG, WebP or GIF |
| GET `/api/collections`, POST *, PUT `/:id` *, DELETE `/:id` * | owner boards |
| POST `/api/messages`, GET *, PUT `/:id/read` *, DELETE `/:id` * | contact inbox |
| GET `/api/projects/slug/:slug` | |
| POST `/api/auth/login`, `/api/auth/logout`, GET `/api/auth/me` | limited to 5 failed logins per address in 15 minutes |
| POST `/api/images` * | multipart field `images`, up to 5 files, optional `projectId` |
| PUT / DELETE `/api/images/:id` * | replace or delete one image |
