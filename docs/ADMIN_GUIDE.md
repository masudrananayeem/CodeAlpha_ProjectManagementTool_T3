# Administrator guide

Open `/admin` and sign in with the admin account (created on first start from `ADMIN_EMAIL` / `ADMIN_PASSWORD`).
Change the password after the first login (log in to the web app -> Account).

| Area | What you can do |
|---|---|
| **Dashboard** | Totals, tasks by status / priority, newest users and projects |
| **Users** | Search, filter by role / status, **create**, **edit name & email**, promote / demote admin, suspend / activate (active sessions are cut instantly), reset password, delete (their owned projects are deleted too) |
| **Projects** | Search, open a project, **edit** name / description / colour, **transfer ownership**, **add / remove members**, delete |
| **Tasks & comments** | Inside a project: change a task's status / priority, delete a task, delete any comment (moderation) |
| **Announcements** | Send a notification to all active users or admins only (appears in the bell, and as a pop-up when online) |
| **Audit log** | Searchable record of every admin change (who, what, target, when) |

Safety rules built in: an admin cannot suspend, demote or delete their own account; a project owner cannot be removed
(transfer ownership first); destructive actions ask for confirmation.
