# CodeAlpha_ProjectManagementTool — TaskFlow (v3.0)

**TaskFlow** is a full-stack, real-time collaborative project management platform inspired by Trello and Asana, built for the **CodeAlpha Full Stack Development Internship (Task 3)**.

## What's New & Improved (A-to-Z Upgrade)

- **Modern UI & Dark Mode:** Crisp Inter typography, KPI summary dashboard, custom project theme color swatches, and persistent Light/Dark theme toggle.
- **My Tasks Cross-Project View:** Dedicated view (`/my-tasks`) listing every task assigned to you across all workspace projects, sorted by due date and completion status.
- **Task Subtasks / Checklists:** Break down tasks into interactive checklist items with live progress badges (`☑ 2/4`) on Kanban cards.
- **Labels / Tags & Board Filtering:** Tag tasks (`#frontend`, `#bug`, `#v2`) and filter boards in real time by keyword, priority, or assignee.
- **Live Team Presence & Activity Feed:** See green online indicators on active project members' avatars and a real-time audit log of project events.
- **Account & Profile Management:** Built-in profile modal to update display name or change password, plus a "Leave Project" workflow for non-owner members.
- **Enhanced Admin Console:** Priority distribution analytics alongside workflow status bars, user suspension/role controls, password resets, and project inspection.
- **Clean, Professional English Messages & Codebase:** Standardized API error messages, logs, and UI labels throughout the stack.

## Project Structure

```
CodeAlpha_ProjectManagementTool/
├── backend/                 # Node.js + Express REST API, SQLite (WAL), Socket.io
│   ├── src/
│   │   ├── server.js        # HTTP + WebSocket entry point with graceful shutdown
│   │   ├── app.js           # Express middleware, Helmet, CORS, static hosting
│   │   ├── config.js        # Environment variable loader & validation
│   │   ├── db.js            # SQLite schema, indexes, automatic migrations & admin seed
│   │   ├── realtime.js      # Socket.io room management, live presence & notifications
│   │   ├── services.js      # Shared DB queries & project activity logger
│   │   ├── utils.js         # Input validation, tag normalization, ApiError
│   │   ├── middleware/      # JWT authentication, admin guard, JSON error handler
│   │   └── routes/          # auth, projects, tasks (+subtasks), comments, notifications, admin
│   ├── tests/test.js        # 90+ automated end-to-end tests
│   ├── .env.example
│   └── package.json
└── frontend/
    ├── web/                 # Main workspace app (Projects, Kanban Board, My Tasks, Profile)
    └── admin/               # Administrator console (Analytics, User & Project Management)
```

## Quick Start

**Requirement:** Node.js 22.5+ (uses built-in `node:sqlite` — no C++ build tools or Visual Studio required).

```bash
cd backend
npm install
cp .env.example .env      # optional: customize PORT, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm start
```

Or directly from the repository root:

```bash
npm install
npm start
```

- **Workspace Web App:** `http://localhost:3000`
- **Admin Console:** `http://localhost:3000/admin`

### Default Administrator Credentials

```
Email:    admin@taskflow.local
Password: Admin@123
```

## Running Tests

```bash
cd backend
npm test
```

Runs the full automated end-to-end test suite covering authentication, project colors, Kanban drag-and-drop reordering, tags, subtasks/checklists, live presence, activity logs, notifications, and admin controls.
