// --- Admin RBAC ---
  function renderAdmin() {
    const role = document.getElementById('roleSelect').value;
    document.getElementById('userBadge').textContent = role.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
    const insightsBtn = document.querySelector('button[onclick*="insights"]');
    if (insightsBtn) {
      insightsBtn.style.display = (isLoggedIn && ['admin', 'scouting_lead', 'programmer'].includes(role)) ? '' : 'none';
    }
    const adminUsers = document.getElementById('admin-users');
    if (adminUsers) {
      adminUsers.innerHTML = role === 'admin'
        ? '<span class="badge badge-ok">Admin Permission: Can promote/add team_users in D1</span>'
        : `<span class="badge badge-warn">Role "${role}": User management restricted to Admin</span>`;
    }
  }
  renderAdmin();

  function addResource() {
    const t = document.getElementById('new-res-title').value;
    if (!t) return;
    resources.unshift({ title: t, type: 'D1 + R2' });
    renderPublic();
    document.getElementById('new-res-title').value = '';
    alert('Published to D1! Check the Public Site tab.');
  }

  // --- 1. Theme & Color ---
  function updateTheme(color) {
    try { localStorage.setItem(); } catch (_) {} if (typeof logAudit === "function") logAudit("Changed accent color to " + color);
    document.documentElement.style.setProperty('--accent', color);
    document.documentElement.style.setProperty('--accent-hover', color);
  }
  function toggleThemeMode(mode) {
    try { localStorage.setItem(); } catch (_) {} if (typeof logAudit === "function") logAudit("Switched theme to " + mode + " mode");
    const r = document.documentElement.style;
    if (mode === 'light') {
      r.setProperty('--bg', '#f8fafc');
      r.setProperty('--surface', '#ffffff');
      r.setProperty('--surface-2', '#f1f5f9');
      r.setProperty('--border', '#cbd5e1');
      r.setProperty('--text', '#0f172a');
      r.setProperty('--muted', '#475569');
    } else {
      r.setProperty('--bg', '#000000');
      r.setProperty('--surface', '#0a0a0a');
      r.setProperty('--surface-2', '#141414');
      r.setProperty('--border', '#2a2a2a');
      r.setProperty('--text', '#ffffff');
      r.setProperty('--muted', '#a1a1aa');
    }
  }

  // --- 2. Section Toggles & Order ---
  const sections = [
    { id: 'sec-specs', label: 'Robot Specs', visible: true },
    { id: 'sec-resources-faq', label: 'Resources & FAQs', visible: true },
    { id: 'sec-contact', label: 'Contact Form', visible: true }
  ];
  function renderSectionControls() {
    const container = document.getElementById('public-sections');
    sections.forEach(s => {
      const el = document.getElementById(s.id);
      el.style.display = s.visible ? '' : 'none';
      container.appendChild(el);
    });
    document.getElementById('section-controls').innerHTML = sections.map((s, idx) => `
      <div style="display:flex; justify-content:space-between; align-items:center; background:var(--surface-2); padding:0.4rem 0.6rem; border-radius:6px; border:1px solid var(--border);">
        <label style="display:flex; align-items:center; gap:0.4rem; cursor:pointer; font-size:0.85rem;">
          <input type="checkbox" ${s.visible ? 'checked' : ''} onchange="toggleSection(${idx})" style="width:auto; margin:0;" />
          ${s.label}
        </label>
        <div style="display:flex; gap:0.25rem;">
          <button class="btn btn-secondary btn-sm" onclick="moveSection(${idx}, -1)" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button class="btn btn-secondary btn-sm" onclick="moveSection(${idx}, 1)" ${idx === sections.length - 1 ? 'disabled' : ''}>↓</button>
        </div>
      </div>
    `).join('');
  }
  function toggleSection(idx) {
    sections[idx].visible = !sections[idx].visible;
    renderSectionControls();
  }
  function moveSection(idx, dir) {
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    [sections[idx], sections[target]] = [sections[target], sections[idx]];
    renderSectionControls();
  }
  renderSectionControls();

  // --- 3. Scouting Form Builder (Match + Pit) ---
  const scoutingMetrics = [
    { target: 'match', name: 'Robot Status', type: 'single', opts: ['Active', 'Disabled', 'No-Show'] },
    { target: 'match', name: 'Autonomous Path & Waypoints', type: 'field' },
    { target: 'match', name: 'Auto Consistency (1.5x)', type: 'slider', val: 3 },
    { target: 'match', name: 'Cycle Speed Range (sec)', type: 'range', min: 4, max: 12 },
    { target: 'pit', name: 'Drivetrain Type', type: 'single', opts: ['Swerve', 'Tank', 'Mecanum'] },
    { target: 'pit', name: 'Scoring Capabilities', type: 'multi', opts: ['Speaker', 'Amp', 'Trap', 'Climb'] },
    { target: 'match', name: 'General Comments', type: 'text' },
    { target: 'pit', name: 'General Comments', type: 'text' }
  ];

  function renderFieldHTML(m, i) {
    if (m.type === 'slider') {
      return `<div class="scout-field" data-type="slider" data-name="${m.name}" style="margin-bottom:0.75rem;">
        <label class="muted">${m.name}: <strong id="val-m-${i}">${m.val || 3}</strong>/5</label>
        <input type="range" min="1" max="5" value="${m.val || 3}" oninput="document.getElementById('val-m-${i}').textContent=this.value" style="margin-bottom:0;" />
      </div>`;
    }
    if (m.type === 'range') {
      return `<div class="scout-field" data-type="range" data-name="${m.name}" style="margin-bottom:0.75rem;">
        <label class="muted">${m.name} (Min – Max) <span style="color:var(--red);">*</span></label>
        <div style="display:flex; gap:0.5rem;">
          <input type="number" placeholder="Min" value="" style="margin:0;" />
          <input type="number" placeholder="Max" value="" style="margin:0;" />
        </div>
      </div>`;
    }
    if (m.type === 'multi') {
      return `<div class="scout-field" data-type="multi" data-name="${m.name}" style="margin-bottom:0.75rem;">
        <label class="muted" style="display:block; margin-bottom:0.3rem;">${m.name} (Multiple Choice) <span style="color:var(--red);">*</span></label>
        <div style="display:flex; flex-wrap:wrap; gap:0.75rem;">
          ${(m.opts || ['Option A', 'Option B']).map(o => `<label style="display:flex; align-items:center; gap:0.3rem; cursor:pointer; font-size:0.88rem;"><input type="checkbox" style="width:auto; margin:0;" /> ${o}</label>`).join('')}
        </div>
      </div>`;
    }
    if (m.type === 'single') {
      return `<div class="scout-field" data-type="single" data-name="${m.name}" style="margin-bottom:0.75rem;">
        <label class="muted" style="display:block; margin-bottom:0.3rem;">${m.name} (Single Choice) <span style="color:var(--red);">*</span></label>
        <div style="display:flex; flex-wrap:wrap; gap:0.75rem;">
          ${(m.opts || ['Yes', 'No']).map((o, idx) => `<label style="display:flex; align-items:center; gap:0.3rem; cursor:pointer; font-size:0.88rem;"><input type="radio" name="radio-${i}" style="width:auto; margin:0;" /> ${o}</label>`).join('')}
        </div>
      </div>`;
    }
    if (m.type === 'text') {
      return `<div class="scout-field" data-type="text" data-name="${m.name}" style="margin-bottom:0.75rem;">
        <label class="muted">${m.name} <span style="color:var(--red);">*</span></label>
        <input type="text" placeholder="Enter response..." value="" style="margin-bottom:0;" />
      </div>`;
    }
    if (m.type === 'field') {
      return `<div class="scout-field" data-type="field" data-name="${m.name}" style="margin-bottom:0.75rem;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.3rem;">
          <label class="muted">${m.name} (Field Map — Tap to Mark) <span style="color:var(--red);">*</span></label>
          <button type="button" class="btn btn-secondary btn-sm" onclick="const c=this.closest('.scout-field').querySelector('canvas');c.dataset.marked='false';drawRebuiltField(c);">Clear</button>
        </div>
        <div style="background:#0d131d; border:1px solid var(--border); border-radius:8px; padding:0.5rem; text-align:center;">
          <canvas width="260" height="130" style="width:100%; max-width:260px; border:1px dashed var(--border); cursor:crosshair;" onclick="this.dataset.marked='true';const r=this.getBoundingClientRect(),c=this.getContext('2d');c.fillStyle='#f97316';c.beginPath();c.arc((event.clientX-r.left)*(260/r.width),(event.clientY-r.top)*(130/r.height),5,0,Math.PI*2);c.fill();"></canvas>
        </div>
      </div>`;
    }
    return '';
  }

  function openAdminSub(sub) {
    document.getElementById('admin-hub').style.display = sub === 'hub' ? 'grid' : 'none';
    document.querySelectorAll('.admin-sub').forEach(el => el.style.display = 'none');
    if (sub !== 'hub') {
      document.getElementById('admin-sub-' + sub).style.display = 'block';
    }
  }

  function renderScoutingMetrics() {
    document.getElementById('custom-scouting-metrics').innerHTML =
      scoutingMetrics.map((m, i) => m.target === 'match' ? renderFieldHTML(m, i) : '').join('');
    document.getElementById('custom-pit-metrics').innerHTML =
      scoutingMetrics.map((m, i) => m.target === 'pit' ? renderFieldHTML(m, i) : '').join('');

    const renderList = (target) => {
      const items = scoutingMetrics.map((m, i) => ({ m, i })).filter(x => x.m.target === target);
      return items.map(({ m, i }, pos) => `
        <div id="metric-row-${i}" style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; background:var(--surface-2); padding:0.35rem 0.6rem; border-radius:6px; font-size:0.82rem;">
          <span style="flex:1;">${m.name} <span class="muted">(${m.type})</span></span>
          <div style="display:flex; gap:0.2rem;">
            <button class="btn btn-secondary btn-sm" onclick="moveScoutingMetric(${i}, -1, '${target}')" ${pos === 0 ? 'disabled' : ''}>↑</button>
            <button class="btn btn-secondary btn-sm" onclick="moveScoutingMetric(${i}, 1, '${target}')" ${pos === items.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="btn btn-secondary btn-sm" onclick="editScoutingMetric(${i})">✏️</button>
            <button class="btn btn-secondary btn-sm" onclick="removeScoutingMetric(${i})">✕</button>
          </div>
        </div>
      `).join('') || '<span class="muted" style="font-size:0.82rem;">No fields yet.</span>';
    };

    document.getElementById('admin-metrics-match').innerHTML = renderList('match');
    document.getElementById('admin-metrics-pit').innerHTML = renderList('pit');
    clearCanvas();
  }

  function moveScoutingMetric(idx, dir, target) {
    const indices = scoutingMetrics.map((m, i) => m.target === target ? i : -1).filter(i => i !== -1);
    const pos = indices.indexOf(idx);
    const swapPos = pos + dir;
    if (swapPos < 0 || swapPos >= indices.length) return;
    const swapIdx = indices[swapPos];
    formDirty = true; [scoutingMetrics[idx], scoutingMetrics[swapIdx]] = [scoutingMetrics[swapIdx], scoutingMetrics[idx]];
    renderScoutingMetrics();
  }

  function editScoutingMetric(idx) {
    const row = document.getElementById(`metric-row-${idx}`);
    if (!row) return;
    const current = scoutingMetrics[idx].name;
    row.innerHTML = `
      <input type="text" id="edit-metric-${idx}" value="${current}" style="margin:0; padding:0.25rem 0.5rem; flex:1;" />
      <button class="btn btn-sm" onclick="saveMetricEdit(${idx})">Save</button>
      <button class="btn btn-secondary btn-sm" onclick="renderScoutingMetrics()">Cancel</button>
    `;
  }

  function saveMetricEdit(idx) {
    const val = document.getElementById(`edit-metric-${idx}`).value.trim();
    if (val) { scoutingMetrics[idx].name = val; formDirty = true; }
    renderScoutingMetrics();
  }

  function toggleBuilderInputs() {
    const type = document.getElementById('new-metric-type').value;
    document.getElementById('new-metric-opts').style.display = (type === 'multi' || type === 'single') ? 'block' : 'none';
    document.getElementById('new-metric-range').style.display = (type === 'range') ? 'flex' : 'none';
  }
  toggleBuilderInputs();

  function addScoutingMetric() {
    const target = document.getElementById('new-metric-target').value;
    const type = document.getElementById('new-metric-type').value;
    const name = document.getElementById('new-metric-name').value.trim();
    const optsRaw = document.getElementById('new-metric-opts').value.trim();
    const min = parseInt(document.getElementById('new-metric-min').value) || 1;
    const max = parseInt(document.getElementById('new-metric-max').value) || 10;
    if (!name) {
      alert('Please enter a Question / Metric Name first.');
      return;
    }
    const opts = optsRaw ? optsRaw.split(',').map(s => s.trim()).filter(Boolean) : ['Option 1', 'Option 2'];
    logAudit("Added " + target + " field: " + name); formDirty = true; scoutingMetrics.push({ target, name, type, val: 3, min, max, opts });
    document.getElementById('new-metric-name').value = '';
    document.getElementById('new-metric-opts').value = '';
    renderScoutingMetrics();
  }

  function removeScoutingMetric(i) {
    logAudit("Removed field: " + scoutingMetrics[i].name); formDirty = true; scoutingMetrics.splice(i, 1);
    renderScoutingMetrics();
  }
  renderScoutingMetrics();

// --- Audit Log ---
const auditLog = [];
function logAudit(action) {
  auditLog.unshift({ time: new Date().toLocaleTimeString(), user: currentUserName || 'Admin', action });
  const el = document.getElementById('audit-log-list');
  if (el) {
    el.innerHTML = auditLog.map(a => '<div style="background:var(--surface-2); padding:0.4rem 0.65rem; border-radius:6px; font-size:0.85rem;"><strong>' + a.time + '</strong> — <code>' + a.user + '</code>: ' + a.action + '</div>').join('') || '<span class="muted">No actions logged yet.</span>';
  }
}

// --- Dark/Light Mode Persistence ---
(function restoreTheme() {
  let savedColor = null, savedMode = null; try { savedColor = localStorage.getItem("frc806_accent"); savedMode = localStorage.getItem("frc806_mode"); } catch (_) {}
  if (savedColor) { updateTheme(savedColor); const c = document.getElementById('themeColor'); if (c) c.value = savedColor; }
  if (savedMode) { toggleThemeMode(savedMode); const m = document.getElementById('themeMode'); if (m) m.value = savedMode; }
})();

let formDirty = false;
function saveScoutingForm() {
  const msg = document.getElementById('builder-save-msg');
  if (!formDirty) {
    msg.style.color = 'var(--muted)';
    msg.textContent = 'No changes to save.';
    return;
  }
  formDirty = false;
  msg.style.color = 'var(--green)';
  msg.textContent = '✓ Scouting form changes saved!';
  if (typeof logAudit === 'function') logAudit('Saved Scouting Form Builder changes');
}
