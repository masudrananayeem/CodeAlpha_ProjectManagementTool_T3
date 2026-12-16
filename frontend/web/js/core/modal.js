// ---------- Modal helpers ----------
function openModal(html, wide) {
  $('#modalRoot').innerHTML = `<div class="overlay" id="overlay"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.classList.add('modal-open');
  $('#overlay').addEventListener('mousedown', (e) => { if (e.target.id === 'overlay') closeModal(); });
}
function closeModal() {
  $('#modalRoot').innerHTML = '';
  document.body.classList.remove('modal-open');
  if (state.openTaskId) {
    state.openTaskId = null;
    if (getParams().has('task')) setParams({ task: '' }, false);
  }
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#overlay')) closeModal(); });

// Browser confirm() er bodole: alada layer, tai task modal er upore dileo oita hariye jay na
function confirmBox(message, { title = 'Are you sure?', okText = 'Confirm', danger = true } = {}) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'overlay confirm-layer';
    el.innerHTML = `<div class="modal confirm-modal" role="alertdialog" aria-modal="true"><h3>${esc(title)}</h3>
      <p style="color:var(--muted);font-size:14px;line-height:1.5;margin:0">${esc(message)}</p>
      <div class="modal-actions"><button class="btn btn-light" type="button" data-no>Cancel</button>
      <button class="btn ${danger ? 'btn-danger' : ''}" type="button" data-yes>${esc(okText)}</button></div></div>`;
    const done = (v) => { document.removeEventListener('keydown', onKey, true); el.remove(); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    document.addEventListener('keydown', onKey, true);
    el.querySelector('[data-no]').onclick = () => done(false);
    el.querySelector('[data-yes]').onclick = () => done(true);
    el.addEventListener('mousedown', (e) => { if (e.target === el) done(false); });
    document.body.appendChild(el);
    el.querySelector('[data-yes]').focus();
  });
}
