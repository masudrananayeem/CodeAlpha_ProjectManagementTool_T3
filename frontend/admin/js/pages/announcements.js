// announcements.html - send a notification to everyone / admins
if (requireAdmin()) {
  renderShell('announce');
  $('#content').innerHTML = `
    <div class="main-head"><h2>Announcements</h2></div>
    <div class="panel narrow-panel">
      <p class="muted-p">Send a notification to users. It appears instantly in their bell (and as a pop-up if they are online).</p>
      <form id="bForm">
        <label>Audience</label>
        <select name="audience"><option value="all">All active users</option><option value="admins">Admins only</option></select>
        <label>Message <small id="cnt" class="muted-p">0/300</small></label>
        <textarea name="message" maxlength="300" required rows="4" placeholder="e.g. Scheduled maintenance tonight at 11 PM."></textarea>
        <div class="form-actions"><button class="btn" type="submit">Send announcement</button></div>
      </form>
    </div>`;
  const ta = $('#bForm').message;
  ta.oninput = () => { $('#cnt').textContent = ta.value.length + '/300'; };
  $('#bForm').onsubmit = (e) => {
    e.preventDefault();
    withBusy(e.target.querySelector('button[type=submit]'), async () => {
      const f = Object.fromEntries(new FormData(e.target));
      if (!(await confirmBox(`Send this to ${f.audience === 'admins' ? 'all admins' : 'ALL active users'}?`, { title: 'Send announcement', okText: 'Send', danger: false }))) return;
      try { const r = await api('/admin/broadcast', 'POST', f); toast(`Sent to ${r.sent} user(s)`); e.target.reset(); $('#cnt').textContent = '0/300'; }
      catch (err) { toast(err.message, true); }
    });
  };
}
