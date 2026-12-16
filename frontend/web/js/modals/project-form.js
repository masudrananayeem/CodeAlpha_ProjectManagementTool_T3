// ---------- Create / edit project modal (projects page + board page) ----------
function projectModal(existing) {
  let selectedColor = (existing && existing.color) || PROJECT_COLORS[0];
  openModal(`
    <h3>${existing ? 'Project Settings' : 'Create New Project'}</h3>
    <form id="pForm">
      <label>Project Name</label>
      <input name="name" required maxlength="80" placeholder="e.g. Website Launch Q4" value="${esc(existing ? existing.name : '')}" />
      <label>Description</label>
      <textarea name="description" placeholder="What is this project about?">${esc(existing ? existing.description : '')}</textarea>
      <label>Theme Color</label>
      <div class="swatches" id="colorSwatches">
        ${PROJECT_COLORS.map((c) => `<button type="button" class="swatch ${c === selectedColor ? 'selected' : ''}" data-color="${c}" aria-label="Color ${c}" style="background:${c}"></button>`).join('')}
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-light" id="cancelP">Cancel</button>
        <button class="btn" type="submit">${existing ? 'Save Changes' : 'Create Project'}</button>
      </div>
    </form>`);
  $('#cancelP').onclick = closeModal;
  $$('#colorSwatches .swatch').forEach((btn) => {
    btn.onclick = () => {
      selectedColor = btn.dataset.color;
      $$('#colorSwatches .swatch').forEach((s) => s.classList.remove('selected'));
      btn.classList.add('selected');
    };
  });
  $('#pForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    f.color = selectedColor;
    try {
      if (existing) { await api('/projects/' + existing.id, 'PUT', f); closeModal(); refreshProject(); }
      else { const d = await api('/projects', 'POST', f); closeModal(); location.href = '/project?id=' + d.project.id; }
    } catch (err) { toast(err.message, true); }
  };
}
