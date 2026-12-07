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

  function renderInsights() {
    const role = document.getElementById('roleSelect').value;
    const allowed = ['admin', 'scouting_lead', 'programmer'].includes(role);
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
    <div class="card" style="margin-top:1.25rem;">
      <h3>🏆 Alliance Picklist (TBA + Statbotics EPA + Python OPR)</h3>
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
    </div>`;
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
const picklistTeams = [
  { num: '254', epa: '84.2', opr: '61.5', tier: 'Tier 1', dnp: false },
  { num: '1678', epa: '79.8', opr: '58.1', tier: 'Tier 1', dnp: false },
  { num: '806', epa: '65.4', opr: '44.0', tier: 'Tier 2', dnp: false }
];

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
