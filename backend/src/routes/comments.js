const router = require('express').Router();
const { Comment } = require('../models');
const { auth } = require('../middleware/auth');
const { ApiError, asyncH, paramId } = require('../utils');
const { isOwner } = require('../services');
const rt = require('../realtime');

router.use(auth);

router.delete(
  '/:id',
  asyncH(async (req, res) => {
    const cid = paramId(req.params.id, 'Comment');
    const c = await Comment.findById(cid).lean();
    if (!c) throw new ApiError(404, 'Comment not found');
    const pid = String(c.project_id);
    if (String(c.user_id) !== req.user.id && !(await isOwner(pid, req.user.id))) {
      throw new ApiError(403, 'Only the comment author or project owner can delete this comment');
    }
    await Comment.deleteOne({ _id: cid });
    rt.emitProject(pid, 'comment:deleted', { commentId: cid, taskId: String(c.task_id) }, req.user.id);
    res.json({ ok: true });
  })
);

module.exports = router;
