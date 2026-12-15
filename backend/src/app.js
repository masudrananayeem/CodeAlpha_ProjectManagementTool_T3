const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config');
require('./db'); // schema + default admin
const { notFoundApi, errorHandler } = require('./middleware/error');

const app = express();

app.disable('x-powered-by');
app.use(
  helmet({
    // frontend vanilla JS + inline style use kore, tai CSP ekhane off rakha hoyeche
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(cors({ origin: config.CORS_ORIGIN || true }));
app.use(express.json({ limit: '1mb' }));

// ---------- API ----------
app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/projects', require('./routes/projects'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/comments', require('./routes/comments'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', notFoundApi);

// ---------- Frontend (same server theke serve hoy) ----------
// /admin -> frontend/admin , baki shob -> frontend/web
app.use('/admin', express.static(path.join(config.FRONTEND_DIR, 'admin')));
app.use(express.static(path.join(config.FRONTEND_DIR, 'web')));

app.use(errorHandler);

module.exports = app;
