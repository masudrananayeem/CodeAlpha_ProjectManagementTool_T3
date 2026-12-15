const router = require('express').Router();
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const config = require('../config');
const { auth, signToken } = require('../middleware/auth');
const { ApiError, isStr, textField, publicUser } = require('../utils');

// brute-force theke bachar jonno (test mode e off)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  message: { error: 'Onek beshi try hoyeche. Kichukkhon pore abar chesta koro' },
});

router.post('/register', limiter, (req, res) => {
  const { email, password } = req.body || {};
  const name = textField((req.body || {}).name, 'Name', { max: 80, required: true });
  if (!isStr(email) || !isStr(password) || !password) throw new ApiError(400, 'Name, email ar password dorkar');
  if (password.length < 6) throw new ApiError(400, 'Password minimum 6 character hote hobe');
  if (password.length > 100) throw new ApiError(400, 'Password onek boro');
  const mail = email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(mail) || mail.length > 120) throw new ApiError(400, 'Email valid noy');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(mail))
    throw new ApiError(409, 'Ei email diye already account ache');
  const info = db
    .prepare('INSERT INTO users (name, email, password_hash) VALUES (?,?,?)')
    .run(name, mail, bcrypt.hashSync(password, 10));
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

router.post('/login', limiter, (req, res) => {
  const { email, password } = req.body || {};
  if (!isStr(email) || !isStr(password) || !email || !password) throw new ApiError(400, 'Email ar password dorkar');
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) throw new ApiError(401, 'Email ba password vul');
  if (!user.is_active) throw new ApiError(403, 'Ei account suspend kora hoyeche. Admin er sathe jogajog koro');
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
  if (!isStr(current_password) || !isStr(new_password)) throw new ApiError(400, 'Current ar new password dorkar');
  if (new_password.length < 6 || new_password.length > 100)
    throw new ApiError(400, 'Notun password 6 theke 100 character hote hobe');
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(current_password, row.password_hash)) throw new ApiError(400, 'Current password vul');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(new_password, 10), req.user.id);
  res.json({ ok: true });
});

module.exports = router;
