# REST API reference

Base URL: `/api` (same server locally, your Render URL in production). Send `Authorization: Bearer <token>` on every
endpoint except `register`, `login` and `health`. Errors are `{ "error": "message" }` with a 4xx/5xx status.

## Pagination format

List endpoints accept `?page=1&limit=20` (limit max 100). Response includes
`{ total, page, pages, limit }`. A `page` past the end returns the last page. Stable ordering (newest first, `_id` tie-break).

## Auth
| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register` | `{name,email,password}` |
| POST | `/auth/login` | `{email,password}` -> `{token,user}` |
| GET | `/auth/me` | current user |
| PUT | `/auth/me` | `{name}` |
| PUT | `/auth/password` | `{current_password,new_password}` |

## Projects (member only)
| Method | Path | Notes |
|---|---|---|
| GET | `/projects` | paginated; `q`, `role=owned\|shared` (default limit 12) |
| GET | `/projects/summary` | KPI counts for the dashboard |
| POST | `/projects` | create |
| GET / PUT / DELETE | `/projects/:id` | board data / edit (owner) / delete (owner) |
| POST / DELETE | `/projects/:id/members[/:userId]` | invite by email / remove (owner) |
| POST | `/projects/:id/leave` | leave project |
| POST | `/projects/:id/tasks` | create task |

## Tasks and comments
| Method | Path | Notes |
|---|---|---|
| GET | `/tasks/mine/list` | paginated; `q`, `status=open\|all\|todo\|inprogress\|review\|done`, `priority` (default limit 15) |
| GET | `/tasks/mine/count` | open-task count for the nav pill |
| GET / PUT / DELETE | `/tasks/:id` | detail / update (status, position, assignee ...) / delete |
| POST / PATCH / DELETE | `/tasks/:id/subtasks[/:sid]` | checklist |
| POST | `/tasks/:id/comments` | add comment |
| DELETE | `/comments/:id` | author or project owner |

## Notifications
| Method | Path | Notes |
|---|---|---|
| GET | `/notifications` | paginated; `filter=unread`; also returns `unread` |
| POST | `/notifications/read`, `/notifications/:id/read` | mark read |
| DELETE | `/notifications` | clear all |

## Admin (role `admin` only)
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/stats` | dashboard totals |
| GET | `/admin/users` | paginated; `q`, `role`, `status=active\|suspended` |
| POST | `/admin/users` | create `{name,email,password,role}` |
| PATCH | `/admin/users/:id` | `{name,email,role,is_active}` (not on yourself for role/status) |
| POST | `/admin/users/:id/reset-password` | `{new_password}` |
| DELETE | `/admin/users/:id` | also deletes projects they own |
| GET | `/admin/projects` | paginated; `q` |
| GET | `/admin/projects/:id` | project + members + paginated tasks |
| PATCH | `/admin/projects/:id` | `{name,description,color,owner_id}` (transfer ownership) |
| DELETE | `/admin/projects/:id` | delete |
| POST / DELETE | `/admin/projects/:id/members[/:userId]` | add by email / remove |
| GET / PATCH / DELETE | `/admin/tasks/:id` | view with comments / `{status,priority}` / delete |
| DELETE | `/admin/comments/:id` | moderate |
| POST | `/admin/broadcast` | `{message,audience:all\|admins}` notification to users |
| GET | `/admin/audit` | paginated; `q` - who did what |

## Socket.io events
Connect with `auth: { token }`. Server -> client: `notification`, `presence:update`, `task:created`, `task:updated`,
`task:deleted`, `comment:created`, `comment:deleted`, `members:changed`, `project:updated`, `project:deleted`, `project:removed`.
Client -> server: `project:join`, `project:leave`.
