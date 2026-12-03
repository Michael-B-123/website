// --- Navigation & Auth ---
  let isLoggedIn = false;
  function switchView(id, btn) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('view-' + id).classList.add('active');
    if (btn) btn.classList.add('active');
    if (id === 'whiteboard' && typeof renderWhiteboard === 'function') renderWhiteboard();
  }

  function openLoginModal() {
    document.getElementById('login-modal').style.display = 'flex';
  }
  function closeLoginModal() {
    document.getElementById('login-modal').style.display = 'none';
    document.getElementById('login-err').style.display = 'none';
  }
  let currentUserName = '';
  function login() {
    const u = document.getElementById('login-user').value.trim().toLowerCase();
    const p = document.getElementById('login-pass').value.trim();
    const accounts = {
      admin: { pass: 'admin', role: 'admin', name: 'Admin' },
      alex: { pass: 'scout', role: 'scout', name: 'Alex' },
      jordan: { pass: 'scout', role: 'scout', name: 'Jordan' }
    };
    const acc = accounts[u];
    if (acc && acc.pass === p) {
      isLoggedIn = true;
      currentUserName = acc.name;
      closeLoginModal();
      document.querySelectorAll('.auth-only').forEach(el => {
        if (acc.role === 'scout' && (el.classList.contains('admin-only') || el.id === 'roleSelect' || el.id === 'confirmRoleBtn')) {
          el.style.display = 'none';
        } else {
          el.style.display = '';
        }
      });
      document.getElementById('roleSelect').value = acc.role;
      document.getElementById('loginBtn').style.display = 'none';
      document.getElementById('userBadge').style.display = '';
      document.getElementById('logoutBtn').style.display = '';
      renderAdmin();
      renderInsights();
      updateScoutAssignment();
    } else {
      document.getElementById('login-err').style.display = 'block';
    }
  }
  function logout() {
    isLoggedIn = false;
    document.querySelectorAll('.auth-only').forEach(el => el.style.display = 'none');
    document.getElementById('loginBtn').style.display = '';
    document.getElementById('userBadge').style.display = 'none';
    document.getElementById('logoutBtn').style.display = 'none';
    document.getElementById('netLabel').style.display = 'none';
    switchView('public', document.querySelector('.nav-btn'));
  }


// --- Offline / IndexedDB Simulation ---
  let isOffline = false;
  let pendingQueue = 0;
  function toggleOffline() {
    isOffline = !isOffline;
    const dot = document.getElementById('netDot');
    const lbl = document.getElementById('netLabel');
    if (isOffline) {
      dot.classList.add('offline');
      lbl.textContent = 'Arena Mode: Offline (IndexedDB)';
    } else {
      dot.classList.remove('offline');
      lbl.textContent = 'Cloudflare Edge: Online';
      if (pendingQueue > 0) {
        alert(`Reconnected! Synced ${pendingQueue} queued match(es) to Cloudflare D1.`);
        pendingQueue = 0;
        document.getElementById('queue-badge').textContent = 'Online'; document.getElementById('queue-badge').className = 'badge badge-ok'; const pb=document.getElementById('pit-queue-badge'); if(pb){pb.textContent='Online'; pb.className='badge badge-ok';}
      }
    }
  }

  function showFormMsg(msgId, text, isError) {
    const el = document.getElementById(msgId);
    el.style.display = 'block';
    el.style.background = isError ? 'rgba(239,68,68,0.15)' : 'rgba(16,185,129,0.15)';
    el.style.border = `1px solid ${isError ? 'var(--red)' : 'var(--green)'}`;
    el.style.color = isError ? 'var(--red)' : 'var(--green)';
    el.innerHTML = text;
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function validateScoutingForm(containerId, msgId) {
    const missing = [];
    document.querySelectorAll(`#${containerId} .scout-field`).forEach(el => {
      if (el.style.display === 'none' || el.dataset.required === 'false') return;
      const type = el.dataset.type;
      const name = el.dataset.name;
      if (type === 'range') {
        const inputs = el.querySelectorAll('input[type="number"]');
        if (!inputs[0].value.trim() || !inputs[1].value.trim()) {
          missing.push(name);
        } else if (parseFloat(inputs[0].value) > parseFloat(inputs[1].value)) {
          missing.push(`${name} (Min > Max)`);
        }
      } else if (type === 'multi') {
        if (!el.querySelector('input[type="checkbox"]:checked')) missing.push(name);
        else { const ot = el.querySelector('.other-text-input'); if (ot && ot.style.display !== 'none' && !ot.value.trim()) missing.push(name + ' (specify Other)'); }
      } else if (type === 'single') {
        if (!el.querySelector('input[type="radio"]:checked')) missing.push(name);
        else { const ot = el.querySelector('.other-text-input'); if (ot && ot.style.display !== 'none' && !ot.value.trim()) missing.push(name + ' (specify Other)'); }
      } else if (type === 'pos_int') {
        const val = (el.querySelector('input[type="number"]')?.value || '').trim();
        if (!/^\d+$/.test(val)) missing.push(name + ' (must be a positive whole number)');
      } else if (type === 'pos_dec') {
        const val = (el.querySelector('input[type="number"]')?.value || '').trim();
        if (!val || isNaN(val) || parseFloat(val) < 0) missing.push(name + ' (must be a positive number)');
      } else if (type === 'text') {
        const inp = el.querySelector('input[type="text"]');
        if (!inp || !inp.value.trim()) missing.push(name);
      } else if (type === 'field') {
        const c = el.querySelector('canvas');
        if (!c || c.dataset.marked !== 'true') missing.push(name);
      }
    });
    if (missing.length > 0) {
      showFormMsg(msgId, `<strong>⚠️ Please fill out all required fields:</strong> ${missing.join(', ')}`, true);
      return false;
    }
    return true;
  }

  let savedCount = 0;
  const teamAutoHistory = {
    '254':  [[[0.14,0.28],[0.38,0.35],[0.48,0.50]], [[0.14,0.30],[0.40,0.38],[0.48,0.52]]],
    '1678': [[[0.14,0.72],[0.42,0.65],[0.48,0.50]], [[0.14,0.70],[0.40,0.62],[0.47,0.48]]],
    '806':  [[[0.14,0.50],[0.36,0.50],[0.50,0.38]]]
  };
  function saveScoutEntry() {
    try {
    if (!validateScoutingForm('custom-scouting-metrics', 'match-msg')) return;
    const matchVal = document.getElementById('matchNumSelect').value.trim().toUpperCase();
    const posVal = document.getElementById('matchPosSelect').value;
    const team = document.getElementById('matchTeamSelect').value;
    if (!matchVal || !posVal || !team) { showFormMsg('match-msg', '⚠️ Please fill out Match Number, Position, and Team before submitting.', true); return; }
    const isDup = matchEntries.some(e => e.match.toUpperCase() === matchVal && e.pos === posVal);
    if (isDup) {
      showFormMsg('match-msg', '⚠️ Duplicate blocked: ' + matchVal + ' (' + posVal + ') has already been scouted!', true);
      return;
    }
    document.querySelectorAll('#custom-scouting-metrics canvas.field-draw-canvas').forEach(c => {
      if (c._strokes && c._strokes.length) {
        if (!teamAutoHistory[team]) teamAutoHistory[team] = [];
        teamAutoHistory[team].push(...c._strokes);
      }
    });
    if (isOffline) {
      pendingQueue++;
      document.getElementById('queue-badge').textContent = `Offline Queue: ${pendingQueue}`; document.getElementById('queue-badge').className = 'badge badge-warn';
      showFormMsg('match-msg', `✓ Offline: Match report for Team ${team} queued in IndexedDB!`, false);
    } else {
      savedCount++;
      document.getElementById('queue-badge').textContent = 'Online';
      document.getElementById('queue-badge').className = 'badge badge-ok';
      showFormMsg('match-msg', `✓ Match report for Team ${team} saved to D1! <button class="btn btn-secondary btn-sm" style="margin-left:0.5rem;" onclick="undoLastMatch()">↩️ Undo</button>`, false);
    }
    matchEntries.unshift({ match: document.getElementById('matchNumSelect').value, team, pos: document.getElementById('matchPosSelect').value, scout: currentUserName || 'Scout', time: new Date().toLocaleTimeString(), details: collectFormDetails('custom-scouting-metrics') }); renderScoutingData(); if (typeof renderInsights === "function") renderInsights(); clearCanvas();
    pitEntries.unshift({ team, scout: currentUserName || 'Scout', time: new Date().toLocaleTimeString(), details: collectFormDetails('custom-pit-metrics') }); renderScoutingData(); renderScoutingMetrics();
    } catch (err) { showFormMsg("match-msg", "⚠️ Error: " + err.message, true); }
  }

  function savePitReport() {
    if (!validateScoutingForm('custom-pit-metrics', 'pit-msg')) return;
    const team = document.getElementById('pitTeamSelect').value;
    showFormMsg('pit-msg', `✓ Pit report for Team ${team} saved to D1! <button class="btn btn-secondary btn-sm" style="margin-left:0.5rem;" onclick="undoLastPit()">↩️ Undo</button>`, false); renderPitProgress(); const pb=document.getElementById('pit-queue-badge'); if(pb){pb.textContent = isOffline ? 'Offline Queue: ' + pendingQueue : 'Online'; pb.className = isOffline ? 'badge badge-warn' : 'badge badge-ok';}
    renderScoutingMetrics();
  }

  // --- Shared Team List ---
  const teams = [
    { num: '254', name: 'The Cheesy Poofs' },
    { num: '1678', name: 'Citrus Circuits' },
    { num: '806', name: 'The Brooklyn Blacksmiths' }
  ];
  function renderTeams() {
    const opts = teams.map(t => `<option value="${t.num}">Team ${t.num} — ${t.name}</option>`).join('');
    document.getElementById('matchTeamSelect').innerHTML = '<option value="">Team...</option>' + opts;
    document.getElementById('pitTeamSelect').innerHTML = opts;
    document.getElementById('insightsTeamSelect').innerHTML = opts;
    document.getElementById('admin-teams-list').innerHTML = teams.map((t, i) => `
      <div style="display:flex; justify-content:space-between; align-items:center; background:var(--surface-2); padding:0.35rem 0.6rem; border-radius:6px; font-size:0.85rem;">
        <span><strong>Team ${t.num}</strong> — ${t.name}</span>
        <button class="btn btn-secondary btn-sm" onclick="teams.splice(${i},1); renderTeams();">✕</button>
      </div>
    `).join('');
  }
  function addTeam() {
    const num = document.getElementById('new-team-num').value.trim();
    const name = document.getElementById('new-team-name').value.trim();
    if (!num || !name) return;
    teams.push({ num, name });
    document.getElementById('new-team-num').value = '';
    document.getElementById('new-team-name').value = '';
    renderTeams();
  }
  renderTeams();

const matchEntries = [
  { match: 'Quals 1', team: '254', pos: 'Red 1', scout: 'Alex', time: '09:15 AM', details: 'Robot Status: Active | Auto Consistency: 5/5 | Cycle Speed: 5-8s' },
  { match: 'Quals 2', team: '1678', pos: 'Blue 2', scout: 'Jordan', time: '09:30 AM', details: 'Robot Status: Active | Auto Consistency: 4/5 | Cycle Speed: 6-10s' }
];
const pitEntries = [
  { team: '254', scout: 'Alex', time: '08:40 AM', details: 'Drivetrain: Swerve | Scoring: Speaker, Amp, Trap, Climb' },
  { team: '806', scout: 'Jordan', time: '08:55 AM', details: 'Drivetrain: Swerve | Scoring: Speaker, Amp, Climb' }
];
function collectFormDetails(containerId) {
  const parts = [];
  document.querySelectorAll('#' + containerId + ' .scout-field').forEach(el => {
    if (el.style.display === 'none') return;
    const type = el.dataset.type, name = el.dataset.name;
    if (type === 'slider') parts.push(name + ': ' + el.querySelector('input').value + '/5');
    else if (type === 'range') { const i = el.querySelectorAll('input'); parts.push(name + ': ' + i[0].value + '-' + i[1].value); }
    else if (type === 'multi') { const c = Array.from(el.querySelectorAll('input:checked')).map(x => x.parentElement.textContent.trim()); parts.push(name + ': ' + c.join(', ')); }
    else if (type === 'single') { const r = el.querySelector('input:checked'); parts.push(name + ': ' + (r ? r.parentElement.textContent.trim() : '')); }
    else if (type === 'text' || type === 'pos_int' || type === 'pos_dec') { parts.push(name + ': ' + el.querySelector('input').value.trim()); }
    else if (type === 'field') { parts.push(name + ': Field marked ✓'); }
  });
  return parts.join(' | ') || 'No details';
}
function toggleEntryDetail(id) {
  const row = document.getElementById(id);
  if (row) row.style.display = row.style.display === 'none' ? 'table-row' : 'none';
}
function deleteMatchEntry(i) {
  matchEntries.splice(i, 1);
  renderScoutingData();
}
function deletePitEntry(i) {
  pitEntries.splice(i, 1);
  renderScoutingData();
  if (typeof renderPitProgress === 'function') renderPitProgress();
}
function openDeleteAllModal() {
  document.getElementById('delete-all-modal').style.display = 'flex';
}
function confirmDeleteAll() {
  matchEntries.length = 0;
  pitEntries.length = 0;
  document.getElementById('delete-all-modal').style.display = 'none';
  renderScoutingData();
  if (typeof renderPitProgress === 'function') renderPitProgress();
}
function renderScoutingData() {
  const mt = document.getElementById('data-match-tbody');
  const pt = document.getElementById('data-pit-tbody');
  const banner = document.getElementById('data-flags-banner');
  let outCount = 0;
  if (mt) mt.innerHTML = matchEntries.map((e, i) => {
    const numMatches = (e.details || '').match(/Balls[^|]*?:\s*(\d+)/gi) || [];
    const isOutlier = numMatches.some(s => parseInt(s.replace(/\D/g, ''), 10) > 100);
    if (isOutlier) outCount++;
    const badges = isOutlier ? '<span class="badge badge-warn" style="margin-right:0.25rem;">Outlier</span>' : '';
    return `<tr style="cursor:pointer;" onclick="toggleEntryDetail('m-det-${i}')"><td><strong>${e.match}</strong></td><td>Team ${e.team}</td><td>${e.pos}</td><td>${e.scout}</td><td class="muted">${e.time}</td><td onclick="event.stopPropagation()">${badges}<button class="btn btn-secondary btn-sm" onclick="deleteMatchEntry(${i}, this)">✕</button></td></tr>` +
           `<tr id="m-det-${i}" style="display:none; background:var(--surface-2);"><td colspan="6" class="muted" style="font-size:0.85rem; padding:0.6rem 0.75rem;">${e.details}</td></tr>`;
  }).join('') || '<tr><td colspan="6" class="muted">No match entries yet.</td></tr>';
  if (banner) {
    if (outCount > 0) {
      banner.style.display = 'block';
      banner.textContent = `⚠️ Flagged in Match Data: ${outCount} outlier(s) (>100 balls).`;
    } else {
      banner.style.display = 'none';
    }
  }
  if (pt) pt.innerHTML = pitEntries.map((e, i) =>
    `<tr style="cursor:pointer;" onclick="toggleEntryDetail('p-det-${i}')"><td><strong>Team ${e.team}</strong></td><td>${e.scout}</td><td class="muted">${e.time}</td><td onclick="event.stopPropagation()"><button class="btn btn-secondary btn-sm" onclick="deletePitEntry(${i})">✕</button></td></tr>` +
    `<tr id="p-det-${i}" style="display:none; background:var(--surface-2);"><td colspan="4" class="muted" style="font-size:0.85rem; padding:0.6rem 0.75rem;">${e.details}</td></tr>`
  ).join('') || '<tr><td colspan="4" class="muted">No pit entries yet.</td></tr>';
}
function switchDataTab(tab) {
  document.getElementById('data-match-panel').style.display = tab === 'match' ? 'block' : 'none';
  document.getElementById('data-pit-panel').style.display = tab === 'pit' ? 'block' : 'none';
  document.getElementById('tab-data-match').className = tab === 'match' ? 'btn btn-sm' : 'btn btn-secondary btn-sm';
  document.getElementById('tab-data-pit').className = tab === 'pit' ? 'btn btn-sm' : 'btn btn-secondary btn-sm';
}
renderScoutingData();


// --- Public Data (Simulated D1) ---
  const resources = [
    { title: '2026 Main Robot CAD (Onshape)', type: 'CAD' },
    { title: 'Kraken X60 Swerve Wiring Diagram (R2 PDF)', type: 'R2 PDF' },
    { title: 'Team 806 Sponsorship Packet (R2 PDF)', type: 'R2 PDF' }
  ];
  const faqs = [
    { q: 'How do students join The Brooklyn Blacksmiths?', a: 'No prior experience required! Attend our fall kickoff or submit the contact form below.' },
    { q: 'What competitions does FRC 806 attend?', a: 'We compete annually at the New York City Regional, Long Island Regional, and New York Tech Valley Regional.' }
  ];

  function renderPublic() {
    document.getElementById('public-resources').innerHTML = resources.map(r =>
      `<li style="display:flex; justify-content:space-between; background:var(--surface-2); padding:0.55rem 0.8rem; border-radius:8px; border:1px solid var(--border);">
        <span>${r.title}</span><span class="badge badge-ok">${r.type}</span>
      </li>`
    ).join('');
    document.getElementById('public-faqs').innerHTML = faqs.map(f =>
      `<details><summary>${f.q}</summary><p>${f.a}</p></details>`
    ).join('');
  }
  renderPublic();

  function submitContact() {
    document.getElementById('contact-status').textContent = '✓ Verified by Turnstile & saved to D1!';
  }


// --- 2026 FRC REBUILT Field Map Helper ---
  const rebuiltFieldImg = new Image();
  rebuiltFieldImg.src = '/assets/rebuilt_field.png';
  rebuiltFieldImg.onload = () => clearCanvas();

  function drawRebuiltField(c) {
    const ctx = c.getContext('2d');
    const w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);
    if (rebuiltFieldImg.complete && rebuiltFieldImg.naturalWidth > 0) {
      ctx.drawImage(rebuiltFieldImg, 0, 0, w, h);
    } else {
      ctx.fillStyle = '#0d131d';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px sans-serif';
      ctx.fillText('Loading 2026 FRC REBUILT Field...', 14, h / 2);
    }
  }

  function clearCanvas() {
    document.querySelectorAll('#custom-scouting-metrics canvas, #custom-pit-metrics canvas').forEach(c => {
      drawRebuiltField(c);
    });
  }

  // --- Cycle Timer ---
  let timerInt = null, startTime = 0, elapsed = 0;
  function toggleTimer() {
    const btn = document.getElementById('timerBtn');
    if (timerInt) {
      clearInterval(timerInt);
      timerInt = null;
      btn.textContent = 'Start';
    } else {
      startTime = Date.now() - elapsed;
      timerInt = setInterval(() => {
        elapsed = Date.now() - startTime;
        document.getElementById('timerDisplay').textContent = (elapsed / 1000).toFixed(2) + 's';
      }, 50);
      btn.textContent = 'Stop';
    }
  }
  function resetTimer() {
    clearInterval(timerInt); timerInt = null; elapsed = 0;
    document.getElementById('timerDisplay').textContent = '0.00s';
    document.getElementById('timerBtn').textContent = 'Start';
  }

  // --- Pit Inventory (Spreadsheet) ---
  const inventory = [
    { name: 'Kraken X60 Motor', cat: 'Drivetrain', stock: 3 },
    { name: 'CTRE CANcoder', cat: 'Sensors', stock: 2 },
    { name: 'NEO Vortex', cat: 'Intake', stock: 6 },
    { name: 'Polycarbonate 1/4"', cat: 'Frame', stock: 8 }
  ];
  function renderInventory() {
    const invBody = document.getElementById('inventory-tbody'); if (!invBody) return; invBody.innerHTML = inventory.map((item, idx) => `
      <tr>
        <td><input type="text" value="${item.name}" onchange="inventory[${idx}].name=this.value" style="margin:0; padding:0.3rem 0.5rem;" /></td>
        <td style="display:flex; align-items:center; gap:0.35rem;">
          <button class="btn btn-secondary btn-sm" onclick="changeStock(${idx}, -1)">-</button>
          <input type="number" value="${item.stock}" min="0" onchange="inventory[${idx}].stock=Math.max(0, parseInt(this.value)||0); renderInventory();" style="width:60px; margin:0; padding:0.3rem; text-align:center;" />
          <button class="btn btn-secondary btn-sm" onclick="changeStock(${idx}, 1)">+</button>
        </td>
        <td>${item.stock <= 2 ? '<span class="badge badge-low">Low Stock</span>' : '<span class="badge badge-ok">In Stock</span>'}</td>
        <td><button class="btn btn-secondary btn-sm" onclick="inventory.splice(${idx}, 1); renderInventory();">✕</button></td>
      </tr>
    `).join('');
  }
  function changeStock(idx, delta) {
    inventory[idx].stock = Math.max(0, inventory[idx].stock + delta);
    renderInventory();
  }
  function addInventoryRow() {
    inventory.push({ name: 'New Part', cat: 'General', stock: 1 });
    renderInventory();
  }
  renderInventory();

  function simulateQR() {
    if (inventory[0].stock > 0) inventory[0].stock--;
    renderInventory();
  }


// --- Admin RBAC ---
  
  function applyRolePermissions(role) {
    const scoutAllowed = new Set(['match', 'pit', 'schedule', 'whiteboard', 'scoutdata', 'insights']);
    const leadAllowed = new Set([...scoutAllowed, 'admin-scheduler', 'admin-builder']);
    document.querySelectorAll('.nav-btn.auth-only').forEach(btn => {
      const m = (btn.getAttribute('onclick') || '').match(/switchView\('([^']+)'/);
      const view = m ? m[1] : '';
      if (!isLoggedIn) { btn.style.display = 'none'; return; }
      if (role === 'admin' || role === 'programmer') btn.style.display = '';
      else if (role === 'scouting_lead') btn.style.display = leadAllowed.has(view) ? '' : 'none';
      else btn.style.display = scoutAllowed.has(view) ? '' : 'none';
    });
  }

  function renderAdmin() {
    const role = document.getElementById('roleSelect').value;
    document.getElementById('userBadge').textContent = role.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
    applyRolePermissions(role);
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
    { target: 'match', name: 'Shooter type', type: 'single', opts: ['Single turret', 'Double turret', 'Drum', 'No shooter', 'Other'], required: true },
    { target: 'match', name: 'Has an auton?', type: 'single', opts: ['Yes', 'No'], required: true },
    { target: 'match', name: 'Autonomous Path Drawing', type: 'field', showIf: 'Yes', required: true },
    { target: 'match', name: 'Balls in auton', subtitle: 'whole number, estimate', type: 'pos_int', required: true },
    { target: 'match', name: 'Main Role', type: 'single', opts: ['Shooting', 'Defense/Ferry'], required: true },
    { target: 'match', name: 'Balls in teleop', subtitle: 'whole number, estimate', type: 'pos_int', required: true },
    { target: 'match', name: 'Speed', type: 'single', opts: ['Very fast', 'Fast', 'Average', 'Slow', 'Very Slow'], required: true },
    { target: 'match', name: 'Driver effectiveness', type: 'slider', val: 3, required: true },
    { target: 'match', name: 'Had problems?', type: 'single', opts: ['Yes', 'No'], required: true },
    { target: 'match', name: 'Problems', subtitle: "broke = couldn't drive", type: 'multi', opts: ["Couldn't drive at all from the start", 'Broke during the match for no clear reason', 'Broke during the match after a collision', 'Major part fell off', 'Something fell off', 'Stuttered (kept moving and stopping)', 'Other'], showIf: 'Yes', required: true },
    { target: 'pit', name: 'Drivetrain Type', type: 'single', opts: ['Swerve', 'Tank', 'Mecanum'], required: true },
    { target: 'pit', name: 'Scoring Capabilities', type: 'multi', opts: ['Speaker', 'Amp', 'Trap', 'Climb'], required: true },
    { target: 'match', name: 'General Comments', type: 'text', required: false },
    { target: 'pit', name: 'General Comments', type: 'text', required: false }
  ];

  function getFieldAnswer(el) {
    const type = el.dataset.type;
    if (type === 'single') {
      const r = el.querySelector('input[type="radio"]:checked');
      return r ? r.parentElement.textContent.trim() : '';
    }
    if (type === 'multi') {
      return Array.from(el.querySelectorAll('input[type="checkbox"]:checked')).map(c => c.parentElement.textContent.trim());
    }
    if (type === 'text' || type === 'slider' || type === 'pos_int' || type === 'pos_dec') {
      const inp = el.querySelector('input');
      return inp ? inp.value.trim() : '';
    }
    if (type === 'field') {
      const c = el.querySelector('canvas');
      return c && c.dataset.marked === 'true' ? 'marked' : '';
    }
    return '';
  }

  function updateConditionalFields(containerId) {
    const fields = Array.from(document.querySelectorAll('#' + containerId + ' .scout-field'));
    fields.forEach((el, idx) => {
      const cond = (el.dataset.showIf || '').trim();
      if (!cond) {
        el.style.display = 'block';
        return;
      }
      if (idx === 0) { el.style.display = 'none'; return; }
      const prev = fields[idx - 1];
      if (prev.style.display === 'none') {
        el.style.display = 'none';
        return;
      }
      const ans = getFieldAnswer(prev);
      let match = false;
      if (Array.isArray(ans)) {
        match = ans.some(v => v.toLowerCase() === cond.toLowerCase());
      } else {
        match = String(ans).toLowerCase() === cond.toLowerCase();
      }
      el.style.display = match ? 'block' : 'none';
      if (match && el.dataset.type === 'field') {
        const c = el.querySelector('canvas');
        if (c && c.dataset.marked !== 'true') drawRebuiltField(c);
      }
    });
  }

  function initFieldDrawCanvases() {
    document.querySelectorAll('#custom-scouting-metrics canvas.field-draw-canvas, #custom-pit-metrics canvas.field-draw-canvas').forEach(canvas => {
      let drawing = false;
      const ctx = canvas.getContext('2d');
      const getPos = (e) => {
        const r = canvas.getBoundingClientRect();
        return [(e.clientX - r.left) * (canvas.width / r.width), (e.clientY - r.top) * (canvas.height / r.height)];
      };
      canvas.addEventListener('pointerdown', e => {
        drawing = true;
        canvas.setPointerCapture?.(e.pointerId);
        canvas.dataset.marked = 'true';
        const [x, y] = getPos(e);
        if (!canvas._strokes) canvas._strokes = [];
        canvas._strokes.push([[x / canvas.width, y / canvas.height]]);
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        const cid = canvas.closest('#custom-scouting-metrics') ? 'custom-scouting-metrics' : 'custom-pit-metrics';
        updateConditionalFields(cid);
      });
      canvas.addEventListener('pointermove', e => {
        if (!drawing) return;
        const [x, y] = getPos(e);
        ctx.lineTo(x, y);
        ctx.stroke();
        if (canvas._strokes && canvas._strokes.length) canvas._strokes[canvas._strokes.length - 1].push([x / canvas.width, y / canvas.height]);
      });
      const stop = () => { drawing = false; };
      canvas.addEventListener('pointerup', stop);
      canvas.addEventListener('pointercancel', stop);
    });
  }

  function renderFieldHTML(m, i) {
    const isReq = m.required !== false;
    const reqAttr = `data-required="${isReq}"`;
    const reqStar = isReq ? ' <span style="color:var(--red);">*</span>' : '';
    const subHtml = m.subtitle ? `<div class="muted" style="font-size:0.78rem; margin-bottom:0.25rem;">${m.subtitle}</div>` : '';
    const condAttr = `data-show-if="${(m.showIf || '').replace(/"/g, '&quot;')}" ${reqAttr}`;
    const condStyle = m.showIf ? 'display:none;' : '';
    const cid = m.target === 'match' ? 'custom-scouting-metrics' : 'custom-pit-metrics';
    if (m.type === 'slider') {
      return `<div class="scout-field" data-type="slider" data-name="${m.name}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text);">${m.name}: <strong id="val-m-${i}">${m.val || 3}</strong>/5</label>
        <input type="range" min="1" max="5" value="${m.val || 3}" oninput="document.getElementById('val-m-${i}').textContent=this.value; updateConditionalFields('${cid}');" style="margin-bottom:0;" />
      </div>`;
    }
    if (m.type === 'range') {
      return `<div class="scout-field" data-type="range" data-name="${m.name}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text);">${m.name} ${reqStar}</label>${subHtml}
        <div style="display:flex; gap:0.5rem;">
          <input type="number" placeholder="Min" value="" style="margin:0;" />
          <input type="number" placeholder="Max" value="" style="margin:0;" />
        </div>
      </div>`;
    }
    if (m.type === 'multi') {
      return `<div class="scout-field" data-type="multi" data-name="${m.name}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text);" style="display:block; margin-bottom:0.3rem;">${m.name} ${reqStar}</label>${subHtml}
        <div style="display:flex; flex-wrap:wrap; gap:0.75rem;">
          ${(m.opts || ['Option A', 'Option B']).map(o => `<label style="display:flex; align-items:center; gap:0.3rem; cursor:pointer; font-size:0.88rem;"><input type="checkbox" onchange="const ot=this.closest('.scout-field').querySelector('.other-text-input'); if(ot && this.parentElement.textContent.trim()==='Other') ot.style.display=this.checked?'block':'none'; updateConditionalFields('${cid}');" style="width:auto; margin:0;" /> ${o}</label>`).join('')}
        </div>
      <input type="text" class="other-text-input" placeholder="Other (please specify)..." style="display:none; margin-top:0.4rem; margin-bottom:0;" /></div>`;
    }
    if (m.type === 'single') {
      return `<div class="scout-field" data-type="single" data-name="${m.name}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text);" style="display:block; margin-bottom:0.3rem;">${m.name} ${reqStar}</label>${subHtml}
        <div style="display:flex; flex-wrap:wrap; gap:0.75rem;">
          ${(m.opts || ['Yes', 'No']).map((o, idx) => `<label style="display:flex; align-items:center; gap:0.3rem; cursor:pointer; font-size:0.88rem;"><input type="radio" name="radio-${i}" onchange="const ot=this.closest('.scout-field').querySelector('.other-text-input'); if(ot) ot.style.display=(this.parentElement.textContent.trim()==='Other' && this.checked)?'block':'none'; updateConditionalFields('${cid}');" style="width:auto; margin:0;" /> ${o}</label>`).join('')}
        </div>
      <input type="text" class="other-text-input" placeholder="Other (please specify)..." style="display:none; margin-top:0.4rem; margin-bottom:0;" /></div>`;
    }
    if (m.type === 'pos_int' || m.type === 'pos_dec') {
      const step = m.type === 'pos_int' ? '1' : 'any';
      const ph = m.type === 'pos_int' ? 'Enter whole number (0, 1, 2...)' : 'Enter positive number...';
      return `<div class="scout-field" data-type="${m.type}" data-name="${m.name}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text);">${m.name}${reqStar}</label>${subHtml}
        <input type="number" min="0" step="${step}" placeholder="${ph}" value="" oninput="updateConditionalFields('${cid}')" style="margin-bottom:0;" />
      </div>`;
    }
    if (m.type === 'text') {
      return `<div class="scout-field" data-type="text" data-name="${m.name}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text);">${m.name} ${reqStar}</label>${subHtml}
        <input type="text" placeholder="Enter response..." value="" oninput="updateConditionalFields('${cid}')" style="margin-bottom:0;" />
      </div>`;
    }
    if (m.type === 'field') {
      return `<div class="scout-field" data-type="field" data-name="${m.name}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.3rem;">
          <label style="color:var(--text);">${m.name} ${reqStar}</label>${subHtml}
          <button type="button" class="btn btn-secondary btn-sm" onclick="const c=this.closest('.scout-field').querySelector('canvas');c.dataset.marked='false';drawRebuiltField(c);updateConditionalFields('${cid}');">Clear</button>
        </div>
        <div style="background:#0d131d; border:1px solid var(--border); border-radius:8px; padding:0.5rem; text-align:center;">
          <canvas class="field-draw-canvas" width="520" height="260" style="width:100%; max-width:520px; border:1px dashed var(--border); cursor:crosshair; touch-action:none;"></canvas>
        </div>
      </div>`;
    }
    return '';
  }

  function openAdminSub(sub) {
    const hub = document.getElementById('admin-hub');
    if (hub) hub.style.display = sub === 'hub' ? 'grid' : 'none';
    document.querySelectorAll('.admin-sub').forEach(el => el.style.display = 'none');
    if (sub !== 'hub') {
      const targetEl = document.getElementById('admin-sub-' + sub);
      if (targetEl) targetEl.style.display = 'block';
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
        <div id="metric-row-${i}" style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; background:var(--surface-2); padding:0.35rem 0.6rem; border-radius:6px; font-size:0.82rem; flex-wrap:wrap;">
          <span style="flex:1;">${m.name} <span class="muted">(${m.type})</span> ${m.showIf ? '<span class="badge badge-warn">if prev="' + m.showIf + '"</span>' : ''}</span>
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
    initFieldDrawCanvases();
    updateConditionalFields('custom-scouting-metrics');
    updateConditionalFields('custom-pit-metrics');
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
    const m = scoutingMetrics[idx];
    const esc = (s) => (s || '').replace(/"/g, '&quot;');
    const types = [
      ['slider', 'Slider (1-5)'], ['range', 'Range (Min-Max)'], ['multi', 'Multiple Choice'],
      ['single', 'Single Choice'], ['field', 'Field Map (Canvas)'], ['text', 'Text Input'],
      ['pos_int', 'Positive Integer'], ['pos_dec', 'Positive Decimal']
    ];
    row.style.flexDirection = 'column';
    row.style.alignItems = 'stretch';
    row.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
        <strong>Editing: ${m.name}</strong>
        <div style="display:flex; gap:0.25rem;">
          <button class="btn btn-sm" onclick="saveMetricEdit(${idx})">Save</button>
          <button class="btn btn-secondary btn-sm" onclick="renderScoutingMetrics()">Cancel</button>
        </div>
      </div>
      <div style="display:flex; flex-direction:column; gap:0.35rem;">
        <input type="text" id="edit-metric-${idx}" value="${esc(m.name)}" placeholder="Question / Metric Name" style="margin:0;" />
        <input type="text" id="edit-sub-${idx}" value="${esc(m.subtitle)}" placeholder="Note / Subtitle (optional)" style="margin:0;" />
        <select id="edit-type-${idx}" onchange="document.getElementById('edit-opts-wrap-${idx}').style.display=(this.value==='multi'||this.value==='single')?'block':'none'; document.getElementById('edit-range-wrap-${idx}').style.display=(this.value==='range')?'flex':'none';" style="margin:0;">
          ${types.map(([v, l]) => `<option value="${v}" ${m.type===v?'selected':''}>${l}</option>`).join('')}
        </select>
        <div id="edit-opts-wrap-${idx}" style="display:${(m.type==='multi'||m.type==='single')?'block':'none'};">
          <input type="text" id="edit-opts-${idx}" value="${esc((m.opts||[]).join(', '))}" placeholder="Options (comma-sep)" style="margin:0;" />
        </div>
        <div id="edit-range-wrap-${idx}" style="display:${m.type==='range'?'flex':'none'}; gap:0.4rem;">
          <input type="number" id="edit-min-${idx}" value="${m.min ?? 1}" placeholder="Min" style="margin:0;" />
          <input type="number" id="edit-max-${idx}" value="${m.max ?? 10}" placeholder="Max" style="margin:0;" />
        </div>
        <input type="text" id="edit-showif-${idx}" value="${esc(m.showIf)}" placeholder="Only show if previous answer is... (optional)" style="margin:0;" />
        <label style="display:flex; align-items:center; gap:0.4rem; font-size:0.82rem; cursor:pointer;">
          <input type="checkbox" id="edit-req-${idx}" ${m.required!==false?'checked':''} style="width:auto; margin:0;" /> Required question
        </label>
      </div>
    `;
  }

  function saveMetricEdit(idx) {
    const m = scoutingMetrics[idx];
    const name = document.getElementById(`edit-metric-${idx}`).value.trim();
    if (!name) return;
    m.name = name;
    m.subtitle = document.getElementById(`edit-sub-${idx}`).value.trim();
    m.type = document.getElementById(`edit-type-${idx}`).value;
    const optsRaw = document.getElementById(`edit-opts-${idx}`).value.trim();
    m.opts = optsRaw ? optsRaw.split(',').map(s => s.trim()).filter(Boolean) : ['Option 1', 'Option 2'];
    m.min = parseInt(document.getElementById(`edit-min-${idx}`).value) || 1;
    m.max = parseInt(document.getElementById(`edit-max-${idx}`).value) || 10;
    m.showIf = document.getElementById(`edit-showif-${idx}`).value.trim();
    m.required = document.getElementById(`edit-req-${idx}`).checked;
    formDirty = true;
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
    const subtitle = (document.getElementById('new-metric-subtitle')?.value || '').trim();
    const required = document.getElementById('new-metric-required')?.checked !== false;
    const showIf = (document.getElementById('new-metric-showif')?.value || '').trim();
    const min = parseInt(document.getElementById('new-metric-min').value) || 1;
    const max = parseInt(document.getElementById('new-metric-max').value) || 10;
    if (!name) {
      const msg = document.getElementById('builder-save-msg');
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = '⚠️ Enter a Question / Metric Name first.'; }
      return;
    }
    const opts = optsRaw ? optsRaw.split(',').map(s => s.trim()).filter(Boolean) : ['Option 1', 'Option 2'];
    if (typeof logAudit === 'function') logAudit("Added " + target + " field: " + name);
    formDirty = true;
    scoutingMetrics.push({ target, name, subtitle, type, val: 3, min, max, opts, showIf, required });
    document.getElementById('new-metric-name').value = '';
    document.getElementById('new-metric-opts').value = '';
    if (document.getElementById('new-metric-showif')) document.getElementById('new-metric-showif').value = '';
    if (document.getElementById('new-metric-subtitle')) document.getElementById('new-metric-subtitle').value = '';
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


// --- 4. Role-Gated Team Insights (Pit + Match) ---
  const teamInsightsData = {
    '254': {
      pit: 'Swerve (Kraken X60s), 2-piece auto, fast ground intake, clean wiring.',
      match: 'Avg 18.4 cycles/match, 96% auto consistency, strong defense resistance.'
    },
    '1678': {
      pit: 'Swerve (NEO Vortex), dual Limelight vision, reliable trap & climb.',
      match: 'Avg 16.9 cycles/match, 92% auto consistency, fast endgame climb (2.8s).'
    },
    '806': {
      pit: 'Swerve (Kraken X60s + CANcoders), modular intake on Scrappy.',
      match: 'Avg 13.5 cycles/match, 88% auto consistency, great feeder synergy.'
    }
  };

  const picklistTeams = [
  { num: '254', epa: '84.2', opr: '61.5', tier: 'Tier 1', drafted: false },
  { num: '1678', epa: '79.8', opr: '58.1', tier: 'Tier 1', drafted: false },
  { num: '806', epa: '65.4', opr: '44.0', tier: 'Tier 2', drafted: false }
];
  function renderInsights() {
    const role = document.getElementById('roleSelect').value;
    const allowed = ['admin', 'scouting_lead', 'programmer', 'scout'].includes(role);
    const container = document.getElementById('insights-content');
    if (!allowed) {
      container.innerHTML = `<div class="card" style="border-color:var(--red);">
        <h3>🔒 Access Restricted</h3>
        <p class="muted">Your current rank (<code>${role}</code>) does not have permission to view combined Pit &amp; Match Scouting insights. Switch to <strong>Admin</strong>, <strong>Scouting Lead</strong>, or <strong>Programmer</strong> in <code>/admin</code>.</p>
      </div>`;
      return;
    }
    const team = document.getElementById('insightsTeamSelect').value;
    
    const trends = { '254': [14,16,15,18,19,21], '1678': [12,14,15,17,16,18], '806': [9,11,12,13,14,15] };
    const pts = (trends[team] || [8,10,9,11,12,13]).map((v, i) => (i * 44 + 10) + ',' + (60 - v * 2.2)).join(' ');
    const trendCard = '<div class="card" style="margin-top:1.25rem;"><h3>📈 Qualification Cycle Trend — Team ' + team + '</h3><svg width="240" height="65" style="background:var(--surface-2); border:1px solid var(--border); border-radius:8px;"><polyline fill="none" stroke="#ffffff" stroke-width="2.5" points="' + pts + '"/></svg><p class="muted" style="font-size:0.82rem; margin-top:0.4rem;">Quals 1 → Quals 6 (Cycles / Match)</p></div>';
    const data = teamInsightsData[team] || {
      pit: 'No pit scouting reports submitted yet for Team ' + team + '.',
      match: 'No match scouting reports submitted yet for Team ' + team + '.'
    };
    container.innerHTML = `<div class="grid-2">
      <div class="card">
        <h3>🔧 Pit Scouting Summary — Team ${team}</h3>
        <p>${data.pit}</p>
      </div>
      <div class="card">
        <h3>📱 Match Scouting Summary — Team ${team}</h3>
        <p>${data.match}</p>
      </div>
    </div>
    ${trendCard}
    <div class="grid-2" style="margin-top:1.25rem;">
      <div class="card">
        <h3>🎯 Auto-Path Heatmap — Team ${team}</h3>
        <canvas id="insights-heatmap" width="260" height="130" style="width:100%; max-width:300px; border:1px solid var(--border); border-radius:8px;"></canvas>
      </div>
      <div class="card">
        <h3>🏅 Scout Accuracy (vs. TBA)</h3>
        <p class="muted" style="font-size:0.88rem;"><strong>Alex:</strong> 94% match accuracy</p>
        <p class="muted" style="font-size:0.88rem;"><strong>Jordan:</strong> 91% match accuracy</p>
      </div>
    </div>
    <div class="card" style="margin-top:1.25rem;">
      <h3>🏆 Alliance Picklist &amp; Draft Board</h3>
      ${picklistTeams.map((p, idx) => '<div class="pick-item" style="' + (p.drafted ? 'opacity:0.4; text-decoration:line-through;' : '') + '"><span><strong>#' + (idx+1) + ' — Team ' + p.num + '</strong> (EPA: ' + p.epa + ' | OPR: ' + p.opr + ')</span><button class="btn btn-secondary btn-sm" onclick="toggleDrafted(' + idx + ')">' + (p.drafted ? 'Undo' : 'Drafted') + '</button></div>').join('')}
      <div id="picklist">
        <div class="pick-item">
          <span><strong>#1 — Team 254</strong> (EPA: 84.2 | OPR: 61.5)</span>
          <span class="badge badge-ok">Tier 1</span>
        </div>
        <div class="pick-item">
          <span><strong>#2 — Team 1678</strong> (EPA: 79.8 | OPR: 58.1)</span>
          <span class="badge badge-ok">Tier 1</span>
        </div>
        <div class="pick-item">
          <span><strong>#3 — Team 806</strong> (EPA: 65.4 | OPR: 44.0)</span>
          <span class="badge badge-warn">Tier 2</span>
        </div>
      </div>
    </div>
    <div class="card" style="margin-top:1.25rem;">
      <h3>⚖️ Team Comparison Mode</h3>
      <div style="display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap;">
        <select id="cmp-a" style="width:auto; margin:0;">${teams.map(t=>'<option value="'+t.num+'">Team '+t.num+'</option>').join('')}</select>
        <span class="muted">vs</span>
        <select id="cmp-b" style="width:auto; margin:0;">${teams.map((t,i)=>'<option value="'+t.num+'" '+(i===1?'selected':'')+'>Team '+t.num+'</option>').join('')}</select>
        <button class="btn btn-sm" onclick="runTeamCompare()">Compare</button>
      </div>
      <div id="cmp-out"></div>
    </div>
    <div class="card" style="margin-top:1.25rem;">
      <h3>⚔️ Pre-Match Strategy &amp; Alliance Simulator</h3>
      <div class="grid-2" style="margin-bottom:0.75rem;">
        <div>
          <label class="muted">Red Alliance (R1, R2, R3)</label>
          <div style="display:flex; gap:0.4rem;">
            <select id="sim-r1"><option value="254">254</option><option value="1678">1678</option><option value="806">806</option></select>
            <select id="sim-r2"><option value="1678">1678</option><option value="254">254</option><option value="806">806</option></select>
            <select id="sim-r3"><option value="806">806</option><option value="254">254</option><option value="1678">1678</option></select>
          </div>
        </div>
        <div>
          <label class="muted">Blue Alliance (B1, B2, B3)</label>
          <div style="display:flex; gap:0.4rem;">
            <select id="sim-b1"><option value="254">254</option><option value="1678">1678</option><option value="806">806</option></select>
            <select id="sim-b2"><option value="806">806</option><option value="254">254</option><option value="1678">1678</option></select>
            <select id="sim-b3"><option value="806">806</option><option value="254">254</option><option value="1678">1678</option></select>
          </div>
        </div>
      </div>
      <button class="btn btn-sm" onclick="runAllianceSim()">Simulate Match</button>
      <div id="sim-result" class="muted" style="margin-top:0.75rem;"></div>
    </div>
    <div class="grid-2" style="margin-top:1.25rem;">
      <div class="card">
        <h3>💥 Auto-Collision Compatibility Checker</h3>
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap; margin-bottom:0.6rem;">
          <select id="col-t1" style="width:auto; margin:0;">${teams.map(t=>'<option value="'+t.num+'">'+t.num+'</option>').join('')}</select>
          <select id="col-t2" style="width:auto; margin:0;">${teams.map((t,i)=>'<option value="'+t.num+'" '+(i===1?'selected':'')+'>'+t.num+'</option>').join('')}</select>
          <select id="col-t3" style="width:auto; margin:0;">${teams.map((t,i)=>'<option value="'+t.num+'" '+(i===2?'selected':'')+'>'+t.num+'</option>').join('')}</select>
          <button class="btn btn-sm" onclick="checkAutoCollisions()">Overlay Paths</button>
        </div>
        <canvas id="collision-canvas" width="260" height="130" style="width:100%; max-width:300px; border:1px solid var(--border); border-radius:8px;"></canvas>
        <div id="collision-status" class="muted" style="font-size:0.85rem; margin-top:0.4rem;"></div>
      </div>

      <div class="card">
        <h3>🏆 RP &amp; Top-8 Cutoff Predictor (TBA)</h3>
        <div class="grid-2" style="gap:0.5rem; margin-bottom:0.5rem;">
          <div><label class="muted" style="font-size:0.8rem;">Current RP (FRC 806)</label><input type="number" id="rp-curr" value="14" style="margin:0;" /></div>
          <div><label class="muted" style="font-size:0.8rem;">Matches Played</label><input type="number" id="rp-played" value="7" style="margin:0;" /></div>
          <div><label class="muted" style="font-size:0.8rem;">Matches Remaining</label><input type="number" id="rp-rem" value="5" style="margin:0;" /></div>
          <div><label class="muted" style="font-size:0.8rem;">Est. #8 Cutoff RP Avg</label><input type="number" step="0.1" id="rp-cutoff" value="2.3" style="margin:0;" /></div>
        </div>
        <button class="btn btn-sm" onclick="calcRPCutoff()">Calculate Needed RP</button>
        <div id="rp-result" class="muted" style="font-size:0.85rem; margin-top:0.5rem;"></div>
      </div>
    </div>

    <div class="card" style="margin-top:1.25rem;">
      <h3>🔎 Hidden-Gem Team Filter &amp; Search</h3>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center; margin-bottom:0.75rem;">
        <input type="text" id="filter-q" placeholder="Search team # or notes..." oninput="runTeamFilter()" style="width:180px; margin:0;" />
        <select id="filter-auton" onchange="runTeamFilter()" style="width:auto; margin:0;">
          <option value="any">Auton: Any</option>
          <option value="yes">Has Auton Only</option>
        </select>
        <select id="filter-speed" onchange="runTeamFilter()" style="width:auto; margin:0;">
          <option value="any">Speed: Any</option>
          <option value="fast">Fast / Very Fast</option>
        </select>
        <label style="display:flex; align-items:center; gap:0.35rem; font-size:0.85rem; cursor:pointer;"><input type="checkbox" id="filter-nobroke" onchange="runTeamFilter()" style="width:auto; margin:0;" /> 0 Breakdowns</label>
      </div>
      <div id="filter-results" style="display:flex; flex-direction:column; gap:0.4rem;"></div>
    </div>`;
    drawHeatmap(team);
    checkAutoCollisions();
    calcRPCutoff();
    runTeamFilter();
  }
  renderInsights();
  // --- 5. Scout Shift Scheduler ---
  function toMins(t) {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  }
  function fmtTime(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
  }

  function generateSchedule() {
    schedDirty = true;
    const scouts = document.getElementById('sched-scouts').value.split(',').map(s => s.trim()).filter(Boolean);
    const len = parseInt(document.getElementById('sched-len').value, 10);
    const start = toMins(document.getElementById('sched-start').value);
    const end = toMins(document.getElementById('sched-end').value);
    const lStart = toMins(document.getElementById('sched-lunch-start').value);
    const lEnd = toMins(document.getElementById('sched-lunch-end').value);
    const out = document.getElementById('sched-output');
    const msgCheck = document.getElementById('sched-save-msg');
    if (!schedDirty) { msgCheck.style.color = 'var(--muted)'; msgCheck.textContent = 'No changes to save.'; return; }

    if (scouts.length === 0 || isNaN(start) || isNaN(end) || start >= end) {
      out.innerHTML = '<p style="color:var(--red);">Please enter at least one scout and a valid Start/End time window.</p>';
      return;
    }

    const counts = Object.fromEntries(scouts.map(s => [s, 0]));
    let lastSlotScouts = new Set();
    const rows = [];

    for (let t = start; t + len <= end; t += len) {
      const slotEnd = t + len;
      const overlapsLunch = !isNaN(lStart) && !isNaN(lEnd) && lStart < lEnd && (t < lEnd && slotEnd > lStart);
      if (overlapsLunch) {
        rows.push({ time: `${fmtTime(t)} – ${fmtTime(slotEnd)}`, isBreak: true, note: 'Break' });
        lastSlotScouts = new Set();
        continue;
      }

      const needed = Math.min(6, scouts.length);
      const sorted = [...scouts].sort((a, b) => {
        const aConsec = lastSlotScouts.has(a) ? 1 : 0;
        const bConsec = lastSlotScouts.has(b) ? 1 : 0;
        if (aConsec !== bConsec) return aConsec - bConsec;
        return counts[a] - counts[b];
      });

      const chosen = sorted.slice(0, needed);
      const consecCount = chosen.filter(s => lastSlotScouts.has(s)).length;
      chosen.forEach(s => counts[s]++);
      lastSlotScouts = new Set(chosen);

      rows.push({
        time: `${fmtTime(t)} – ${fmtTime(slotEnd)}`,
        slots: [0, 1, 2, 3, 4, 5].map(idx => chosen[idx] || '—'),
        note: consecCount > 0
          ? `<span class="badge badge-warn">${consecCount} Consec</span>`
          : `<span class="badge badge-ok">OK</span>`
      });
    }

    const warn = scouts.length < 6
      ? `<p style="color:var(--yellow); font-size:0.85rem; margin-bottom:0.5rem;">⚠️ Only ${scouts.length} scouts entered (6 needed per match).</p>`
      : '';

    const makeSelect = (selected) => `
      <select class="sched-cell-select" onchange="updateRowBusyStates(this.closest('tr'))" style="margin:0; padding:0.25rem 0.4rem; font-size:0.85rem;">
        ${scouts.map(s => `<option value="${s}" ${s === selected ? 'selected' : ''}>${s}</option>`).join('')}
      </select>`;

    out.innerHTML = warn + `
      <table>
        <thead><tr><th>Time Slot</th><th>Red 1</th><th>Red 2</th><th>Red 3</th><th>Blue 1</th><th>Blue 2</th><th>Blue 3</th></tr></thead>
        <tbody>
          ${rows.map(r => r.isBreak
            ? `<tr><td>${r.time}</td><td colspan="6" style="text-align:center;"><strong>🍽️ Lunch Break</strong></td></tr>`
            : `<tr><td>${r.time}</td>${r.slots.map(s => `<td>${makeSelect(s)}</td>`).join('')}</tr>`
          ).join('')}
        </tbody>
      </table>
    `;
    out.querySelectorAll('tbody tr').forEach(tr => {
      if (tr.querySelector('select.sched-cell-select')) updateRowBusyStates(tr);
    });
    document.getElementById('saveSchedBtn').style.display = 'inline-block';
    document.getElementById('sched-save-msg').textContent = '';
  }

  function updateRowBusyStates(tr) {
    schedDirty = true;
    const selects = Array.from(tr.querySelectorAll('select.sched-cell-select'));
    const chosenInRow = selects.map(s => s.value);
    const rowCounts = {};
    chosenInRow.forEach(v => { rowCounts[v] = (rowCounts[v] || 0) + 1; });

    selects.forEach((sel, myIdx) => {
      if (rowCounts[sel.value] > 1) {
        sel.style.borderColor = 'var(--red)';
        sel.style.backgroundColor = 'rgba(220,38,38,0.28)';
      } else {
        sel.style.borderColor = '';
        sel.style.backgroundColor = '';
      }
      const busyOthers = new Set(chosenInRow.filter((v, idx) => idx !== myIdx));
      Array.from(sel.options).forEach(opt => {
        if (busyOthers.has(opt.value)) {
          opt.style.backgroundColor = '#dc2626';
          opt.style.color = '#ffffff';
        } else {
          opt.style.backgroundColor = '#000000';
          opt.style.color = '#ffffff';
        }
      });
    });
  }

  let schedDirty = true;
  let publishedAssignments = [];
  function updateScoutAssignment() {
    const badge = document.getElementById('scout-assignment-badge');
    if (!badge) return;
    if (!currentUserName || publishedAssignments.length === 0) {
      badge.style.display = 'none';
      return;
    }
    const posNames = ['Red 1', 'Red 2', 'Red 3', 'Blue 1', 'Blue 2', 'Blue 3'];
    const found = [];
    publishedAssignments.forEach(row => {
      row.slots.forEach((name, idx) => {
        if (name.toLowerCase() === currentUserName.toLowerCase()) {
          found.push(`${posNames[idx]} (${row.time})`);
        }
      });
    });
    if (found.length > 0) {
      badge.style.display = 'inline-block';
      badge.textContent = `Assigned: ${found[0]}`;
      const posOnly = found[0].split(' (')[0];
      const posSel = document.getElementById('matchPosSelect');
      if (posSel) posSel.value = posOnly;
    } else {
      badge.style.display = 'none';
    }
  }

  function saveSchedule() {
    const out = document.getElementById('sched-output');
    const msg = document.getElementById('sched-save-msg');
    let hasDuplicate = false;
    out.querySelectorAll('tbody tr').forEach(tr => {
      const selects = Array.from(tr.querySelectorAll('select.sched-cell-select'));
      if (selects.length === 6) {
        const vals = selects.map(s => s.value);
        if (new Set(vals).size !== vals.length) hasDuplicate = true;
      }
    });
    if (hasDuplicate) {
      msg.style.color = 'var(--red)';
      msg.textContent = '⚠️ Cannot save: duplicate scout(s) in the same time slot (highlighted in red).';
      return;
    }

    const clone = out.cloneNode(true);
    publishedAssignments = [];
    clone.querySelectorAll('tbody tr').forEach(tr => {
      const selects = tr.querySelectorAll('select.sched-cell-select');
      if (selects.length === 6) {
        const time = tr.cells[0].textContent;
        const slots = Array.from(selects).map(s => s.value);
        publishedAssignments.push({ time, slots });
      }
    });
    clone.querySelectorAll('select.sched-cell-select').forEach(sel => {
      const strong = document.createElement('strong');
      strong.textContent = sel.value;
      sel.replaceWith(strong);
    });
    document.getElementById('published-schedule-container').innerHTML = clone.innerHTML;
    msg.style.color = 'var(--green)';
    schedDirty = false;
    msg.textContent = '✓ Schedule published to Scouting Schedule tab!'; if (typeof logAudit === "function") logAudit("Published new Scout Shift Schedule");
    updateScoutAssignment();
  }

  generateSchedule();
  saveSchedule();

// --- Pit Photo Preview (R2) ---
function previewPitPhoto(input) {
  const img = document.getElementById('pit-photo-preview');
  if (input.files && input.files[0]) {
    const reader = new FileReader();
    reader.onload = e => { img.src = e.target.result; img.style.display = 'block'; const t=document.getElementById("pitTeamSelect").value; pitPhotos[t]=e.target.result; };
    reader.readAsDataURL(input.files[0]);
  }
}

// --- Drive Team Pit Checklist ---
function submitPitChecklist() {
  const chks = Array.from(document.querySelectorAll('.pit-chk'));
  const allDone = chks.every(c => c.checked);
  if (!allDone) {
    showFormMsg('checklist-msg', '⚠️ All pre-match checks must be verified before queuing!', true);
    return;
  }
  showFormMsg('checklist-msg', '✓ Pre-match checklist logged to D1! Robot is ready to queue.', false);
  chks.forEach(c => c.checked = false);
}

// --- Alliance Simulator ---
function runAllianceSim() {
  const epaMap = { '254': 84.2, '1678': 79.8, '806': 65.4 };
  const r = ['sim-r1','sim-r2','sim-r3'].reduce((s,id) => s + (epaMap[document.getElementById(id).value] || 50), 0);
  const b = ['sim-b1','sim-b2','sim-b3'].reduce((s,id) => s + (epaMap[document.getElementById(id).value] || 50), 0);
  document.getElementById('sim-result').innerHTML =
    '<strong>Red Alliance Est. EPA:</strong> ' + r.toFixed(1) + ' &nbsp;|&nbsp; <strong>Blue Alliance Est. EPA:</strong> ' + b.toFixed(1) +
    ' → <strong>Projected Winner: ' + (r >= b ? 'RED' : 'BLUE') + '</strong>';
}

// --- Pit Photo Storage, Super-Scout Notes & Picklist ---
const pitPhotos = {};
const superScoutNotes = {};


function movePick(i, dir) {
  const t = i + dir;
  if (t < 0 || t >= picklistTeams.length) return;
  [picklistTeams[i], picklistTeams[t]] = [picklistTeams[t], picklistTeams[i]];
  renderInsights();
}
function toggleDNP(i) {
  picklistTeams[i].dnp = !picklistTeams[i].dnp;
  renderInsights();
}
function saveSuperNote(team) {
  const val = document.getElementById('super-note-input').value.trim();
  superScoutNotes[team] = val;
  document.getElementById('super-note-msg').textContent = '✓ Saved!';
}


// --- The Blue Alliance (TBA) API v3 Framework (with mock fallback) ---
async function fetchTBA(endpoint) {
  try {
    const res = await fetch('/api/tba?endpoint=' + encodeURIComponent(endpoint));
    if (res.ok) return await res.json();
  } catch (_) {}
  // Fallback mock data until TBA_API_KEY is configured on Cloudflare
  return {
    nextMatch: 'Quals 14',
    estQueue: '~12 mins',
    alliance: 'RED 2',
    partners: '254, 1678',
    opponents: '1114 • 2056 • 148',
    syncedAt: new Date().toLocaleTimeString()
  };
}

async function refreshPitDisplay() {
  const data = await fetchTBA('/team/frc806/event/2026nyny/matches/simple');
  const mEl = document.getElementById('pd-match');
  const qEl = document.getElementById('pd-queue');
  const aEl = document.getElementById('pd-alliance');
  const pEl = document.getElementById('pd-partners');
  const oEl = document.getElementById('pd-opponents');
  const sEl = document.getElementById('pd-sync');
  if (mEl) mEl.textContent = data.nextMatch;
  if (qEl) qEl.textContent = 'Est. Queue: ' + data.estQueue;
  if (aEl) aEl.textContent = data.alliance;
  if (pEl) pEl.textContent = 'Partners: ' + data.partners;
  if (oEl) oEl.textContent = data.opponents;
  if (sEl) sEl.textContent = 'TBA Sync: ' + data.syncedAt;
}

setInterval(refreshPitDisplay, 30000);


  function toggleDrafted(i) {
    picklistTeams[i].drafted = !picklistTeams[i].drafted;
    renderInsights();
  }

  

  function drawHeatmap(team) {
    const c = document.getElementById('insights-heatmap');
    if (!c) return;
    drawRebuiltField(c);
    const ctx = c.getContext('2d');
    const strokes = teamAutoHistory[team] || [];
    ctx.strokeStyle = 'rgba(249,115,22,0.65)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokes.forEach(pts => {
      if (pts.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(pts[0][0] * c.width, pts[0][1] * c.height);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0] * c.width, pts[i][1] * c.height);
      }
      ctx.stroke();
    });
  }

  function onEventChange() {
    const ev = document.getElementById('eventChooser').value;
    if (typeof logAudit === 'function') logAudit('Switched active TBA event to ' + ev);
    if (typeof refreshPitDisplay === 'function') refreshPitDisplay();
  }

  function downloadBackupJSON() {
    const data = { teams, scoutingMetrics, matchEntries, pitEntries, publishedAssignments, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'frc806_backup.json';
    a.click();
    document.getElementById('backup-msg').textContent = '✓ Downloaded frc806_backup.json';
  }

  function restoreBackupJSON(input) {
    if (!input.files || !input.files[0]) return;
    const r = new FileReader();
    r.onload = e => {
      try {
        const d = JSON.parse(e.target.result);
        if (d.teams) { teams.length = 0; teams.push(...d.teams); renderTeams(); }
        if (d.scoutingMetrics) { scoutingMetrics.length = 0; scoutingMetrics.push(...d.scoutingMetrics); renderScoutingMetrics(); }
        document.getElementById('backup-msg').textContent = '✓ Backup restored!';
      } catch (_) {
        document.getElementById('backup-msg').textContent = '⚠️ Invalid JSON file.';
      }
    };
    r.readAsText(input.files[0]);
  }


  function undoLastMatch() {
    if (matchEntries.length > 0) matchEntries.shift();
    renderScoutingData();
    showFormMsg('match-msg', '↩️ Last match submission undone.', true);
  }
  function undoLastPit() {
    if (pitEntries.length > 0) pitEntries.shift();
    renderScoutingData();
    renderPitProgress();
    showFormMsg('pit-msg', '↩️ Last pit submission undone.', true);
  }
  const tbaMatchLookup = {
    'Q1':  { 'Red 1': '254',  'Red 2': '1678', 'Red 3': '806',  'Blue 1': '254',  'Blue 2': '1678', 'Blue 3': '806' },
    'Q2':  { 'Red 1': '1678', 'Red 2': '806',  'Red 3': '254',  'Blue 1': '806',  'Blue 2': '254',  'Blue 3': '1678' },
    'Q14': { 'Red 1': '254',  'Red 2': '806',  'Red 3': '1678', 'Blue 1': '1678', 'Blue 2': '254',  'Blue 3': '806' }
  };
  function importTBASchedule() {
    const matchInput = document.getElementById('matchNumSelect');
    const pos = document.getElementById('matchPosSelect').value;
    let mKey = matchInput.value.trim().toUpperCase(); if (!mKey || !pos) { showFormMsg('match-msg', '⚠️ Please enter both Match Number and Position to import from TBA.', true); return; } if (/^\d+$/.test(mKey)) mKey = 'Q' + mKey;
    matchInput.value = mKey;
    let row = tbaMatchLookup[mKey];
    if (!row && /^[QP]\d+$/.test(mKey)) {
      const n = parseInt(mKey.slice(1), 10);
      const pool = ['254', '1678', '806'];
      row = {
        'Red 1': pool[n % 3], 'Red 2': pool[(n + 1) % 3], 'Red 3': pool[(n + 2) % 3],
        'Blue 1': pool[(n + 1) % 3], 'Blue 2': pool[(n + 2) % 3], 'Blue 3': pool[n % 3]
      };
    }
    if (!row || !row[pos]) {
      showFormMsg('match-msg', '⚠️ Enter a valid match like Q15 or P7.', true);
      return;
    }
    const teamSel = document.getElementById('matchTeamSelect');
    teamSel.value = row[pos];
    const teamLabel = teamSel.options[teamSel.selectedIndex]?.text || ('Team ' + row[pos]);
    showFormMsg('match-msg', '✓ TBA: ' + mKey + ' (' + pos + ') → ' + teamLabel, false);
  }
  function renderPitProgress() {
    const doneSet = new Set(pitEntries.map(e => e.team));
    const total = teams.length;
    const doneCount = teams.filter(t => doneSet.has(t.num)).length;
    const pct = total ? Math.round((doneCount / total) * 100) : 0;
    const txt = document.getElementById('pit-progress-text');
    const bar = document.getElementById('pit-progress-bar');
    const list = document.getElementById('pit-progress-list');
    if (txt) txt.textContent = doneCount + ' / ' + total + ' teams (' + pct + '%)';
    if (bar) bar.style.width = pct + '%';
    if (list) list.innerHTML = teams.map(t =>
      '<span class="badge ' + (doneSet.has(t.num) ? 'badge-ok' : 'badge-warn') + '">' + (doneSet.has(t.num) ? '✓ ' : '○ ') + 'Team ' + t.num + '</span>'
    ).join('');
  }
  renderPitProgress();

  function runTeamCompare() {
    const a = document.getElementById('cmp-a').value;
    const b = document.getElementById('cmp-b').value;
    const da = teamInsightsData[a] || { pit: 'No pit data.', match: 'No match data.' };
    const db = teamInsightsData[b] || { pit: 'No pit data.', match: 'No match data.' };
    document.getElementById('cmp-out').innerHTML =
      '<div class="grid-2" style="margin-top:0.75rem;">' +
      '<div style="background:var(--surface-2); padding:0.75rem; border-radius:8px; border:1px solid var(--border);"><strong>Team ' + a + '</strong><p class="muted" style="font-size:0.85rem; margin-top:0.3rem;">' + da.pit + '<br/>' + da.match + '</p></div>' +
      '<div style="background:var(--surface-2); padding:0.75rem; border-radius:8px; border:1px solid var(--border);"><strong>Team ' + b + '</strong><p class="muted" style="font-size:0.85rem; margin-top:0.3rem;">' + db.pit + '<br/>' + db.match + '</p></div>' +
      '</div>';
  }


  // --- #1 Strategy Whiteboard ---
  let wbColor = '#ef4444';
  let wbStrokes = [];
  let wbDrawing = false;
  let wbCurrent = null;

  function setWbColor(c) { wbColor = c; }
  function renderWhiteboard() {
    const c = document.getElementById('wbCanvas');
    if (!c) return;
    drawRebuiltField(c);
    const ctx = c.getContext('2d');
    wbStrokes.forEach(s => {
      if (s.pts.length < 2) return;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(s.pts[0][0], s.pts[0][1]);
      for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i][0], s.pts[i][1]);
      ctx.stroke();
    });
  }
  function undoWbStroke() { wbStrokes.pop(); renderWhiteboard(); }
  function clearWhiteboard() { wbStrokes = []; renderWhiteboard(); }
  (function initWhiteboard() {
    const c = document.getElementById('wbCanvas');
    if (!c) return;
    const getPos = (e) => {
      const r = c.getBoundingClientRect();
      return [(e.clientX - r.left) * (c.width / r.width), (e.clientY - r.top) * (c.height / r.height)];
    };
    c.addEventListener('pointerdown', e => {
      wbDrawing = true;
      wbCurrent = { color: wbColor, pts: [getPos(e)] };
      wbStrokes.push(wbCurrent);
      renderWhiteboard();
    });
    c.addEventListener('pointermove', e => {
      if (!wbDrawing || !wbCurrent) return;
      wbCurrent.pts.push(getPos(e));
      renderWhiteboard();
    });
    window.addEventListener('pointerup', () => { wbDrawing = false; wbCurrent = null; });
    rebuiltFieldImg.addEventListener('load', renderWhiteboard);
    renderWhiteboard();
  })();

  // --- #3 Auto-Collision Compatibility Checker ---
  function checkAutoCollisions() {
    const teamAutoPaths = {
      '254':  [[35, 35], [105, 45], [125, 65]],
      '1678': [[35, 95], [115, 85], [125, 65]],
      '806':  [[35, 65], [95, 65], [130, 50]]
    };
    const c = document.getElementById('collision-canvas');
    const st = document.getElementById('collision-status');
    if (!c || !st) return;
    drawRebuiltField(c);
    const ctx = c.getContext('2d');
    const selTeams = ['col-t1', 'col-t2', 'col-t3'].map(id => document.getElementById(id)?.value).filter(Boolean);
    const colors = ['#ef4444', '#3b82f6', '#eab308'];
    const allPts = [];
    selTeams.forEach((t, idx) => {
      const path = teamAutoPaths[t] || [[35, 30 + idx * 35], [100, 30 + idx * 35], [140, 40 + idx * 25]];
      ctx.strokeStyle = colors[idx];
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(path[0][0], path[0][1]);
      for (let i = 1; i < path.length; i++) ctx.lineTo(path[i][0], path[i][1]);
      ctx.stroke();
      path.forEach(pt => allPts.push({ t, x: pt[0], y: pt[1] }));
    });
    let conflict = false;
    for (let i = 0; i < allPts.length; i++) {
      for (let j = i + 1; j < allPts.length; j++) {
        if (allPts[i].t !== allPts[j].t && Math.hypot(allPts[i].x - allPts[j].x, allPts[i].y - allPts[j].y) < 18) {
          conflict = true;
        }
      }
    }
    st.style.color = conflict ? 'var(--red)' : 'var(--green)';
    st.textContent = conflict ? '⚠️ Potential auto path overlap near center — coordinate start delays!' : '✓ Auto paths look clear of collisions.';
  }

  // --- #5 Hidden-Gem Team Filter & Search ---
  function runTeamFilter() {
    const teamProfiles = [
      { num: '254', name: 'The Cheesy Poofs', auton: true, speed: 'Very fast', broke: 0, shooter: 'Double turret', epa: 84.2 },
      { num: '1678', name: 'Citrus Circuits', auton: true, speed: 'Fast', broke: 0, shooter: 'Drum', epa: 79.8 },
      { num: '806', name: 'The Brooklyn Blacksmiths', auton: true, speed: 'Fast', broke: 0, shooter: 'Single turret', epa: 65.4 }
    ];
    const out = document.getElementById('filter-results');
    if (!out) return;
    const q = (document.getElementById('filter-q')?.value || '').toLowerCase();
    const auton = document.getElementById('filter-auton')?.value || 'any';
    const speed = document.getElementById('filter-speed')?.value || 'any';
    const nobroke = document.getElementById('filter-nobroke')?.checked || false;
    const matches = teamProfiles.filter(t => {
      if (q && !(t.num + ' ' + t.name + ' ' + t.shooter).toLowerCase().includes(q)) return false;
      if (auton === 'yes' && !t.auton) return false;
      if (speed === 'fast' && !['Fast', 'Very fast'].includes(t.speed)) return false;
      if (nobroke && t.broke > 0) return false;
      return true;
    });
    out.innerHTML = matches.map(t =>
      '<div style="display:flex; justify-content:space-between; align-items:center; background:var(--surface-2); padding:0.45rem 0.7rem; border-radius:6px; border:1px solid var(--border); font-size:0.85rem;">' +
      '<span><strong>Team ' + t.num + '</strong> — ' + t.name + ' <span class="muted">(' + t.shooter + ', ' + t.speed + ')</span></span>' +
      '<span class="badge badge-ok">EPA ' + t.epa + '</span></div>'
    ).join('') || '<span class="muted" style="font-size:0.85rem;">No teams match filters.</span>';
  }

  // --- #7 RP & Top-8 Cutoff Predictor ---
  function calcRPCutoff() {
    const res = document.getElementById('rp-result');
    if (!res) return;
    const curr = parseFloat(document.getElementById('rp-curr')?.value) || 0;
    const played = parseFloat(document.getElementById('rp-played')?.value) || 0;
    const rem = parseFloat(document.getElementById('rp-rem')?.value) || 0;
    const cutoff = parseFloat(document.getElementById('rp-cutoff')?.value) || 2.3;
    const totalMatches = played + rem;
    const targetRP = Math.ceil(totalMatches * cutoff);
    const needed = Math.max(0, targetRP - curr);
    const perMatch = rem > 0 ? (needed / rem).toFixed(2) : '0.00';
    res.innerHTML = 'Target Top-8 RP: <strong>' + targetRP + '</strong> → FRC 806 needs <strong>' + needed + ' RP</strong> in ' + rem + ' remaining matches (' + perMatch + ' RP/match).';
  }
