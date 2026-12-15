# CodeAlpha_ProjectManagementTool

**TaskFlow** - Trello/Asana style collaborative project management tool.
CodeAlpha Full Stack Development Internship - **Task 3: Project Management Tool**.

## Project structure

```
CodeAlpha_ProjectManagementTool/
├── backend/                 # Node.js + Express API, SQLite, Socket.io
│   ├── src/
│   │   ├── server.js        # entry point (HTTP + WebSocket)
│   │   ├── app.js           # express app, middleware, route mounting
│   │   ├── config.js        # environment config
│   │   ├── db.js            # schema, migrations, default admin
│   │   ├── realtime.js      # Socket.io + notifications
│   │   ├── services.js      # shared DB helpers
│   │   ├── utils.js         # validation helpers, ApiError
│   │   ├── middleware/      # auth (JWT), error handler
│   │   └── routes/          # auth, projects, tasks, comments, notifications, admin
│   ├── tests/test.js        # 80+ end-to-end checks
│   ├── .env.example
│   └── package.json
└── frontend/
    ├── web/                 # User app: boards, task cards, comments, notifications
    └── admin/               # Admin panel: dashboard, users, projects
```

## Features

| Requirement (from task) | Implemented |
|---|---|
| Create group projects | Create / edit / delete projects, invite members by email, members can leave |
| Assign tasks | Assign any project member, priority, due date |
| Comment & communicate within tasks | Comment thread on every task (live) |
| Auth system | Register / Login, bcrypt passwords, JWT, roles (user / admin) |
| Project boards, task cards | Kanban: To Do, In Progress, Review, Done (drag & drop) |
| Backend for users, projects, tasks, comments | Express REST API + SQLite |
| **Bonus:** notifications | Bell with unread badge + toast popups |
| **Bonus:** real-time updates | Socket.io - board, comments, notifications update live |
| **Extra:** Admin panel | Stats dashboard, manage users (role, suspend, reset password, delete), manage projects |

Backend security: helmet headers, login/register rate limiting, input length validation,
JWT checked against the database on every request (suspended/deleted users lose access
immediately, and their sockets are disconnected), JSON-only error responses.

## Run

Requirement: Node.js 18 or newer (20.12+ recommended).

```bash
cd backend
npm install
cp .env.example .env      # optional, edit JWT_SECRET etc.
npm start
```

(From the repository root you can also run `npm install` and `npm start`.)

- Web app: http://localhost:3000
- Admin panel: http://localhost:3000/admin

The backend serves both frontends, so one command runs everything.

### Default admin

On first start an admin account is created automatically:

```
email:    admin@taskflow.local
password: Admin@123
```

Change it with `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env` **before the first start**, or log in
and change the password. Regular users register from the web app. The admin panel is
reached from the web app ("Admin Panel" button, visible only to admins) or at `/admin`.

### Environment variables (`backend/.env`)

| Variable | Default | Meaning |
|---|---|---|
| PORT | 3000 | Server port |
| NODE_ENV | development | Set `production` to require JWT_SECRET |
| JWT_SECRET | dev-only value | **Required in production** |
| CORS_ORIGIN | (all) | Comma separated allowed origins when frontend is hosted separately |
| ADMIN_EMAIL / ADMIN_PASSWORD | see above | Default admin created on first start |
| DB_FILE | backend/data/data.sqlite | SQLite file path |

### Hosting the frontend separately (optional)

Set `window.TASKFLOW_API = 'https://your-backend.com'` in `frontend/web/config.js` and
`frontend/admin/config.js`, and set `CORS_ORIGIN` on the backend.

## See the real-time feature

1. Open the app in a normal window and register user A.
2. Open another browser (or incognito) and register user B.
3. User A creates a project and adds user B by email (Members button).
4. Both open the same project. When one creates/moves a task or comments, the other sees it instantly and gets a notification.

## Tests

```bash
cd backend && npm test
```

Runs 80+ automated end-to-end checks: auth, validation, permissions, tasks, comments,
member removal/leave, notifications, real-time socket events, admin API, suspend/delete flows.

## API overview

All routes except register/login need `Authorization: Bearer <token>`.

| Method | Endpoint | Description |
|---|---|---|
| POST | /api/auth/register, /api/auth/login | Create account / login |
| GET, PUT | /api/auth/me | Current user / update name |
| PUT | /api/auth/password | Change own password |
| GET, POST | /api/projects | List / create projects |
| GET, PUT, DELETE | /api/projects/:id | Details / edit / delete (owner) |
| POST, DELETE | /api/projects/:id/members[/:userId] | Add by email / remove member (owner) |
| POST | /api/projects/:id/leave | Member leaves project |
| POST | /api/projects/:id/tasks | Create task |
| GET | /api/tasks/mine/list | Tasks assigned to me (all projects) |
| GET, PUT, DELETE | /api/tasks/:id | Task + comments / update (move, assign) / delete |
| POST | /api/tasks/:id/comments | Add comment |
| DELETE | /api/comments/:id | Delete comment |
| GET, DELETE | /api/notifications | List / clear |
| POST | /api/notifications/read, /api/notifications/:id/read | Mark read |
| GET | /api/health | Health check |
| GET | /api/admin/stats | Dashboard totals (admin) |
| GET | /api/admin/users?q=&page= | Search users (admin) |
| PATCH | /api/admin/users/:id | Change name / role / suspend (admin) |
| POST | /api/admin/users/:id/reset-password | Reset password (admin) |
| DELETE | /api/admin/users/:id | Delete user (admin) |
| GET, DELETE | /api/admin/projects[/:id] | List / inspect / delete projects (admin) |

Socket.io events (room per project): `task:created`, `task:updated`, `task:deleted`,
`comment:created`, `comment:deleted`, `members:changed`, `project:updated`,
`project:deleted`, `project:removed`, `notification`.

## Submission checklist (CodeAlpha)

- [ ] Upload this code to GitHub in a repo named `CodeAlpha_ProjectManagementTool`
- [ ] Post a video explanation on LinkedIn with the GitHub link, tagging @CodeAlpha
- [ ] Submit via the form shared in your WhatsApp group
- [ ] Remember: complete at least 2 tasks to get the certificate
