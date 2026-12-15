const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');
const { ApiError, paramId } = require('../utils');
const { isOwner } = require('../services');
const rt = require('../realtime');

router.use(auth);

router.delete('/:id', (req, res) => {
  const cid = paramId(req.params.id, 'Comment');
  const c = db.prepare('SELECT c.*, t.project_id FROM comments c JOIN tasks t ON t.id = c.task_id WHERE c.id = ?').get(cid);
  if (!c) throw new ApiError(404, 'Comment not found');
  if (c.user_id !== req.user.id && !isOwner(c.project_id, req.user.id))
    throw new ApiError(403, 'Only the comment author or project owner can delete this comment');
  db.prepare('DELETE FROM comments WHERE id = ?').run(cid);
  rt.emitProject(c.project_id, 'comment:deleted', { commentId: cid, taskId: c.task_id }, req.user.id);
  res.json({ ok: true });
});

module.exports = router;
