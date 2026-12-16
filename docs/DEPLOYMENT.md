# Deployment guide

MongoDB Atlas → Render → Vercel

Do the steps in this order. Push the whole repository to GitHub first.

## 1. Database — MongoDB Atlas (free)

1. Create a free **M0** cluster at https://www.mongodb.com/atlas
2. **Database Access** → add a database user (username + password; avoid special characters in the password, or URL-encode them).
3. **Network Access** → **Add IP Address** → **Allow access from anywhere** (`0.0.0.0/0`). Render's IPs change, so this is required.
4. **Connect → Drivers** → copy the connection string and add the database name `taskflow` before the `?`:
   ```
   mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/taskflow?retryWrites=true&w=majority
   ```

## 2. Backend — Render (free)

1. Render → **New + → Web Service** → connect your GitHub repo.
2. Settings:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
3. **Environment variables:**

   | Key | Value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `MONGODB_URI` | your Atlas connection string from step 1 |
   | `JWT_SECRET` | any long random string |
   | `ADMIN_EMAIL` | your admin email, e.g. `admin@taskflow.local` |
   | `ADMIN_PASSWORD` | **your own strong password** (this creates the admin account on first start) |
   | `CORS_ORIGIN` | leave empty for now, fill in step 4 |

   If you skip `ADMIN_PASSWORD`, a random password is generated and printed once in the Render logs.
4. Deploy, then open `https://<your-service>.onrender.com/api/health` — you should see `{"ok":true,...}`.

(Alternatively use the included `render.yaml` as a Blueprint: **New + → Blueprint**.)

## 3. Frontend — Vercel (free)

1. Edit **both** config files and set your Render URL (no trailing slash needed):
   - `frontend/web/config.js`
   - `frontend/admin/config.js`
   ```js
   window.TASKFLOW_API = 'https://taskflow-backend.onrender.com';
   ```
2. Commit & push.
3. Vercel → **Add New → Project** → import the repo:
   - **Root Directory:** `frontend`
   - **Framework Preset:** Other
   - Build command / output directory: leave empty
4. Deploy. Your URLs:
   - Web app: `https://<project>.vercel.app/`
   - Admin panel: `https://<project>.vercel.app/admin`

## 4. Connect them (CORS)

Back on Render, set `CORS_ORIGIN` to your Vercel URL (comma-separate if you have several, no path), e.g.
`https://taskflow-app.vercel.app` and redeploy. Now open the Vercel site, register a user, and log in to `/admin` with your admin account.

## Pagination API (for reference)

List endpoints take `?page=1&limit=20` (limit max 100) and return `{ ..., total, page, pages, limit }`; a page past the end
returns the last page. `GET /projects` (`q`, `role=owned|shared`), `GET /tasks/mine/list` (`q`, `status=open|all|todo|...`, `priority`),
`GET /notifications` (`filter=unread`), `GET /admin/users` (`q`, `role`, `status=active|suspended`), `GET /admin/projects` (`q`),
`GET /admin/projects/:id` (paginates the tasks). Small helpers: `GET /projects/summary`, `GET /tasks/mine/count`.

## Good to know

- **Free Render sleeps** after ~15 minutes without traffic; the first request then takes 30–60 s. The frontend wakes the server as soon as the page opens and shows a "server is waking up" banner. Before a demo/submission video, open the site once. To keep it awake you can ping `/api/health` every 10 minutes with a free monitor such as UptimeRobot.
- Nothing is stored on Render's disk; all data lives in MongoDB Atlas.
- The login page only shows the default admin hint on `localhost`.

## Troubleshooting

| Problem | Fix |
|---|---|
| Red banner "Backend URL set kora nai" | Set `window.TASKFLOW_API` in both `config.js` files and redeploy Vercel |
| Red banner "Server e connect kora jachhe na" | Backend asleep/failed, or `CORS_ORIGIN` doesn't match the Vercel URL exactly |
| Render log: "MongoDB connect hoy nai" | Check `MONGODB_URI` (password, `/taskflow` db name) and Atlas Network Access `0.0.0.0/0` |
| Render fails to start with "JWT_SECRET must be set" | Add `JWT_SECRET` env var |
| Can't log in to admin | Use `ADMIN_EMAIL`/`ADMIN_PASSWORD` from Render env (the account is created only if no admin exists yet; changing the env later doesn't change an existing admin — use the admin panel → Reset password) |

---

## API overview

All routes except register/login/health need `Authorization: Bearer <token>`.

| Method | Endpoint | Description |
|---|---|---|
| GET | /api/health | Health check |
| POST | /api/auth/register, /api/auth/login | Create account / login |
| GET, PUT | /api/auth/me | Current user / update name |
| PUT | /api/auth/password | Change own password |
| GET, POST | /api/projects | List / create projects |
| GET, PUT, DELETE | /api/projects/:id | Details / edit / delete (owner) |
| POST, DELETE | /api/projects/:id/members[/:userId] | Invite by email / remove member (owner) |
| POST | /api/projects/:id/leave | Leave a project |
| POST | /api/projects/:id/tasks | Create task |
| GET | /api/tasks/mine/list | Tasks assigned to me |
| GET, PUT, DELETE | /api/tasks/:id | Task + comments / update, move, assign / delete |
| POST, PATCH, DELETE | /api/tasks/:id/subtasks[/:subId] | Checklist items |
| POST | /api/tasks/:id/comments | Add comment |
| DELETE | /api/comments/:id | Delete comment |
| GET, DELETE | /api/notifications | List / clear |
| POST | /api/notifications/read, /api/notifications/:id/read | Mark read |
| GET | /api/admin/stats | Dashboard analytics (admin) |
| GET | /api/admin/users?q=&page= | Search users (admin) |
| PATCH, DELETE | /api/admin/users/:id | Role / suspend / rename, delete (admin) |
| POST | /api/admin/users/:id/reset-password | Reset password (admin) |
| GET, DELETE | /api/admin/projects[/:id] | List / inspect / delete projects (admin) |

Socket.io events (one room per project): `task:created`, `task:updated`, `task:deleted`, `comment:created`,
`comment:deleted`, `members:changed`, `project:updated`, `project:deleted`, `project:removed`, `presence:update`, `notification`.

## Submission checklist (CodeAlpha)

- [ ] Push this code to GitHub in a repo named `CodeAlpha_ProjectManagementTool`
- [ ] Add the live Vercel URL (web + `/admin`) and Render API URL to the repo description
- [ ] Post a video explanation on LinkedIn with the GitHub link, tagging @CodeAlpha
- [ ] Submit via the form shared in your WhatsApp group
- [ ] Remember: complete at least 2 tasks to get the certificate
