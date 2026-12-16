# Frontend

Plain HTML + CSS + JavaScript (no build step), split into small files. Two apps:

```
frontend/
├── web/                         User app            -> /
│   ├── index.html
│   ├── config.js                Backend URL (set your Render URL here for Vercel)
│   ├── assets/                  favicon
│   ├── vendor/                  socket.io client (bundled, no CDN needed)
│   ├── css/                     base, navbar, forms, auth, dashboard, board, my-tasks, modals, toasts, responsive
│   └── js/
│       ├── core/                state, theme, utils, api (fetch wrapper), modal helpers
│       ├── features/            auth, socket (real-time), notifications, profile, topbar
│       ├── pages/               projects (dashboard), my-tasks, board (kanban)
│       ├── modals/              task-form, task-detail (subtasks + comments), members
│       └── router.js            hash router + app start
├── admin/                       Admin panel         -> /admin
│   ├── index.html
│   ├── config.js
│   ├── assets/
│   ├── css/                     base, login, layout, cards, tables, modal, responsive
│   └── js/
│       ├── core/                state, utils, api
│       ├── pages/               login, shell, dashboard, users, projects, list-helpers
│       └── main.js              app start
└── vercel.json                  Vercel routing (/ -> web, /admin -> admin)
```

Scripts are classic (non-module) scripts that share one global scope and are loaded in the order listed in each
`index.html`. When you add a file, add its `<script>` / `<link>` tag in the right place.
