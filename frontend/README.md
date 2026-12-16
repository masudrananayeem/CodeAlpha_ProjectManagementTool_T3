# Frontend

Plain HTML + CSS + JavaScript (no build step). Two apps, and **every screen is its own HTML page** (real URLs,
back/forward button and refresh work, links can be shared).

## Pages

| Web app (`/`) | File | | Admin panel (`/admin`) | File |
|---|---|---|---|---|
| `/` | `index.html` (redirects) | | `/admin/` | `index.html` (dashboard) |
| `/login` | `login.html` | | `/admin/login` | `login.html` |
| `/register` | `register.html` | | `/admin/users` | `users.html` |
| `/projects` | `projects.html` | | `/admin/projects` | `projects.html` |
| `/project?id=<id>` (`&task=<id>` opens a task) | `project.html` | | `/admin/project?id=<id>` | `project.html` |
| `/my-tasks` | `my-tasks.html` | | | |
| `/notifications` | `notifications.html` | | | |
| `/account` | `account.html` | | | |

Pages that need a login redirect to `/login?next=...` (admin: `/admin/login`) and come back after sign-in.

## Pagination

Every list is paginated **on the server** (`?page=&limit=&q=...`) and uses one shared pager component
(`js/core/pager.js`): "Showing 25–36 of 57", numbered pages with `…`, Prev/Next, and a per-page selector.
Page, page size, search and filters live in the URL (`/projects?page=3&q=app&role=owned`), so refresh and the back button
keep your place. A page number past the end is clamped to the last page by the API.

| Screen | Page sizes |
|---|---|
| Projects | 12 / 24 / 48 |
| My Tasks | 10 / 20 / 50 |
| Notifications | 20 / 50 |
| Admin users / projects | 10 / 20 / 50 / 100 |
| Admin project -> tasks | 10 / 20 / 50 |

The kanban board loads one project's tasks at once and shows 20 per column with a "Show more" button.

## Responsive

* **<= 780px (web):** hamburger menu, full-width notification sheet, kanban columns swipe sideways (snap), tables become
  cards, modals become full-screen sheets, compact pager. Drag & drop does not exist on touch screens, so the task dialog has a
  **Move to** dropdown.
* **<= 860px (admin):** sidebar becomes a slide-in drawer, tables become cards.

## Folder layout

```
frontend/
├── web/
│   ├── *.html                   one file per page (see table)
│   ├── config.js                Backend URL (set your Render URL here for Vercel)
│   ├── assets/, vendor/         favicon, bundled socket.io client
│   ├── css/                     base, navbar, forms, auth, dashboard, board, my-tasks, modals, toasts, pager, responsive
│   └── js/
│       ├── core/                state, theme, utils (url/query helpers), api, auth (guards), modal, pager
│       ├── features/            layout (top bar), notifications, socket
│       ├── pages/               auth (login+register), projects, my-tasks, board, notifications, account
│       └── modals/              project-form, task-form, task-detail, members
├── admin/
│   ├── *.html                   index (dashboard), login, users, projects, project
│   ├── config.js, assets/
│   ├── css/                     base, login, layout, cards, tables, modal, pager, responsive
│   └── js/
│       ├── core/                state, utils, api (+ admin guard), pager
│       ├── layout.js            sidebar / mobile drawer + URL-state helpers
│       └── pages/               login, dashboard, users, projects, project
└── vercel.json                  clean-URL rewrites (/projects -> web/projects.html, /admin/users -> admin/users.html ...)
```

Scripts are classic (non-module) scripts that share one global scope; each page lists the ones it needs at the bottom of
its HTML. Asset paths are absolute (`/css/...`, `/admin/css/...`). When you add a page, add a rewrite for it in
`vercel.json` (locally the Express server already serves `/<name>` -> `<name>.html`).
