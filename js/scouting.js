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
  }

  function validateScoutingForm(containerId, msgId) {
    const missing = [];
    document.querySelectorAll(`#${containerId} .scout-field`).forEach(el => {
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
      } else if (type === 'single') {
        if (!el.querySelector('input[type="radio"]:checked')) missing.push(name);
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
  function saveScoutEntry() {
    if (!validateScoutingForm('custom-scouting-metrics', 'match-msg')) return;
    const team = document.getElementById('matchTeamSelect').value;
    if (isOffline) {
      pendingQueue++;
      document.getElementById('queue-badge').textContent = `Offline Queue: ${pendingQueue}`; document.getElementById('queue-badge').className = 'badge badge-warn';
      showFormMsg('match-msg', `✓ Offline: Match report for Team ${team} queued in IndexedDB!`, false);
    } else {
      savedCount++;
      document.getElementById('queue-badge').textContent = 'Online';
      document.getElementById('queue-badge').className = 'badge badge-ok';
      showFormMsg('match-msg', `✓ Match report for Team ${team} saved to D1!`, false);
    }
    matchEntries.unshift({ match: document.getElementById('matchNumSelect').value, team, pos: document.getElementById('matchPosSelect').value, scout: currentUserName || 'Scout', time: new Date().toLocaleTimeString(), details: collectFormDetails('custom-scouting-metrics') }); renderScoutingData(); clearCanvas();
    pitEntries.unshift({ team, scout: currentUserName || 'Scout', time: new Date().toLocaleTimeString(), details: collectFormDetails('custom-pit-metrics') }); renderScoutingData(); renderScoutingMetrics();
  }

  function savePitReport() {
    if (!validateScoutingForm('custom-pit-metrics', 'pit-msg')) return;
    const team = document.getElementById('pitTeamSelect').value;
    showFormMsg('pit-msg', `✓ Pit report for Team ${team} saved to D1!`, false); const pb=document.getElementById('pit-queue-badge'); if(pb){pb.textContent = isOffline ? 'Offline Queue: ' + pendingQueue : 'Online'; pb.className = isOffline ? 'badge badge-warn' : 'badge badge-ok';}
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
    document.getElementById('matchTeamSelect').innerHTML = opts;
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
    const type = el.dataset.type, name = el.dataset.name;
    if (type === 'slider') parts.push(name + ': ' + el.querySelector('input').value + '/5');
    else if (type === 'range') { const i = el.querySelectorAll('input'); parts.push(name + ': ' + i[0].value + '-' + i[1].value); }
    else if (type === 'multi') { const c = Array.from(el.querySelectorAll('input:checked')).map(x => x.parentElement.textContent.trim()); parts.push(name + ': ' + c.join(', ')); }
    else if (type === 'single') { const r = el.querySelector('input:checked'); parts.push(name + ': ' + (r ? r.parentElement.textContent.trim() : '')); }
    else if (type === 'text') { parts.push(name + ': ' + el.querySelector('input').value.trim()); }
    else if (type === 'field') { parts.push(name + ': Field marked ✓'); }
  });
  return parts.join(' | ') || 'No details';
}
function toggleEntryDetail(id) {
  const row = document.getElementById(id);
  if (row) row.style.display = row.style.display === 'none' ? 'table-row' : 'none';
}
function renderScoutingData() {
  const mt = document.getElementById('data-match-tbody');
  const pt = document.getElementById('data-pit-tbody');
  if (mt) mt.innerHTML = matchEntries.map((e, i) =>
    `<tr style="cursor:pointer;" onclick="toggleEntryDetail('m-det-${i}')"><td><strong>${e.match}</strong></td><td>Team ${e.team}</td><td>${e.pos}</td><td>${e.scout}</td><td class="muted">${e.time} ▾</td></tr>` +
    `<tr id="m-det-${i}" style="display:none; background:var(--surface-2);"><td colspan="5" class="muted" style="font-size:0.85rem; padding:0.6rem 0.75rem;">${e.details}</td></tr>`
  ).join('');
  if (pt) pt.innerHTML = pitEntries.map((e, i) =>
    `<tr style="cursor:pointer;" onclick="toggleEntryDetail('p-det-${i}')"><td><strong>Team ${e.team}</strong></td><td>${e.scout}</td><td class="muted">${e.time} ▾</td></tr>` +
    `<tr id="p-det-${i}" style="display:none; background:var(--surface-2);"><td colspan="3" class="muted" style="font-size:0.85rem; padding:0.6rem 0.75rem;">${e.details}</td></tr>`
  ).join('');
}
function switchDataTab(tab) {
  document.getElementById('data-match-panel').style.display = tab === 'match' ? 'block' : 'none';
  document.getElementById('data-pit-panel').style.display = tab === 'pit' ? 'block' : 'none';
  document.getElementById('tab-data-match').className = tab === 'match' ? 'btn btn-sm' : 'btn btn-secondary btn-sm';
  document.getElementById('tab-data-pit').className = tab === 'pit' ? 'btn btn-sm' : 'btn btn-secondary btn-sm';
}
renderScoutingData();
