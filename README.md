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
- **Admin panel (full control):** dashboard & analytics · users (create, edit, role, suspend/activate, reset password, delete, search/filter) · projects (edit, change owner, add/remove members, delete) · task & comment moderation · announcements to all users · audit log of every admin action
- **Multi-page apps:** every screen is its own page with its own URL (`/projects`, `/my-tasks`, `/project?id=...`, `/admin/users` ...)
- **Server-side pagination** on projects, my tasks, notifications and all admin lists (page, page size, search, filters, URL state)
- **Responsive:** phone / tablet / desktop (hamburger menu, swipeable board, table -> card layout, admin drawer)
- **Security:** helmet, rate-limited login/register, input validation, JWT re-checked against the database on every request (suspended/deleted users lose access instantly and their sockets are closed), strict CORS in production

## Project structure

```
CodeAlpha_ProjectManagementTool/
├── backend/                 -> deploy to Render (root directory: backend)
│   ├── src/
│   │   ├── server.js, app.js, config.js, db.js, realtime.js
│   │   ├── models.js        User, Project, Task, Comment, Notification, ActivityLog, AuditLog
│   │   ├── services.js, utils.js
│   │   ├── middleware/      auth (JWT + admin guard), error
│   │   └── routes/          auth, projects, tasks, comments, notifications, admin
│   ├── tests/test.js        end-to-end API checks (needs a MongoDB)
│   └── .env.example
├── frontend/                -> deploy to Vercel (root directory: frontend)
│   ├── web/                 user app (/): login, register, projects, project, my-tasks, notifications, account
│   ├── admin/               admin panel (/admin): dashboard, users, projects, project, announcements, audit, login
│   ├── 404.html, vercel.json
│   └── README.md            page list, folder layout, pagination + responsive notes
├── docs/                    DEPLOYMENT.md, API.md, ADMIN_GUIDE.md
├── render.yaml              optional Render Blueprint
├── LICENSE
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

## Documentation

| File | What is inside |
|---|---|
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | MongoDB Atlas -> Render -> Vercel step by step, troubleshooting |
| [docs/API.md](docs/API.md) | Every REST endpoint, query parameters, pagination format, socket events |
| [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) | What an administrator can do and how |
| [frontend/README.md](frontend/README.md) | Page list, folder layout, pagination and responsive notes |

## Reliability notes (UI)

- API calls time out after 45 s and **GET requests retry automatically** (cold-starting free hosting); writes never retry, so nothing is saved twice.
- Forms block double submit; destructive actions use a confirmation dialog; an offline banner appears when the connection drops.
- Expired / suspended sessions return to the login page and come back to the same page after sign-in.
- Unknown URLs show a proper 404 page.

## Deploy

See **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** (MongoDB Atlas -> Render -> Vercel).

## License

MIT - see [LICENSE](LICENSE).
