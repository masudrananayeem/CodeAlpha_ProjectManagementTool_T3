const router = require('express').Router();
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const config = require('../config');
const { auth, signToken } = require('../middleware/auth');
const { ApiError, isStr, textField, publicUser } = require('../utils');

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

router.post('/register', limiter, (req, res) => {
  const { email, password } = req.body || {};
  const name = textField((req.body || {}).name, 'Name', { max: 80, required: true });
  if (!isStr(email) || !isStr(password) || !password) throw new ApiError(400, 'Name, email, and password are required');
  if (password.length < 6) throw new ApiError(400, 'Password must be at least 6 characters');
  if (password.length > 100) throw new ApiError(400, 'Password cannot exceed 100 characters');
  const mail = email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(mail) || mail.length > 120) throw new ApiError(400, 'Please enter a valid email address');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(mail))
    throw new ApiError(409, 'An account with this email already exists');
  const info = db
    .prepare('INSERT INTO users (name, email, password_hash) VALUES (?,?,?)')
    .run(name, mail, bcrypt.hashSync(password, 10));
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

router.post('/login', limiter, (req, res) => {
  const { email, password } = req.body || {};
  if (!isStr(email) || !isStr(password) || !email || !password) throw new ApiError(400, 'Email and password are required');
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) throw new ApiError(401, 'Invalid email or password');
  if (!user.is_active) throw new ApiError(403, 'This account has been suspended. Please contact an administrator.');
  res.json({ token: signToken(user), user: publicUser(user) });
});

router.get('/me', auth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.put('/me', auth, (req, res) => {
  const name = textField((req.body || {}).name, 'Name', { max: 80, required: true });
  db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, req.user.id);
  res.json({ user: publicUser({ ...req.user, name }) });
});

router.put('/password', auth, (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (!isStr(current_password) || !isStr(new_password)) throw new ApiError(400, 'Current and new password are required');
  if (new_password.length < 6 || new_password.length > 100)
    throw new ApiError(400, 'New password must be between 6 and 100 characters');
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(current_password, row.password_hash)) throw new ApiError(400, 'Current password is incorrect');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(new_password, 10), req.user.id);
  res.json({ ok: true });
});

module.exports = router;
