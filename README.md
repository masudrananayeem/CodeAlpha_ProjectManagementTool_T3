# CodeAlpha_ProjectManagementTool — TaskFlow

**TaskFlow** is a full-stack, real-time collaborative project management tool (Trello/Asana style).
Built for **CodeAlpha Full Stack Development Internship — Task 3**.

| Layer | Tech | Hosted on |
|---|---|---|
| Frontend (web app + admin panel) | HTML, CSS, vanilla JavaScript | **Vercel** |
| Backend (REST API + WebSockets) | Node.js, Express, Socket.io | **Render** |
| Database | MongoDB (Mongoose) | **MongoDB Atlas** |

## Features

- **Auth:** register / login, bcrypt-hashed passwords, JWT, roles (`user` / `admin`)
- **Group projects:** create, edit, delete, theme colour, invite members by email, members can leave
- **Kanban board:** To Do / In Progress / Review / Done, drag & drop, priority, due date, tags, checklists (subtasks)
- **Assign tasks** to project members, "My Tasks" view across all projects
- **Comments** inside every task, project activity feed
- **Bonus — notifications:** bell with unread badge + toast popups
- **Bonus — real-time (WebSockets):** board, comments, notifications and online presence update live
- **Admin panel:** dashboard & analytics, manage users (role, suspend/activate, reset password, delete), manage projects
- **Multi-page apps:** every screen is its own page with its own URL (`/projects`, `/my-tasks`, `/project?id=...`, `/admin/users` ...)
- **Server-side pagination** on projects, my tasks, notifications and all admin lists (page, page size, search, filters, URL state)
- **Responsive:** phone / tablet / desktop (hamburger menu, swipeable board, table -> card layout, admin drawer)
- **Security:** helmet, rate-limited login/register, input validation, JWT re-checked against the database on every request (suspended/deleted users lose access instantly and their sockets are closed), strict CORS in production

## Project structure

```
CodeAlpha_ProjectManagementTool/
├── backend/                 → deploy to Render (root directory: backend)
│   ├── src/                 server.js, app.js, config.js, db.js, models.js, realtime.js,
│   │                        services.js, utils.js, middleware/, routes/
│   ├── tests/test.js        65 end-to-end checks (needs a MongoDB)
│   └── .env.example
├── frontend/                → deploy to Vercel (root directory: frontend)
│   ├── web/                 user app (served at /)  - login, register, projects, project, my-tasks, notifications, account (.html)
│   │   ├── config.js, assets/, vendor/
│   │   ├── css/             base, navbar, forms, auth, dashboard, board, my-tasks, modals, toasts, pager, responsive
│   │   └── js/              core/ (state, theme, utils, api, auth, modal, pager) · features/ (layout, socket,
│   │                        notifications) · pages/ (auth, projects, my-tasks, board, notifications, account) ·
│   │                        modals/ (project-form, task-form, task-detail, members)
│   ├── admin/               admin panel (served at /admin) - index (dashboard), login, users, projects, project (.html)
│   │   ├── config.js, assets/
│   │   ├── css/             base, login, layout, cards, tables, modal, pager, responsive
│   │   └── js/              core/ (state, utils, api, pager) · layout.js · pages/ (login, dashboard, users, projects, project)
│   ├── vercel.json
│   └── README.md            frontend structure notes
├── render.yaml              optional Render Blueprint
└── README.md
```

---

## Run locally

Requirements: Node.js 18+ and a MongoDB (local, or a free Atlas cluster).

```bash
cd backend
cp .env.example .env        # edit MONGODB_URI if needed
npm install
npm start
```

- Web app: http://localhost:3000
- Admin panel: http://localhost:3000/admin  (local default: `admin@taskflow.local` / `Admin@123`)
- Pages: `/login`, `/register`, `/projects`, `/project?id=...`, `/my-tasks`, `/notifications`, `/account` · admin: `/admin/`, `/admin/users`, `/admin/projects`, `/admin/project?id=...`

Locally the backend serves both frontends, so nothing else is needed.

Run the tests (they use a separate database, `taskflow_test`, and wipe it):

```bash
cd backend
npm test                                  # uses mongodb://127.0.0.1:27017/taskflow_test
TEST_MONGODB_URI="mongodb://..." npm test # or point to another MongoDB
```

---

## Deploy: MongoDB Atlas → Render → Vercel

Do the steps in this order. Push the whole repository to GitHub first.

### 1. Database — MongoDB Atlas (free)

1. Create a free **M0** cluster at https://www.mongodb.com/atlas
2. **Database Access** → add a database user (username + password; avoid special characters in the password, or URL-encode them).
3. **Network Access** → **Add IP Address** → **Allow access from anywhere** (`0.0.0.0/0`). Render's IPs change, so this is required.
4. **Connect → Drivers** → copy the connection string and add the database name `taskflow` before the `?`:
   ```
   mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/taskflow?retryWrites=true&w=majority
   ```

### 2. Backend — Render (free)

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

### 3. Frontend — Vercel (free)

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

### 4. Connect them (CORS)

Back on Render, set `CORS_ORIGIN` to your Vercel URL (comma-separate if you have several, no path), e.g.
`https://taskflow-app.vercel.app` and redeploy. Now open the Vercel site, register a user, and log in to `/admin` with your admin account.

### Pagination API (for reference)

List endpoints take `?page=1&limit=20` (limit max 100) and return `{ ..., total, page, pages, limit }`; a page past the end
returns the last page. `GET /projects` (`q`, `role=owned|shared`), `GET /tasks/mine/list` (`q`, `status=open|all|todo|...`, `priority`),
`GET /notifications` (`filter=unread`), `GET /admin/users` (`q`, `role`, `status=active|suspended`), `GET /admin/projects` (`q`),
`GET /admin/projects/:id` (paginates the tasks). Small helpers: `GET /projects/summary`, `GET /tasks/mine/count`.

### Good to know

- **Free Render sleeps** after ~15 minutes without traffic; the first request then takes 30–60 s. The frontend wakes the server as soon as the page opens and shows a "server is waking up" banner. Before a demo/submission video, open the site once. To keep it awake you can ping `/api/health` every 10 minutes with a free monitor such as UptimeRobot.
- Nothing is stored on Render's disk; all data lives in MongoDB Atlas.
- The login page only shows the default admin hint on `localhost`.

### Troubleshooting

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
