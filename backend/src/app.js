const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config');
const { notFoundApi, errorHandler } = require('./middleware/error');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1); // required on Render / reverse proxies for rate limiting
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || !config.CORS_ORIGIN) return cb(null, true);
      const clean = origin.replace(/\/+$/, '');
      if (config.CORS_ORIGIN.includes(clean)) return cb(null, true);
      return cb(null, false);
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '1mb' }));

// ---------- API Routes ----------
app.get('/api/health', (req, res) => res.json({ ok: true, db: 'mongodb', time: new Date().toISOString() }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/projects', require('./routes/projects'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/comments', require('./routes/comments'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', notFoundApi);

// ---------- Static Frontends (for local single-server dev) ----------
// Clean URLs: /projects -> projects.html, /admin/users -> admin/users.html (Vercel e vercel.json rewrites eta kore)
app.use('/admin', express.static(path.join(config.FRONTEND_DIR, 'admin'), { extensions: ['html'] }));
app.use(express.static(path.join(config.FRONTEND_DIR, 'web'), { extensions: ['html'] }));

// Unknown page -> 404.html (API er 404 upore JSON e dewa hoyeche)
app.use((req, res) => res.status(404).sendFile(path.join(config.FRONTEND_DIR, '404.html')));

app.use(errorHandler);

module.exports = app;
