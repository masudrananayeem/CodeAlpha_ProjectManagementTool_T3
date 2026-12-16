const router = require('express').Router();
const { Notification } = require('../models');
const { auth } = require('../middleware/auth');
const { asyncH, paramId, pageParams, pageMeta } = require('../utils');

router.use(auth);

router.get(
  '/',
  asyncH(async (req, res) => {
    const pp = pageParams(req.query, 20);
    const filter = { user_id: req.user.id };
    if (req.query.filter === 'unread') filter.is_read = false;
    const [total, unread] = await Promise.all([
      Notification.countDocuments(filter),
      Notification.countDocuments({ user_id: req.user.id, is_read: false }),
    ]);
    const { page, pages, limit, offset } = pageMeta(total, pp.page, pp.limit);
    const docs = await Notification.find(filter).sort({ created_at: -1, _id: -1 }).skip(offset).limit(limit).lean();
    const notifications = docs.map((n) => ({
      id: String(n._id),
      user_id: String(n.user_id),
      message: n.message,
      project_id: n.project_id ? String(n.project_id) : null,
      task_id: n.task_id ? String(n.task_id) : null,
      is_read: n.is_read ? 1 : 0,
      created_at: n.created_at,
    }));
    res.json({ notifications, unread, total, page, pages, limit });
  })
);

router.post(
  '/read',
  asyncH(async (req, res) => {
    await Notification.updateMany({ user_id: req.user.id, is_read: false }, { $set: { is_read: true } });
    res.json({ ok: true });
  })
);

router.post(
  '/:id/read',
  asyncH(async (req, res) => {
    const nid = paramId(req.params.id, 'Notification');
    await Notification.updateOne({ _id: nid, user_id: req.user.id }, { $set: { is_read: true } });
    res.json({ ok: true });
  })
);

router.delete(
  '/',
  asyncH(async (req, res) => {
    await Notification.deleteMany({ user_id: req.user.id });
    res.json({ ok: true });
  })
);

module.exports = router;
