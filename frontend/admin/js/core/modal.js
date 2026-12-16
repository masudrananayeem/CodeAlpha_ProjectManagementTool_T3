// ---------- Modal + confirm/prompt dialogs (browser confirm()/prompt() er bodole) ----------
function openModal(html) {
  $('#modalRoot').innerHTML = `<div class="overlay" id="ov"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  $('#ov').addEventListener('mousedown', (e) => { if (e.target.id === 'ov') closeModal(); });
  const first = $('#ov input, #ov select, #ov textarea');
  if (first) first.focus();
}
function closeModal() { $('#modalRoot').innerHTML = ''; }

function confirmBox(message, { title = 'Are you sure?', okText = 'Confirm', danger = true } = {}) {
  return new Promise((resolve) => {
    openModal(`<h3>${esc(title)}</h3><p class="muted-p">${esc(message)}</p>
      <div class="modal-actions"><button class="btn btn-light" id="cNo" type="button">Cancel</button>
      <button class="btn ${danger ? 'btn-danger' : ''}" id="cYes" type="button">${esc(okText)}</button></div>`);
    const done = (v) => { closeModal(); resolve(v); };
    $('#cNo').onclick = () => done(false); $('#cYes').onclick = () => done(true);
    $('#ov').addEventListener('mousedown', (e) => { if (e.target.id === 'ov') resolve(false); });
    $('#cYes').focus();
  });
}
function promptBox(message, { title = 'Enter value', type = 'text', okText = 'Save', placeholder = '' } = {}) {
  return new Promise((resolve) => {
    openModal(`<h3>${esc(title)}</h3><form id="pbForm"><label>${esc(message)}</label>
      <input name="v" type="${type}" placeholder="${esc(placeholder)}" required />
      <div class="modal-actions"><button class="btn btn-light" id="pNo" type="button">Cancel</button><button class="btn" type="submit">${esc(okText)}</button></div></form>`);
    $('#pNo').onclick = () => { closeModal(); resolve(null); };
    $('#pbForm').onsubmit = (e) => { e.preventDefault(); const v = e.target.v.value; closeModal(); resolve(v); };
    $('#ov').addEventListener('mousedown', (e) => { if (e.target.id === 'ov') resolve(null); });
  });
}
// Button disable kore double-submit thamay
async function withBusy(btn, fn) {
  if (btn.disabled) return;
  btn.disabled = true;
  try { return await fn(); } finally { btn.disabled = false; }
}
