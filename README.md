# CodeAlpha_ProjectManagementTool — TaskFlow (v4.0 Cloud Edition)

**TaskFlow** is a full-stack, real-time collaborative project management platform built with **Node.js, Express, MongoDB (Mongoose), and Socket.io**, ready for live deployment on **MongoDB Atlas + Render + Vercel**.

## Key Features
- **Modern User Workspace:** Personalized hero dashboard, KPI cards with icon badges, project search & role filters (All / Owned / Shared), custom project theme colors, and persistent Light/Dark mode.
- **Real-Time Kanban Board:** Drag-and-drop columns (To Do, In Progress, Review, Done), priority badges, labels/tags, subtasks/checklists, live team online presence, and project activity feed.
- **Cross-Project My Tasks View:** Track all tasks assigned to you across every project.
- **Enhanced Admin Console:** Dark mode toggle, system KPI cards, workflow & priority analytics with percentages, user management (role, suspend, reset password, delete), and project oversight.
- **Cloud-Ready Stack:** 100% pure JavaScript dependencies (zero C++ build tools), MongoDB Atlas persistence, `render.yaml` Blueprint, and `frontend/vercel.json` routing.

---

## Local Development

1. Set up a free MongoDB database (local MongoDB or MongoDB Atlas).
2. Configure environment variables:
   ```bash
   cd backend
   cp .env.example .env
   # Edit .env and paste your MONGODB_URI
   npm install
   npm start
   ```
3. Open:
   - **Web App:** `http://localhost:3000`
   - **Admin Console:** `http://localhost:3000/admin` (`admin@taskflow.local` / `Admin@123`)

---

## Live Deployment Guide (MongoDB Atlas + Render + Vercel)

### Step 1: Database on MongoDB Atlas (Free)
1. Go to [MongoDB Atlas](https://www.mongodb.com/atlas) and create a free **M0 Cluster**.
2. Create a Database User (username & password).
3. In **Network Access**, click **Add IP Address** -> **Allow Access from Anywhere (`0.0.0.0/0`)**.
4. Click **Connect** -> **Drivers** and copy your connection string:
   ```
   mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/taskflow?retryWrites=true&w=majority
   ```

### Step 2: Backend on Render (Free)
1. Push this repository to GitHub.
2. Go to [Render](https://render.com) -> **New +** -> **Web Service** -> connect your GitHub repo.
3. Configure:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. Add Environment Variables:
   - `NODE_ENV` = `production`
   - `MONGODB_URI` = *(your MongoDB Atlas URI from Step 1)*
   - `JWT_SECRET` = *(any long random string)*
   - `ADMIN_EMAIL` = `admin@taskflow.local`
   - `ADMIN_PASSWORD` = `Admin@123`
   - `CORS_ORIGIN` = *(leave empty first, then paste your Vercel URL after Step 3)*
5. Deploy and copy your Render URL (e.g. `https://taskflow-backend.onrender.com`).

### Step 3: Frontend on Vercel (Free)
1. Open `frontend/web/config.js` and `frontend/admin/config.js` and set your Render URL:
   ```js
   window.TASKFLOW_API = 'https://taskflow-backend.onrender.com';
   ```
2. Commit and push to GitHub.
3. Go to [Vercel](https://vercel.com) -> **Add New Project** -> import your GitHub repo.
4. Set **Root Directory** to `frontend` and click **Deploy**. (`frontend/vercel.json` automatically routes `/` to the Web App and `/admin` to the Admin Console.)
5. Copy your Vercel URL (e.g. `https://taskflow-app.vercel.app`) and paste it into Render's `CORS_ORIGIN` environment variable.
