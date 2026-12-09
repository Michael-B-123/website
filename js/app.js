// --- Global Error Handling & Safe API Helper ---
  function showBanner(message, isError = true) {
    const banner = document.getElementById('global-error-banner');
    const text = document.getElementById('global-error-text');
    if (!banner || !text) return;
    banner.style.borderColor = isError ? 'var(--red)' : 'var(--green)';
    banner.style.background = isError ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.14)';
    text.style.color = isError ? 'var(--red)' : 'var(--green)';
    text.textContent = message;
    banner.style.display = 'block';
  }
  function showGlobalError(message) {
    showBanner('Error: ' + String(message || 'An unexpected error occurred.'), true);
  }
  function clearGlobalError() {
    const banner = document.getElementById('global-error-banner');
    if (banner) banner.style.display = 'none';
  }
  function formatD1Time(ts) {
    const s = String(ts || '');
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
      const d = new Date(s.replace(' ', 'T') + 'Z');
      if (!isNaN(d.getTime())) return d.toLocaleString();
    }
    return s;
  }
  function escHtml(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function normalizeDetails(details) {
    if (details && typeof details === 'object' && !Array.isArray(details)) return details;
    if (typeof details === 'string') {
      const trimmed = details.trim();
      if (!trimmed || trimmed === 'No details') return {};
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
        } catch (_) {}
      }
      const obj = {};
      trimmed.split(' | ').forEach(part => {
        const idx = part.indexOf(':');
        if (idx <= 0) return;
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (k) obj[k] = v;
      });
      return obj;
    }
    return {};
  }
  function formatDetailsSummary(details) {
    const obj = normalizeDetails(details);
    const entries = Object.entries(obj).filter(([k, v]) =>
      k !== '_autoStrokes' && v !== '' && v !== null && v !== undefined && !(Array.isArray(v) && !v.length)
    );
    if (!entries.length) return 'No details';
    return entries.map(([k, v]) =>
      `<strong>${escHtml(k)}:</strong> ${escHtml(Array.isArray(v) ? v.join(', ') : String(v))}`
    ).join(' &nbsp;|&nbsp; ');
  }
  function rebuildTeamAutoHistory() {
    Object.keys(teamAutoHistory).forEach(k => delete teamAutoHistory[k]);
    matchEntries.forEach(e => {
      const d = normalizeDetails(e.details);
      if (Array.isArray(d._autoStrokes) && d._autoStrokes.length) {
        const key = String(e.team);
        if (!teamAutoHistory[key]) teamAutoHistory[key] = [];
        teamAutoHistory[key].push(...d._autoStrokes);
      }
    });
  }
  function getTeamScoutAvg(teamNum) {
    const rows = matchEntries.filter(e => String(e.team) === String(teamNum));
    if (!rows.length) return { count: 0, avg: null };
    const climbPts = { 'Level 1': 10, 'Level 2': 20, 'Level 3': 30 };
    let total = 0;
    rows.forEach(m => {
      const d = normalizeDetails(m.details);
      const autoBalls = Math.max(0, Number(d['Balls in auton']) || 0);
      const teleBalls = Math.max(0, Number(d['Balls in teleop']) || 0);
      const autoClimb = d['Auto Climb'] === 'Level 1' ? 15 : 0;
      const endClimb = climbPts[d['Endgame Climb']] || 0;
      total += autoBalls + teleBalls + autoClimb + endClimb;
    });
    return { count: rows.length, avg: total / rows.length };
  }
  function getTeamMaxClimb(teamNum) {
    const rows = matchEntries.filter(e => String(e.team) === String(teamNum));
    const ranks = { 'None': 0, 'Level 1': 1, 'Level 2': 2, 'Level 3': 3 };
    const labels = ['None', 'Level 1', 'Level 2', 'Level 3'];
    let best = -1;
    rows.forEach(m => {
      const d = normalizeDetails(m.details);
      const rEnd = ranks[d['Endgame Climb']];
      const rAuto = ranks[d['Auto Climb']];
      if (typeof rEnd === 'number' && rEnd > best) best = rEnd;
      if (typeof rAuto === 'number' && rAuto > best) best = rAuto;
    });
    return best >= 0 ? { rank: best, label: labels[best] } : { rank: -1, label: '—' };
  }
  window.addEventListener('error', (event) => {
    if (event && event.message) showGlobalError(event.message);
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event && event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason || 'Unhandled network or script error');
    showGlobalError(msg);
  });

  async function apiFetch(url, options = {}) {
    let res;
    try {
      res = await fetch(url, { credentials: 'same-origin', ...options });
    } catch (err) {
      const msg = 'Network error reaching ' + url + ': ' + (err && err.message ? err.message : 'Offline or blocked');
      showGlobalError(msg);
      throw new Error(msg);
    }
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      data = null;
    }
    if (!res.ok) {
      const msg = (data && (data.error || data.Error || data.message)) || ('Request failed (HTTP ' + res.status + ')');
      showGlobalError(msg);
      throw new Error(msg);
    }
    if (data && data.ok === false) {
      const msg = data.error || data.Error || 'API returned an error.';
      showGlobalError(msg);
      throw new Error(msg);
    }
    return data;
  }

// --- Navigation & Cloudflare Access Auth ---
  let isLoggedIn = false;
  let currentUserName = '';
  let currentUserEmail = '';
  let currentUserRole = 'guest';

  function switchView(id, btn) {
    const target = document.getElementById('view-' + id);
    if (!target) return;
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    target.classList.add('active');
    if (btn) btn.classList.add('active');
    if (id === 'whiteboard' && typeof renderWhiteboard === 'function') renderWhiteboard();
    if (id === 'admin-users' && typeof loadAdminUsers === 'function') loadAdminUsers();
    if (id === 'admin-scheduler' && typeof prefillSchedulerScouts === 'function') prefillSchedulerScouts();
    if (id === 'admin-audit' && typeof loadAuditLog === 'function') loadAuditLog();
    if (id === 'pitdisplay' && typeof refreshPitDisplay === 'function') refreshPitDisplay();
    if (id === 'leaderboard' && typeof renderLeaderboard === 'function') renderLeaderboard();
    if (id === 'insights' && typeof renderInsights === 'function') renderInsights();
    if (id === 'scoutdata' && typeof renderScoutingData === 'function') renderScoutingData();
  }

  function applyAuthenticatedSession(user) {
    isLoggedIn = true;
    currentUserEmail = user.email || '';
    currentUserName = user.name || (user.email ? user.email.split('@')[0] : 'Member');
    currentUserRole = user.role || 'scout';

    const mainNav = document.getElementById('mainNav');
    if (mainNav) mainNav.style.display = 'flex';

    document.querySelectorAll('.auth-only').forEach(el => {
      if (currentUserRole !== 'admin' && currentUserRole !== 'scouting_lead' && (el.classList.contains('admin-only') || el.id === 'roleSelect' || el.id === 'confirmRoleBtn')) {
        el.style.display = 'none';
      } else {
        el.style.display = '';
      }
    });

    const roleSel = document.getElementById('roleSelect');
    if (roleSel) roleSel.value = currentUserRole;
    const badge = document.getElementById('userBadge');
    if (badge) {
      badge.textContent = currentUserEmail ? (currentUserEmail + ' (' + currentUserRole + ')') : currentUserRole;
      badge.style.display = '';
    }
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.style.display = '';

    if (typeof renderAdmin === 'function') renderAdmin();
    if (typeof renderInsights === 'function') renderInsights();
    if (typeof updateScoutAssignment === 'function') updateScoutAssignment();
    if (typeof loadD1ScoutingData === 'function') loadD1ScoutingData();
    if (typeof restoreActiveEvent === 'function') restoreActiveEvent();
    if (typeof loadPublishedSchedule === 'function') loadPublishedSchedule();

    const firstNav = document.querySelector('#mainNav .nav-btn');
    switchView('match', firstNav);
  }

  async function checkCloudflareAccess(isManualRetry) {
    const statusEl = document.getElementById('auth-status-msg');
    const errEl = document.getElementById('auth-error-msg');
    if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
    if (statusEl) statusEl.textContent = 'Checking Cloudflare Access session...';

    try {
      const res = await fetch('/api/auth', { credentials: 'same-origin', cache: 'no-store' });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch (_) {}

      if (!res.ok) {
        throw new Error((data && (data.error || data.Error)) || ('Auth endpoint returned HTTP ' + res.status));
      }
      if (data && data.authenticated) {
        applyAuthenticatedSession(data);
        return;
      }
      if (statusEl) {
        statusEl.textContent = 'Sign in with your team email through Cloudflare Access to open the scouting platform.';
      }
      if (isManualRetry && errEl) {
        errEl.textContent = 'No active Cloudflare Access session detected. Click "Sign in with Cloudflare Access" above.';
        errEl.style.display = 'block';
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = 'Unable to verify Cloudflare Access session.';
      if (errEl) {
        errEl.textContent = 'Auth check error: ' + (err && err.message ? err.message : 'Unknown error');
        errEl.style.display = 'block';
      }
    }
  }

  function logout() {
    isLoggedIn = false;
    window.location.href = '/cdn-cgi/access/logout';
  }

  document.addEventListener('DOMContentLoaded', () => {
    checkCloudflareAccess(false);
  });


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
  const teamAutoHistory = {};
  async function saveScoutEntry() {
    try {
    const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
    if (!activeEvent) { showFormMsg('match-msg', '⚠️ No active event configured. Ask an Admin to select an event in Event Manager.', true); return; }
    if (!validateScoutingForm('custom-scouting-metrics', 'match-msg')) return;
    const matchVal = document.getElementById('matchNumSelect').value.trim().toUpperCase();
    const posVal = document.getElementById('matchPosSelect').value;
    const team = document.getElementById('matchTeamSelect').value;
    if (!matchVal || !posVal || !team) { showFormMsg('match-msg', '⚠️ Please fill out Match Number, Position, and Team before submitting.', true); return; }
    if (!matchVal.startsWith('PR') && !isOffline) {
      if (!Object.keys(tbaMatchLookup).length) {
        try {
          const mRes = await fetch('/api/tba?event=' + encodeURIComponent(activeEvent) + '&endpoint=matches/simple', { credentials: 'same-origin' });
          if (mRes.ok) {
            const matches = await mRes.json();
            if (Array.isArray(matches)) {
              matches.forEach(m => {
                const label = m.comp_level === 'qm' ? ('Q' + m.match_number) : (m.comp_level === 'sf' ? ('P' + m.set_number) : ('F' + m.match_number));
                const r = (m.alliances?.red?.team_keys || []).map(k => k.replace(/^frc/, ''));
                const b = (m.alliances?.blue?.team_keys || []).map(k => k.replace(/^frc/, ''));
                tbaMatchLookup[label] = {
                  'Red 1': r[0] || '', 'Red 2': r[1] || '', 'Red 3': r[2] || '',
                  'Blue 1': b[0] || '', 'Blue 2': b[1] || '', 'Blue 3': b[2] || ''
                };
              });
            }
          }
        } catch (_) {}
      }
      if (Object.keys(tbaMatchLookup).length && !tbaMatchLookup[matchVal]) {
        showFormMsg('match-msg', `⚠️ Match "${matchVal}" does not exist in the TBA schedule for ${activeEvent}.`, true);
        return;
      }
    }
    const isDup = matchEntries.some(e => e.match.toUpperCase() === matchVal && e.pos === posVal);
    if (isDup) {
      showFormMsg('match-msg', '⚠️ Duplicate blocked: ' + matchVal + ' (' + posVal + ') has already been scouted!', true);
      return;
    }
    const autoStrokes = [];
    document.querySelectorAll('#custom-scouting-metrics canvas.field-draw-canvas').forEach(c => {
      if (c.closest('.scout-field')?.style.display === 'none') return;
      if (Array.isArray(c._strokes) && c._strokes.length) {
        autoStrokes.push(...c._strokes.map(s => s.map(pt => pt.slice())));
      }
    });
    const details = collectFormDetails('custom-scouting-metrics');
    if (autoStrokes.length) details._autoStrokes = autoStrokes;
    const payload = { event_key: activeEvent, match_num: matchVal, team_num: team, position: posVal, data_json: JSON.stringify(details) };
    let savedId = null;
    if (isOffline) {
      enqueueOfflineItem('/api/scout', payload);
      showFormMsg('match-msg', `✓ Offline: Match report for Team ${team} queued locally for sync!`, false);
    } else {
      try {
        const res = await apiFetch('/api/scout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        savedId = res && res.id ? res.id : null;
        savedCount++;
        const qb = document.getElementById('queue-badge');
        if (qb) { qb.textContent = 'Online'; qb.className = 'badge badge-ok'; }
        showFormMsg('match-msg', `✓ Match report for Team ${team} saved to D1! <button class="btn btn-secondary btn-sm" style="margin-left:0.5rem;" onclick="undoLastMatch()">↩️ Undo</button>`, false);
      } catch (_) {
        enqueueOfflineItem('/api/scout', payload);
        showFormMsg('match-msg', `⚠️ Network unavailable — Match report for Team ${team} saved to offline queue!`, false);
      }
    }
    matchEntries.unshift({ id: savedId, match: matchVal, team, pos: posVal, scout: currentUserName || 'Scout', time: new Date().toLocaleTimeString(), details });
    rebuildTeamAutoHistory();
    renderScoutingData();
    if (typeof renderInsights === 'function') renderInsights();
    if (typeof renderLeaderboard === 'function') renderLeaderboard();
    clearCanvas();
    } catch (err) { showFormMsg('match-msg', '⚠️ Error: ' + err.message, true); }
  }

  async function savePitReport() {
    try {
      const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
      if (!activeEvent) { showFormMsg('pit-msg', '⚠️ No active event configured. Ask an Admin to select an event in Event Manager.', true); return; }
      if (!validateScoutingForm('custom-pit-metrics', 'pit-msg')) return;
      const team = document.getElementById('pitTeamSelect').value;
      if (!team) { showFormMsg('pit-msg', '⚠️ Please select a Team before submitting.', true); return; }
      if (pitEntries.some(e => String(e.team) === String(team))) {
        showFormMsg('pit-msg', `⚠️ Duplicate blocked: Team ${team} already has a pit report!`, true);
        return;
      }
      const details = collectFormDetails('custom-pit-metrics');
      const payload = { event_key: activeEvent, team_num: team, data_json: JSON.stringify(details) };
      let savedId = null;
      if (isOffline) {
        enqueueOfflineItem('/api/pit', payload);
        showFormMsg('pit-msg', `✓ Offline: Pit report for Team ${team} queued locally for sync!`, false);
      } else {
        try {
          const res = await apiFetch('/api/pit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          savedId = res && res.id ? res.id : null;
          showFormMsg('pit-msg', `✓ Pit report for Team ${team} saved to D1! <button class="btn btn-secondary btn-sm" style="margin-left:0.5rem;" onclick="undoLastPit()">↩️ Undo</button>`, false);
        } catch (_) {
          enqueueOfflineItem('/api/pit', payload);
          showFormMsg('pit-msg', `⚠️ Network unavailable — Pit report for Team ${team} saved to offline queue!`, false);
        }
      }
      pitEntries.unshift({ id: savedId, team, scout: currentUserName || 'Scout', time: new Date().toLocaleTimeString(), details });
      renderScoutingData();
      renderPitProgress();
      if (typeof renderInsights === 'function') renderInsights();
      if (typeof renderLeaderboard === 'function') renderLeaderboard();
      renderScoutingMetrics();
    } catch (err) { showFormMsg('pit-msg', '⚠️ Error: ' + err.message, true); }
  }

  // --- Shared Team List ---
  const MY_TEAM = '806';
  const teams = [];
  function renderTeams() {
    const opts = teams.map(t => `<option value="${t.num}">Team ${t.num} — ${t.name}</option>`).join('');
    const emptyOpt = '<option value="">-- No Teams Loaded --</option>';
    document.getElementById('matchTeamSelect').innerHTML = teams.length ? '<option value="">Team...</option>' + opts : emptyOpt;
    document.getElementById('pitTeamSelect').innerHTML = teams.length ? opts : emptyOpt;
    document.getElementById('insightsTeamSelect').innerHTML = teams.length ? opts : emptyOpt;
    const evTeamsEl = document.getElementById('event-teams-readonly');
    if (evTeamsEl) {
      if (!teams.length) {
        evTeamsEl.innerHTML = '<p class="muted" style="font-size:0.85rem;">No event selected yet. Add or select a TBA event above to view its teams.</p>';
      } else {
        evTeamsEl.innerHTML = `<div class="muted" style="font-size:0.85rem; margin-bottom:0.5rem;"><strong>Event Teams (${teams.length}):</strong></div>` +
          '<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(210px, 1fr)); gap:0.4rem;">' +
          teams.map(t => `<div style="background:var(--surface-2); padding:0.35rem 0.6rem; border-radius:6px; border:1px solid var(--border); font-size:0.85rem;"><strong>Team ${t.num}</strong> — ${t.name}</div>`).join('') +
          '</div>';
      }
    }
  }
  renderTeams();

const matchEntries = [];
const pitEntries = [];
function collectFormDetails(containerId) {
  const obj = {};
  document.querySelectorAll('#' + containerId + ' .scout-field').forEach(el => {
    if (el.style.display === 'none') return;
    const type = el.dataset.type, name = el.dataset.name;
    const otherText = (el.querySelector('.other-text-input')?.value || '').trim();
    if (type === 'slider') {
      obj[name] = Number(el.querySelector('input').value);
    } else if (type === 'range') {
      const i = el.querySelectorAll('input');
      obj[name] = i[0].value + '-' + i[1].value;
    } else if (type === 'multi') {
      obj[name] = Array.from(el.querySelectorAll('input:checked')).map(x => {
        const lbl = x.parentElement.textContent.trim();
        return (lbl === 'Other' && otherText) ? ('Other: ' + otherText) : lbl;
      });
    } else if (type === 'single') {
      const r = el.querySelector('input:checked');
      const lbl = r ? r.parentElement.textContent.trim() : '';
      obj[name] = (lbl === 'Other' && otherText) ? ('Other: ' + otherText) : lbl;
    } else if (type === 'pos_int' || type === 'pos_dec') {
      const raw = el.querySelector('input').value.trim();
      obj[name] = raw === '' ? '' : Number(raw);
    } else if (type === 'text') {
      obj[name] = el.querySelector('input').value.trim();
    } else if (type === 'field') {
      obj[name] = 'Field marked ✓';
    }
  });
  return obj;
}
function toggleEntryDetail(id) {
  const row = document.getElementById(id);
  if (row) row.style.display = row.style.display === 'none' ? 'table-row' : 'none';
}
async function deleteMatchEntry(i) {
  const entry = matchEntries[i];
  if (entry && entry.id) {
    try { await apiFetch('/api/scout?id=' + encodeURIComponent(entry.id), { method: 'DELETE' }); } catch (_) { return; }
  }
  matchEntries.splice(i, 1);
  rebuildTeamAutoHistory();
  renderScoutingData();
  if (typeof renderInsights === 'function') renderInsights();
  if (typeof renderLeaderboard === 'function') renderLeaderboard();
}
async function deletePitEntry(i) {
  const entry = pitEntries[i];
  if (entry && entry.id) {
    try { await apiFetch('/api/pit?id=' + encodeURIComponent(entry.id), { method: 'DELETE' }); } catch (_) { return; }
  }
  pitEntries.splice(i, 1);
  renderScoutingData();
  if (typeof renderPitProgress === 'function') renderPitProgress();
  if (typeof renderInsights === 'function') renderInsights();
  if (typeof renderLeaderboard === 'function') renderLeaderboard();
}
function openDeleteAllModal() {
  document.getElementById('delete-all-modal').style.display = 'flex';
}
async function confirmDeleteAll() {
  try { await apiFetch('/api/reset', { method: 'DELETE' }); } catch (_) {}
  matchEntries.length = 0;
  pitEntries.length = 0;
  rebuildTeamAutoHistory();
  document.getElementById('delete-all-modal').style.display = 'none';
  renderScoutingData();
  if (typeof renderPitProgress === 'function') renderPitProgress();
  if (typeof renderInsights === 'function') renderInsights();
  if (typeof renderLeaderboard === 'function') renderLeaderboard();
}
function renderScoutingData() {
  const mt = document.getElementById('data-match-tbody');
  const pt = document.getElementById('data-pit-tbody');
  const banner = document.getElementById('data-flags-banner');
  let outCount = 0;
  if (mt) mt.innerHTML = matchEntries.map((e, i) => {
    const d = normalizeDetails(e.details);
    const isOutlier = (Number(d['Balls in auton']) || 0) > 100 || (Number(d['Balls in teleop']) || 0) > 100;
    if (isOutlier) outCount++;
    const badges = isOutlier ? '<span class="badge badge-warn" style="margin-right:0.25rem;">Outlier</span>' : '';
    return `<tr style="cursor:pointer;" onclick="toggleEntryDetail('m-det-${i}')"><td><strong>${escHtml(e.match)}</strong></td><td>Team ${escHtml(e.team)}</td><td>${escHtml(e.pos)}</td><td>${escHtml(e.scout)}</td><td class="muted">${escHtml(e.time)}</td><td onclick="event.stopPropagation()">${badges}<button class="btn btn-secondary btn-sm" onclick="deleteMatchEntry(${i}, this)">✕</button></td></tr>` +
           `<tr id="m-det-${i}" style="display:none; background:var(--surface-2);"><td colspan="6" class="muted" style="font-size:0.85rem; padding:0.6rem 0.75rem;">${formatDetailsSummary(e.details)}</td></tr>`;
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
    `<tr style="cursor:pointer;" onclick="toggleEntryDetail('p-det-${i}')"><td><strong>Team ${escHtml(e.team)}</strong></td><td>${escHtml(e.scout)}</td><td class="muted">${escHtml(e.time)}</td><td onclick="event.stopPropagation()"><button class="btn btn-secondary btn-sm" onclick="deletePitEntry(${i})">✕</button></td></tr>` +
    `<tr id="p-det-${i}" style="display:none; background:var(--surface-2);"><td colspan="4" class="muted" style="font-size:0.85rem; padding:0.6rem 0.75rem;">${formatDetailsSummary(e.details)}</td></tr>`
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
    const resEl = document.getElementById('public-resources');
    if (resEl) {
      resEl.innerHTML = resources.map(r =>
        `<li style="display:flex; justify-content:space-between; background:var(--surface-2); padding:0.55rem 0.8rem; border-radius:8px; border:1px solid var(--border);">
          <span>${r.title}</span><span class="badge badge-ok">${r.type}</span>
        </li>`
      ).join('');
    }
    const faqEl = document.getElementById('public-faqs');
    if (faqEl) {
      faqEl.innerHTML = faqs.map(f =>
        `<details><summary>${f.q}</summary><p>${f.a}</p></details>`
      ).join('');
    }
  }
  renderPublic();


// --- 2026 FRC REBUILT Field Map Helper ---
  const rebuiltFieldImg = new Image();
  rebuiltFieldImg.src = 'data:image/png;base64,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';
  rebuiltFieldImg.onload = () => {
    clearCanvas();
    const sel = document.getElementById('insightsTeamSelect');
    if (sel && typeof drawHeatmap === 'function') drawHeatmap(sel.value);
  };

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
      c._strokes = [];
      c.dataset.marked = 'false';
      drawRebuiltField(c);
    });
  }


// --- Admin RBAC ---
  
  function applyRolePermissions(role) {
    const scoutAllowed = new Set(['match', 'pit', 'pitdisplay', 'schedule', 'whiteboard', 'scoutdata', 'insights', 'leaderboard']);
    const leadAllowed = new Set([...scoutAllowed, 'admin-scheduler', 'admin-builder']);
    document.querySelectorAll('.nav-btn.auth-only').forEach(btn => {
      const m = (btn.getAttribute('onclick') || '').match(/switchView\('([^']+)'/);
      const view = m ? m[1] : '';
      if (!isLoggedIn) { btn.style.display = 'none'; return; }
      if (role === 'admin') btn.style.display = '';
      else if (role === 'scouting_lead') btn.style.display = leadAllowed.has(view) ? '' : 'none';
      else btn.style.display = scoutAllowed.has(view) ? '' : 'none';
    });
  }

  function renderAdmin() {
    const role = document.getElementById('roleSelect').value;
    const badge = document.getElementById('userBadge');
    if (badge && isLoggedIn) {
      badge.textContent = currentUserEmail ? `${currentUserEmail} (${role})` : role;
    }
    applyRolePermissions(role);
  }
  renderAdmin();

  // --- 1. Theme & Color ---
  function updateTheme(color, skipSave) {
    if (!color) return;
    try { localStorage.setItem('frc806_theme_color', color); } catch (_) {}
    if (typeof logAudit === 'function') logAudit('Changed accent color to ' + color);
    document.documentElement.style.setProperty('--accent', color);
    document.documentElement.style.setProperty('--accent-hover', color);
    const inp = document.getElementById('themeColor');
    if (inp) inp.value = color;
    if (!skipSave && currentUserRole === 'admin') {
      apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme_color: color })
      }).catch(() => {});
    }
  }
  function toggleThemeMode(mode, skipSave) {
    const m = mode === 'light' ? 'light' : 'dark';
    try { localStorage.setItem('frc806_theme_mode', m); } catch (_) {}
    if (typeof logAudit === 'function') logAudit('Switched theme to ' + m + ' mode');
    const r = document.documentElement.style;
    if (m === 'light') {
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
    const sel = document.getElementById('themeMode');
    if (sel) sel.value = m;
    if (!skipSave && currentUserRole === 'admin') {
      apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme_mode: m })
      }).catch(() => {});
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
    if (container) {
      sections.forEach(s => {
        const el = document.getElementById(s.id);
        if (!el) return;
        el.style.display = s.visible ? '' : 'none';
        container.appendChild(el);
      });
    }
    const ctrlEl = document.getElementById('section-controls');
    if (!ctrlEl) return;
    ctrlEl.innerHTML = sections.map((s, idx) => `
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
    { target: 'match', name: 'Auto Climb', type: 'single', opts: ['None', 'Level 1'], required: true },
    { target: 'match', name: 'Main Role', type: 'single', opts: ['Shooting', 'Defense/Ferry'], required: true },
    { target: 'match', name: 'Balls in teleop', subtitle: 'whole number, estimate', type: 'pos_int', required: true },
    { target: 'match', name: 'Endgame Climb', type: 'single', opts: ['None', 'Level 1', 'Level 2', 'Level 3'], required: true },
    { target: 'match', name: 'Speed', type: 'single', opts: ['Very fast', 'Fast', 'Average', 'Slow', 'Very Slow'], required: true },
    { target: 'match', name: 'Driver effectiveness', type: 'slider', val: 3, required: true },
    { target: 'match', name: 'Had problems?', type: 'single', opts: ['Yes', 'No'], required: true },
    { target: 'match', name: 'Problems', subtitle: "broke = couldn't drive", type: 'multi', opts: ["Couldn't drive at all from the start", 'Broke during the match for no clear reason', 'Broke during the match after a collision', 'Major part fell off', 'Something fell off', 'Stuttered (kept moving and stopping)', 'Other'], showIf: 'Yes', required: true },
    { target: 'pit', name: 'Drivetrain Type', type: 'single', opts: ['Swerve', 'Tank', 'Mecanum'], required: true },
    { target: 'pit', name: 'Max Climb Level', type: 'single', opts: ['None', 'Level 1', 'Level 2', 'Level 3'], required: true },
    { target: 'pit', name: 'Scoring Capabilities', type: 'multi', opts: ['Shooting', 'None'], required: true },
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
      return `<div class="scout-field" data-type="field" data-name="${m.name}" ${condAttr} style="margin-bottom:0.75rem; width:fit-content; max-width:100%;${condStyle}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.3rem;">
          <div><label style="color:var(--text); margin:0;">${m.name} ${reqStar}</label>${subHtml}</div>
          <button type="button" class="btn btn-secondary btn-sm" onclick="const c=this.closest('.scout-field').querySelector('canvas');c._strokes=[];c.dataset.marked='false';drawRebuiltField(c);updateConditionalFields('${cid}');">Clear</button>
        </div>
        <div style="background:#0d131d; border:1px solid var(--border); border-radius:8px; padding:0.5rem; display:inline-block; max-width:100%;">
          <canvas class="field-draw-canvas" width="520" height="260" style="display:block; width:100%; max-width:520px; height:auto; border:1px dashed var(--border); cursor:crosshair; touch-action:none;"></canvas>
        </div>
      </div>`;
    }
    return '';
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

// --- Audit Log (D1 Persistent) ---
const auditLog = [];
function renderAuditLog() {
  const el = document.getElementById('audit-log-list');
  if (!el) return;
  el.innerHTML = auditLog.map(a => '<div style="background:var(--surface-2); padding:0.4rem 0.65rem; border-radius:6px; font-size:0.85rem;"><strong>' + a.time + '</strong> — <code>' + a.user + '</code>: ' + a.action + '</div>').join('') || '<span class="muted">No actions logged yet.</span>';
}
function logAudit(action, isSystem) {
  const actor = (isSystem || !currentUserName) ? 'System' : currentUserName;
  auditLog.unshift({ time: new Date().toLocaleTimeString(), user: actor, action });
  renderAuditLog();
  if (isLoggedIn) {
    apiFetch('/api/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor, action, is_system: Boolean(isSystem || !currentUserName) })
    }).catch(() => {});
  }
}
async function loadAuditLog() {
  try {
    const data = await apiFetch('/api/audit');
    if (data && Array.isArray(data.results)) {
      auditLog.length = 0;
      data.results.forEach(r => {
        auditLog.push({ time: formatD1Time(r.created_at), user: r.actor || 'System', action: r.action || '' });
      });
      renderAuditLog();
    }
  } catch (_) {}
}
async function clearAuditLog() {
  if (!confirm('Permanently delete all Admin Audit Log entries from D1?')) return;
  try {
    await apiFetch('/api/audit', { method: 'DELETE' });
    auditLog.length = 0;
    renderAuditLog();
  } catch (_) {}
}

// --- Dark/Light Mode Persistence ---
(function restoreTheme() {
  let savedColor = null, savedMode = null; try { savedColor = localStorage.getItem('frc806_theme_color'); savedMode = localStorage.getItem('frc806_theme_mode'); } catch (_) {}
  if (savedColor) { updateTheme(savedColor, true); }
  if (savedMode) { toggleThemeMode(savedMode, true); }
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
  msg.textContent = '✓ Scouting form changes saved to D1!';
  if (typeof logAudit === 'function') logAudit('Saved Scouting Form Builder changes');
  apiFetch('/api/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scouting_metrics: scoutingMetrics })
  }).catch(() => {});
}


// --- 4. Role-Gated Team Insights (Pit + Match) ---
  const teamInsightsData = {};

  const picklistTeams = [];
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
    const sc = getTeamScoutAvg(team);
    const mc = getTeamMaxClimb(team);
    const scoutAvgText = sc.count
      ? `<strong>${sc.avg.toFixed(2)}</strong> avg scouted score across <strong>${sc.count}</strong> match(es) · Max Climb: <strong>${mc.label}</strong>.`
      : 'No match scouting reports submitted yet for Team ' + team + '.';

    const teamPits = pitEntries.filter(e => String(e.team) === String(team));
    const pitSummaryHtml = teamPits.length
      ? formatDetailsSummary(teamPits[0].details)
      : ('No pit scouting reports submitted yet for Team ' + escHtml(team || '—') + '.');
    const trends = {};
    const pts = (trends[team] || []).map((v, i) => (i * 44 + 10) + ',' + (60 - v * 2.2)).join(' ');
    const trendCard = '<div class="card" style="margin-top:1.25rem;"><h3>📈 Qualification Cycle Trend — Team ' + escHtml(team || '—') + '</h3><svg width="240" height="65" style="background:var(--surface-2); border:1px solid var(--border); border-radius:8px;"><polyline fill="none" stroke="#ffffff" stroke-width="2.5" points="' + pts + '"/></svg><p class="muted" style="font-size:0.82rem; margin-top:0.4rem;">Quals 1 → Quals 6 (Cycles / Match)</p></div>';
    container.innerHTML = `<div class="grid-2">
      <div class="card">
        <h3>📊 Scout-Measured Avg OPR — Team ${escHtml(team || '—')}</h3>
        <p>${scoutAvgText}</p>
      </div>
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.4rem;">
          <h3 style="margin:0;">🌐 TBA Official Data — Team ${escHtml(team || '—')}</h3>
          <button class="btn btn-secondary btn-sm" onclick="loadTBAInsightsForTeam(true)">↻ Refresh TBA</button>
        </div>
        <div id="insights-tba-box" class="muted" style="font-size:0.88rem;">Select an active event to load TBA OPR / DPR / CCWM &amp; COPRs.</div>
      </div>
    </div>
    <div class="grid-2" style="margin-top:1.25rem;">
      <div class="card">
        <h3>🔧 Pit Scouting Summary — Team ${escHtml(team || '—')}</h3>
        <p>${pitSummaryHtml}</p>
      </div>
      <div class="card">
        <h3>📱 Match Scouting Summary — Team ${escHtml(team || '—')}</h3>
        <p>${scoutAvgText}</p>
      </div>
    </div>
    ${trendCard}
    <div class="grid-2" style="margin-top:1.25rem;">
      <div class="card">
        <h3>🎯 Auto-Path Heatmap — Team ${escHtml(team || '—')}</h3>
        <canvas id="insights-heatmap" width="260" height="130" style="width:100%; max-width:300px; border:1px solid var(--border); border-radius:8px;"></canvas>
      </div>
      <div class="card">
        <h3>🏅 Scout Reliability &amp; Outlier Scoring (vs. TBA)</h3>
        <p class="muted" style="font-size:0.88rem;">No scout accuracy data yet. Submit match entries to compare against official TBA scores.</p>
      </div>
    </div>
    <div class="card" style="margin-top:1.25rem;">
      <h3>🏆 Alliance Picklist &amp; Draft Board</h3>
      <div id="picklist">
        ${picklistTeams.length
          ? picklistTeams.map((p, idx) => '<div class="pick-item" style="' + (p.drafted ? 'opacity:0.4; text-decoration:line-through;' : '') + '"><span><strong>#' + (idx+1) + ' — Team ' + p.num + '</strong> (EPA: ' + p.epa + ' | OPR: ' + p.opr + ')</span><button class="btn btn-secondary btn-sm" onclick="toggleDrafted(' + idx + ')">' + (p.drafted ? 'Undo' : 'Drafted') + '</button></div>').join('')
          : '<p class="muted" style="font-size:0.88rem;">No teams in picklist yet. Select an event and submit scouting reports to populate rankings.</p>'}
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
            <select id="sim-r1">${teams.length ? teams.map(t=>'<option value="'+t.num+'">'+t.num+'</option>').join('') : '<option value="">—</option>'}</select>
            <select id="sim-r2">${teams.length ? teams.map(t=>'<option value="'+t.num+'">'+t.num+'</option>').join('') : '<option value="">—</option>'}</select>
            <select id="sim-r3">${teams.length ? teams.map(t=>'<option value="'+t.num+'">'+t.num+'</option>').join('') : '<option value="">—</option>'}</select>
          </div>
        </div>
        <div>
          <label class="muted">Blue Alliance (B1, B2, B3)</label>
          <div style="display:flex; gap:0.4rem;">
            <select id="sim-b1">${teams.length ? teams.map(t=>'<option value="'+t.num+'">'+t.num+'</option>').join('') : '<option value="">—</option>'}</select>
            <select id="sim-b2">${teams.length ? teams.map(t=>'<option value="'+t.num+'">'+t.num+'</option>').join('') : '<option value="">—</option>'}</select>
            <select id="sim-b3">${teams.length ? teams.map(t=>'<option value="'+t.num+'">'+t.num+'</option>').join('') : '<option value="">—</option>'}</select>
          </div>
        </div>
      </div>
      <button class="btn btn-sm" onclick="runAllianceSim()">Simulate Match</button>
      <div id="sim-result" class="muted" style="margin-top:0.75rem;"></div>
    </div>
    <div class="card" style="margin-top:1.25rem;">
      <h3>🤖 Physical Robot Properties (Pit Scouting) — Team ${escHtml(team || '—')}</h3>
      ${(() => {
        if (!teamPits.length) return '<p class="muted" style="font-size:0.88rem;">No pit scouting report submitted yet for Team ' + escHtml(team || '—') + '.</p>';
        const latest = teamPits[0];
        const rows = Object.entries(normalizeDetails(latest.details)).filter(([k, v]) => k !== '_autoStrokes' && v !== '' && v !== null && v !== undefined && !(Array.isArray(v) && !v.length));
        if (!rows.length) return '<p class="muted" style="font-size:0.88rem;">Pit report recorded, but no properties filled in.</p>';
        return '<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:0.5rem; margin-top:0.5rem;">' +
          rows.map(([k, v]) => `<div style="background:var(--surface-2); padding:0.5rem 0.7rem; border-radius:6px; border:1px solid var(--border); font-size:0.85rem;"><div class="muted" style="font-size:0.75rem;">${escHtml(k)}</div><strong>${escHtml(Array.isArray(v) ? v.join(', ') : String(v))}</strong></div>`).join('') +
          `</div><p class="muted" style="font-size:0.76rem; margin-top:0.5rem;">Latest pit report by ${escHtml(latest.scout || 'Scout')}${latest.time ? ' • ' + escHtml(latest.time) : ''}</p>`;
      })()}
    </div>`;
    drawHeatmap(team);
    if (typeof loadTBAInsightsForTeam === 'function') loadTBAInsightsForTeam(false);
  }
  renderInsights();

  // --- Team Leaderboard ---
  let leaderboardSort = { col: 'num', dir: 'asc' };
  function sortLeaderboard(col) {
    if (leaderboardSort.col === col) {
      leaderboardSort.dir = leaderboardSort.dir === 'asc' ? 'desc' : 'asc';
    } else {
      leaderboardSort.col = col;
      leaderboardSort.dir = (col === 'num' || col === 'name') ? 'asc' : 'desc';
    }
    renderLeaderboard();
  }
  function renderLeaderboard() {
    const thead = document.getElementById('leaderboard-thead');
    const tbody = document.getElementById('leaderboard-tbody');
    const statusEl = document.getElementById('leaderboard-status');
    if (!thead || !tbody) return;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    const oprData = tbaStatsCache[ev]?.oprs || {};
    if (ev && !tbaStatsCache[ev]?.oprs && !renderLeaderboard._fetching && typeof loadTBAInsightsForTeam === 'function') {
      renderLeaderboard._fetching = true;
      loadTBAInsightsForTeam(false).finally(() => { renderLeaderboard._fetching = false; renderLeaderboard(); });
    }
    const cols = [
      { key: 'num', label: 'Team #' },
      { key: 'name', label: 'Name' },
      { key: 'scoutAvg', label: 'Scout Avg' },
      { key: 'maxClimb', label: 'Max Climb' },
      { key: 'matches', label: 'Matches' },
      { key: 'pitCount', label: 'Pit Reports' },
      { key: 'tbaOpr', label: 'TBA OPR' },
      { key: 'tbaDpr', label: 'TBA DPR' },
      { key: 'tbaCcwm', label: 'TBA CCWM' }
    ];
    thead.innerHTML = '<tr>' + cols.map(c => {
      const active = leaderboardSort.col === c.key;
      const arrow = active ? (leaderboardSort.dir === 'asc' ? '▲' : '▼') : '⇅';
      return '<th style="text-align:left; padding:0.5rem 0.6rem; border-bottom:1px solid var(--border); white-space:nowrap;">' +
        c.label + ' <button class="btn btn-secondary btn-sm" style="padding:0.1rem 0.35rem; font-size:0.75rem; margin-left:0.2rem;" onclick="sortLeaderboard(\'' + c.key + '\')">' + arrow + '</button></th>';
    }).join('') + '</tr>';

    if (!teams.length) {
      if (statusEl) statusEl.textContent = 'No teams loaded. Select an event in Event Manager.';
      tbody.innerHTML = '<tr><td colspan="' + cols.length + '" class="muted" style="padding:0.75rem;">No teams to display.</td></tr>';
      return;
    }

    const rows = teams.map(t => {
      const sc = getTeamScoutAvg(t.num);
      const mc = getTeamMaxClimb(t.num);
      const pitCount = pitEntries.filter(p => String(p.team) === String(t.num)).length;
      const tk = 'frc' + t.num;
      return {
        num: Number(t.num) || 0,
        name: t.name || '',
        scoutAvg: sc.avg,
        maxClimb: mc.rank >= 0 ? mc.rank : null,
        maxClimbLabel: mc.label,
        matches: sc.count,
        pitCount,
        tbaOpr: typeof oprData.oprs?.[tk] === 'number' ? oprData.oprs[tk] : null,
        tbaDpr: typeof oprData.dprs?.[tk] === 'number' ? oprData.dprs[tk] : null,
        tbaCcwm: typeof oprData.ccwms?.[tk] === 'number' ? oprData.ccwms[tk] : null
      };
    });

    const { col, dir } = leaderboardSort;
    rows.sort((a, b) => {
      const va = a[col], vb = b[col];
      if (va === null && vb === null) return a.num - b.num;
      if (va === null) return 1;
      if (vb === null) return -1;
      if (typeof va === 'string') {
        const cmp = va.localeCompare(vb);
        return dir === 'asc' ? cmp : -cmp;
      }
      return dir === 'asc' ? va - vb : vb - va;
    });

    if (statusEl) {
      statusEl.textContent = rows.length + ' team(s)' + (ev ? ' · Event: ' + ev : '') + (oprData.oprs ? '' : ' · (Load TBA stats in Team Insights for OPR/DPR/CCWM)');
    }
    const fmt = v => v === null ? '<span class="muted">—</span>' : v.toFixed(1);
    tbody.innerHTML = rows.map(r =>
      '<tr style="border-bottom:1px solid var(--border);">' +
      '<td style="padding:0.45rem 0.6rem; font-weight:600;">' + r.num + '</td>' +
      '<td style="padding:0.45rem 0.6rem;">' + r.name + '</td>' +
      '<td style="padding:0.45rem 0.6rem;">' + fmt(r.scoutAvg) + '</td>' +
      '<td style="padding:0.45rem 0.6rem;">' + (r.maxClimb === null ? '<span class="muted">—</span>' : r.maxClimbLabel) + '</td>' +
      '<td style="padding:0.45rem 0.6rem;">' + r.matches + '</td>' +
      '<td style="padding:0.45rem 0.6rem;">' + r.pitCount + '</td>' +
      '<td style="padding:0.45rem 0.6rem;">' + fmt(r.tbaOpr) + '</td>' +
      '<td style="padding:0.45rem 0.6rem;">' + fmt(r.tbaDpr) + '</td>' +
      '<td style="padding:0.45rem 0.6rem;">' + fmt(r.tbaCcwm) + '</td>' +
      '</tr>'
    ).join('');
  }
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
    const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
    if (!activeEvent) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = '⚠️ No active event configured. Select an event in Event Manager first.'; }
      return;
    }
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
    apiFetch('/api/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rows: publishedAssignments.map(r => ({
          time_slot: r.time,
          red1: r.slots[0] || '', red2: r.slots[1] || '', red3: r.slots[2] || '',
          blue1: r.slots[3] || '', blue2: r.slots[4] || '', blue3: r.slots[5] || ''
        }))
      })
    }).catch(() => {});
    updateScoutAssignment();
  }

// --- Alliance Simulator (TBA OPR + Scout Avg) ---
function runAllianceSim() {
  const ev = (document.getElementById('eventChooser')?.value || '').trim();
  const oprMap = tbaStatsCache[ev]?.oprs?.oprs || {};
  const scoreFor = teamNum => {
    if (!teamNum) return 0;
    const tbaVal = oprMap['frc' + teamNum];
    if (typeof tbaVal === 'number' && Number.isFinite(tbaVal)) return tbaVal;
    const sc = getTeamScoutAvg(teamNum);
    return sc.avg !== null ? sc.avg : 0;
  };
  const r = ['sim-r1', 'sim-r2', 'sim-r3'].reduce((s, id) => s + scoreFor(document.getElementById(id)?.value), 0);
  const b = ['sim-b1', 'sim-b2', 'sim-b3'].reduce((s, id) => s + scoreFor(document.getElementById(id)?.value), 0);
  const out = document.getElementById('sim-result');
  if (!out) return;
  if (r === 0 && b === 0) {
    out.textContent = 'No TBA OPR or scouting data available yet for the selected teams.';
    return;
  }
  out.innerHTML =
    '<strong>Red Alliance Est.:</strong> ' + r.toFixed(1) + ' &nbsp;|&nbsp; <strong>Blue Alliance Est.:</strong> ' + b.toFixed(1) +
    ' → <strong>Projected Winner: ' + (r >= b ? 'RED' : 'BLUE') + '</strong>';
}

async function refreshPitDisplay() {
  const mEl = document.getElementById('pd-match');
  const qEl = document.getElementById('pd-queue');
  const aEl = document.getElementById('pd-alliance');
  const pEl = document.getElementById('pd-partners');
  const oEl = document.getElementById('pd-opponents');
  const sEl = document.getElementById('pd-sync');
  const ev = (document.getElementById('eventChooser')?.value || '').trim();
  if (!ev) {
    if (mEl) mEl.textContent = '—';
    if (qEl) qEl.textContent = 'Est. Queue: —';
    if (aEl) aEl.textContent = '—';
    if (pEl) pEl.textContent = 'Partners: —';
    if (oEl) oEl.textContent = '—';
    if (sEl) sEl.textContent = 'No active event selected';
    return;
  }
  try {
    const res = await fetch('/api/nexus?event=' + encodeURIComponent(ev), { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const nexus = await res.json();
    const matches = Array.isArray(nexus.matches) ? nexus.matches : [];
    const next = matches.find(m => m.status !== 'On field' && ((m.redTeams || []).includes('806') || (m.blueTeams || []).includes('806')));
    if (next) {
      const isRed = (next.redTeams || []).includes('806');
      const allianceTeams = isRed ? (next.redTeams || []) : (next.blueTeams || []);
      const oppTeams = isRed ? (next.blueTeams || []) : (next.redTeams || []);
      const pos = allianceTeams.indexOf('806') + 1;
      if (mEl) mEl.textContent = next.label || '—';
      if (qEl) qEl.textContent = 'Status: ' + (next.status || 'Scheduled');
      if (aEl) aEl.textContent = (isRed ? 'RED ' : 'BLUE ') + (pos || '');
      if (pEl) pEl.textContent = 'Partners: ' + allianceTeams.filter(t => t !== '806').join(', ');
      if (oEl) oEl.textContent = oppTeams.join(' • ');
    } else {
      if (mEl) mEl.textContent = '—';
      if (qEl) qEl.textContent = 'No upcoming Team 806 match in Nexus';
      if (aEl) aEl.textContent = '—';
      if (pEl) pEl.textContent = 'Partners: —';
      if (oEl) oEl.textContent = '—';
    }
    if (sEl) sEl.textContent = 'Nexus Sync (' + ev + '): ' + new Date().toLocaleTimeString();
  } catch (_) {
    if (mEl) mEl.textContent = '—';
    if (qEl) qEl.textContent = 'Est. Queue: —';
    if (aEl) aEl.textContent = '—';
    if (pEl) pEl.textContent = 'Partners: —';
    if (oEl) oEl.textContent = '—';
    if (sEl) sEl.textContent = 'Nexus unavailable for ' + ev;
  }
}

setInterval(() => {
  if (!document.hidden && document.getElementById('view-pitdisplay')?.classList.contains('active')) {
    refreshPitDisplay();
  }
}, 30000);


  function toggleDrafted(i) {
    picklistTeams[i].drafted = !picklistTeams[i].drafted;
    renderInsights();
  }

  

  function drawHeatmap(team) {
    const c = document.getElementById('insights-heatmap');
    if (!c) return;
    drawRebuiltField(c);
    const ctx = c.getContext('2d');
    const strokes = teamAutoHistory[String(team)] || [];
    ctx.strokeStyle = 'rgba(249,115,22,0.85)';
    ctx.fillStyle = 'rgba(249,115,22,0.85)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokes.forEach(pts => {
      if (!Array.isArray(pts) || !pts.length) return;
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0][0] * c.width, pts[0][1] * c.height, 4, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(pts[0][0] * c.width, pts[0][1] * c.height);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0] * c.width, pts[i][1] * c.height);
      }
      ctx.stroke();
    });
  }

  async function addTBAEvent() {
    const input = document.getElementById('newEventKeyInput');
    const msg = document.getElementById('addEventMsg');
    const key = (input.value || '').trim().toLowerCase();
    msg.textContent = '';
    if (!key || !/^\d{4}[a-z0-9]+$/.test(key)) {
      msg.textContent = '⚠️ Invalid TBA event key (expected e.g. 2026nytr).';
      return;
    }
    try {
      const res = await fetch('/api/tba?event=' + encodeURIComponent(key));
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!data || data.Error) throw new Error(data?.Error || 'Invalid event');
      const tRes = await fetch('/api/tba?event=' + encodeURIComponent(key) + '&endpoint=teams/simple');
      if (!tRes.ok) throw new Error('Could not load event team list (HTTP ' + tRes.status + ')');
      const tList = await tRes.json();
      if (!Array.isArray(tList) || !tList.some(t => Number(t.team_number) === 806)) {
        msg.style.color = '#f87171';
        msg.textContent = '⚠️ Event "' + key + '" does not include Team 806.';
        return;
      }
      teams.length = 0;
      tList.sort((a, b) => a.team_number - b.team_number).forEach(t => {
        teams.push({ num: String(t.team_number), name: t.nickname || t.name || ('Team ' + t.team_number) });
      });
      if (typeof renderTeams === 'function') renderTeams();
      if (typeof renderInsights === 'function') renderInsights();
      const sel = document.getElementById('eventChooser');
      if (![...sel.options].some(o => o.value === key)) {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = key + (data.name ? ' (' + data.name + ')' : '');
        sel.appendChild(opt);
      }
      sel.value = key;
      input.value = '';
      onEventChange();
      try {
        const nRes = await fetch('/api/nexus?event=' + encodeURIComponent(key));
        if (nRes.ok && typeof refreshPitDisplay === 'function') refreshPitDisplay();
      } catch (_) {}
    } catch (err) {
      msg.textContent = '⚠️ TBA inaccessible (no API key configured or invalid event "' + key + '").';
    }
  }
  async function deleteSelectedEvent() {
    const sel = document.getElementById('eventChooser');
    const msg = document.getElementById('addEventMsg');
    const ev = (sel?.value || '').trim();
    if (!ev) {
      if (msg) { msg.style.color = '#f87171'; msg.textContent = '⚠️ Select an event first to delete.'; }
      return;
    }
    if (!confirm('Permanently delete event "' + ev + '" and ALL of its Match Scouting and Pit Scouting data from D1?')) return;
    try {
      await apiFetch('/api/reset?event=' + encodeURIComponent(ev), { method: 'DELETE' });
      const opt = [...sel.options].find(o => o.value === ev);
      if (opt) opt.remove();
      sel.value = '';
      if (typeof tbaStatsCache !== 'undefined') delete tbaStatsCache[ev];
      if (typeof tbaScheduleCache !== 'undefined') delete tbaScheduleCache[ev];
      await onEventChange();
      if (msg) { msg.style.color = 'var(--green)'; msg.textContent = '✓ Deleted event "' + ev + '" and its D1 scouting data.'; }
    } catch (err) {
      if (msg) { msg.style.color = '#f87171'; msg.textContent = '⚠️ ' + err.message; }
    }
  }
  async function onEventChange(skipSave) {
    const sel = document.getElementById('eventChooser');
    const ev = (sel?.value || '').trim();
    if (ev) localStorage.setItem('frc806_active_event', ev);
    else localStorage.removeItem('frc806_active_event');

    if (!skipSave && sel) {
      const events = [...sel.options].filter(o => o.value).map(o => ({ key: o.value, label: o.textContent }));
      try {
        await apiFetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active_event: ev, events })
        });
      } catch (_) {}
    }

    if (typeof tbaMatchLookup === 'object') {
      Object.keys(tbaMatchLookup).forEach(k => delete tbaMatchLookup[k]);
    }
    if (ev) {
      try {
        const tRes = await fetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=teams/simple', { credentials: 'same-origin' });
        if (tRes.ok) {
          const tList = await tRes.json();
          if (Array.isArray(tList)) {
            teams.length = 0;
            tList.sort((a, b) => a.team_number - b.team_number).forEach(t => {
              teams.push({ num: String(t.team_number), name: t.nickname || t.name || ('Team ' + t.team_number) });
            });
            if (typeof renderTeams === 'function') renderTeams();
          }
        }
      } catch (_) {}
    } else {
      teams.length = 0;
      if (typeof renderTeams === 'function') renderTeams();
    }

    if (typeof loadD1ScoutingData === 'function') await loadD1ScoutingData(ev);
    if (typeof logAudit === 'function') logAudit('Switched active TBA event to ' + (ev || 'none'));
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


  async function undoLastMatch() {
    if (matchEntries.length > 0) {
      const entry = matchEntries.shift();
      if (entry && entry.id) {
        try { await apiFetch('/api/scout?id=' + encodeURIComponent(entry.id), { method: 'DELETE' }); } catch (_) {}
      }
    }
    rebuildTeamAutoHistory();
    renderScoutingData();
    if (typeof renderInsights === 'function') renderInsights();
    if (typeof renderLeaderboard === 'function') renderLeaderboard();
    showFormMsg('match-msg', '↩️ Last match submission undone.', true);
  }
  async function undoLastPit() {
    if (pitEntries.length > 0) {
      const entry = pitEntries.shift();
      if (entry && entry.id) {
        try { await apiFetch('/api/pit?id=' + encodeURIComponent(entry.id), { method: 'DELETE' }); } catch (_) {}
      }
    }
    renderScoutingData();
    renderPitProgress();
    if (typeof renderInsights === 'function') renderInsights();
    if (typeof renderLeaderboard === 'function') renderLeaderboard();
    showFormMsg('pit-msg', '↩️ Last pit submission undone.', true);
  }
  const tbaMatchLookup = {};
  async function importTBASchedule() {
    const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
    if (!activeEvent) {
      showFormMsg('match-msg', '⚠️ No active event configured. Ask an Admin to select an event in Event Manager.', true);
      return;
    }
    const matchInput = document.getElementById('matchNumSelect');
    const pos = document.getElementById('matchPosSelect').value;
    let mKey = matchInput.value.trim().toUpperCase();
    if (!mKey || !pos) {
      showFormMsg('match-msg', '⚠️ Please enter both Match Number and Position to import from TBA.', true);
      return;
    }
    if (/^\d+$/.test(mKey)) mKey = 'Q' + mKey;
    matchInput.value = mKey;

    let row = tbaMatchLookup[mKey];
    if (!row) {
      try {
        const res = await fetch('/api/tba?event=' + encodeURIComponent(activeEvent) + '&endpoint=matches/simple', { credentials: 'same-origin' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const matches = await res.json();
        if (Array.isArray(matches)) {
          matches.forEach(m => {
            const label = m.comp_level === 'qm' ? ('Q' + m.match_number) : (m.comp_level === 'sf' ? ('P' + m.set_number) : ('F' + m.match_number));
            const r = (m.alliances?.red?.team_keys || []).map(k => k.replace(/^frc/, ''));
            const b = (m.alliances?.blue?.team_keys || []).map(k => k.replace(/^frc/, ''));
            tbaMatchLookup[label] = {
              'Red 1': r[0] || '', 'Red 2': r[1] || '', 'Red 3': r[2] || '',
              'Blue 1': b[0] || '', 'Blue 2': b[1] || '', 'Blue 3': b[2] || ''
            };
          });
          row = tbaMatchLookup[mKey];
        }
      } catch (err) {
        showFormMsg('match-msg', '⚠️ Failed to load TBA matches for ' + activeEvent + ': ' + err.message, true);
        return;
      }
    }
    if (!row || !row[pos]) {
      showFormMsg('match-msg', '⚠️ Match ' + mKey + ' (' + pos + ') not found in TBA for ' + activeEvent + '.', true);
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
    const a = document.getElementById('cmp-a')?.value || '';
    const b = document.getElementById('cmp-b')?.value || '';
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    const oprs = tbaStatsCache[ev]?.oprs || {};
    const fmt = v => (typeof v === 'number' && Number.isFinite(v)) ? v.toFixed(2) : '—';
    const cardFor = t => {
      if (!t) return '<div style="background:var(--surface-2); padding:0.75rem; border-radius:8px; border:1px solid var(--border);">Select a team.</div>';
      const sc = getTeamScoutAvg(t);
      const pitCount = pitEntries.filter(e => String(e.team) === String(t)).length;
      const tKey = 'frc' + t;
      return `<div style="background:var(--surface-2); padding:0.75rem; border-radius:8px; border:1px solid var(--border);">
        <strong>Team ${t}</strong>
        <p class="muted" style="font-size:0.85rem; margin-top:0.3rem;">
          Scout Avg: <strong>${sc.avg !== null ? sc.avg.toFixed(2) : '—'}</strong> (${sc.count} match${sc.count === 1 ? '' : 'es'})<br/>
          Pit Reports: <strong>${pitCount}</strong><br/>
          TBA OPR: <strong>${fmt(oprs.oprs?.[tKey])}</strong> | DPR: <strong>${fmt(oprs.dprs?.[tKey])}</strong> | CCWM: <strong>${fmt(oprs.ccwms?.[tKey])}</strong>
        </p>
      </div>`;
    };
    const out = document.getElementById('cmp-out');
    if (out) out.innerHTML = '<div class="grid-2" style="margin-top:0.75rem;">' + cardFor(a) + cardFor(b) + '</div>';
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

// --- Admin Test APIs ---
  async function testAdminApi(kind) {
    const statusEl = document.getElementById('api-test-status');
    const outEl = document.getElementById('api-test-output');
    const ev = (document.getElementById('api-test-event')?.value || '2026nyny').trim();
    let url = '/api/auth';
    if (kind === 'tba') url = '/api/tba?event=' + encodeURIComponent(ev) + '&test=1';
    else if (kind === 'nexus') url = '/api/nexus?event=' + encodeURIComponent(ev) + '&test=1';
    else if (kind === 'd1') url = '/api/d1-stats';

    if (statusEl) { statusEl.textContent = 'Testing ' + kind.toUpperCase() + '...'; statusEl.style.color = ''; }
    if (outEl) outEl.textContent = 'Checking...';

    try {
      const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch (_) {}

      if (kind === 'd1') {
        if (statusEl) {
          statusEl.textContent = `D1 — HTTP ${res.status}`;
          statusEl.style.color = res.ok ? 'var(--green)' : 'var(--red)';
        }
        if (outEl) {
          if (res.ok && data && data.counts) {
            const lines = Object.entries(data.counts).map(([tbl, cnt]) => `${tbl.padEnd(20)} ${cnt} row(s)`);
            outEl.textContent = [
              `Endpoint:          /api/d1-stats`,
              `HTTP Code:         ${res.status}`,
              `API Key / Binding: ✓ DB Binding Connected`,
              '',
              ...lines
            ].join('\n');
          } else {
            outEl.textContent = `Endpoint:          /api/d1-stats\nHTTP Code:         ${res.status}\nAPI Key / Binding: ${res.status === 503 ? '✗ DB Binding Not Configured' : '✗ Error'}\nQuery Status:      ${(data && (data.error || data.Error)) || 'Failed to load table counts'}`;
          }
        }
        return;
      }

      let keyStatus = 'N/A';
      let queryStatus = '';
      if (kind === 'tba' || kind === 'nexus') {
        if (res.status === 500) {
          keyStatus = '✗ Not Configured (missing API key env var)';
          queryStatus = '✗ Skipped';
        } else if (res.status === 401 || res.status === 403) {
          keyStatus = '✗ Invalid / Rejected API Key';
          queryStatus = '✗ Unauthorized';
        } else if (res.status === 404) {
          keyStatus = '✓ Configured & Accepted';
          queryStatus = `○ No data published for "${ev}" yet`;
        } else if (res.ok) {
          keyStatus = '✓ Configured & Accepted';
          queryStatus = `✓ Event "${ev}" data loaded` + (data?.name ? ` (${data.name})` : '');
        } else {
          keyStatus = '✓ Configured';
          queryStatus = '✗ ' + ((data && (data.error || data.Error)) || `HTTP ${res.status}`);
        }
      } else if (kind === 'auth') {
        keyStatus = '✓ Cloudflare Access';
        queryStatus = (data && data.authenticated)
          ? `✓ Signed in as ${data.email} (${data.role})`
          : '✗ Not authenticated';
      } else if (kind === 'd1') {
        keyStatus = res.status === 503 ? '✗ DB Binding Not Configured' : '✓ DB Binding Connected';
        queryStatus = res.ok
          ? `✓ Query succeeded (${Array.isArray(data?.results) ? data.results.length : 0} row(s) for "${ev || 'all'}")`
          : '✗ ' + ((data && (data.error || data.Error)) || `HTTP ${res.status}`);
      }

      if (statusEl) {
        statusEl.textContent = `${kind.toUpperCase()} — HTTP ${res.status}`;
        statusEl.style.color = (res.ok || res.status === 404) ? 'var(--green)' : 'var(--red)';
      }
      if (outEl) {
        outEl.textContent = [
          `Endpoint:          ${url}`,
          `HTTP Code:         ${res.status}`,
          `API Key / Binding: ${keyStatus}`,
          `Query Status:      ${queryStatus}`
        ].join('\n');
      }
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = `✗ Network Error — ${url}`;
        statusEl.style.color = 'var(--red)';
      }
      if (outEl) outEl.textContent = `HTTP Code:         Network Error\nQuery Status:      ${err && err.message ? err.message : 'Unknown error'}`;
    }
  }

  async function deleteAllD1Data() {
    if (!confirm('Permanently delete ALL D1 data for Match Scouting, Pit Scouting, Scouting Schedule, and Team Insights?')) return;
    const statusEl = document.getElementById('api-test-status');
    const outEl = document.getElementById('api-test-output');
    try {
      const data = await apiFetch('/api/reset', { method: 'DELETE' });
      if (typeof matchEntries !== 'undefined') matchEntries.length = 0;
      if (typeof pitEntries !== 'undefined') pitEntries.length = 0;
      if (typeof renderScoutingData === 'function') renderScoutingData();
      if (typeof renderInsights === 'function') renderInsights();
      if (statusEl) { statusEl.textContent = '✓ All D1 data deleted.'; statusEl.style.color = 'var(--green)'; }
      if (outEl) outEl.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      if (statusEl) { statusEl.textContent = '✗ Delete failed'; statusEl.style.color = 'var(--red)'; }
      if (outEl) outEl.textContent = err && err.message ? err.message : 'Unknown error';
    }
  }

  async function loadD1ScoutingData(eventKey) {
    const ev = (eventKey !== undefined ? eventKey : (document.getElementById('eventChooser')?.value || '')).trim();
    matchEntries.length = 0;
    pitEntries.length = 0;
    Object.keys(teamAutoHistory).forEach(k => delete teamAutoHistory[k]);
    if (!ev) {
      if (typeof renderScoutingData === 'function') renderScoutingData();
      if (typeof renderPitProgress === 'function') renderPitProgress();
      if (typeof renderInsights === 'function') renderInsights();
      if (typeof renderLeaderboard === 'function') renderLeaderboard();
      return;
    }
    try {
      const mData = await apiFetch('/api/scout?event=' + encodeURIComponent(ev));
      if (mData && Array.isArray(mData.results)) {
        mData.results.forEach(r => {
          let details = {};
          try { details = normalizeDetails(JSON.parse(r.data_json || '{}')); } catch (_) { details = normalizeDetails(r.data_json); }
          matchEntries.push({
            id: r.id,
            match: r.match_num,
            team: r.team_num,
            pos: r.position,
            scout: r.scout_email || 'Scout',
            time: formatD1Time(r.created_at),
            details
          });
        });
      }
      const pData = await apiFetch('/api/pit?event=' + encodeURIComponent(ev));
      if (pData && Array.isArray(pData.results)) {
        pData.results.forEach(r => {
          let details = {};
          try { details = normalizeDetails(JSON.parse(r.data_json || '{}')); } catch (_) { details = normalizeDetails(r.data_json); }
          pitEntries.push({
            id: r.id,
            team: r.team_num,
            scout: r.scout_email || 'Scout',
            time: formatD1Time(r.created_at),
            details
          });
        });
      }
      rebuildTeamAutoHistory();
      if (typeof renderScoutingData === 'function') renderScoutingData();
      if (typeof renderPitProgress === 'function') renderPitProgress();
      if (typeof renderInsights === 'function') renderInsights();
      if (typeof renderLeaderboard === 'function') renderLeaderboard();
    } catch (_) {}
  }

  async function restoreActiveEvent() {
    const sel = document.getElementById('eventChooser');
    if (!sel) return;
    let activeEv = '';
    try {
      const settings = await apiFetch('/api/settings');
      if (settings && settings.theme_color && typeof updateTheme === 'function') updateTheme(settings.theme_color, true);
      if (settings && settings.theme_mode && typeof toggleThemeMode === 'function') toggleThemeMode(settings.theme_mode, true);
      if (settings && Array.isArray(settings.scouting_metrics) && settings.scouting_metrics.length) {
        scoutingMetrics.length = 0;
        scoutingMetrics.push(...settings.scouting_metrics);
        if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
      }
      if (settings && Array.isArray(settings.events)) {
        settings.events.forEach(evObj => {
          const k = typeof evObj === 'string' ? evObj : evObj.key;
          const lbl = typeof evObj === 'string' ? evObj : (evObj.label || evObj.key);
          if (k && ![...sel.options].some(o => o.value === k)) {
            const opt = document.createElement('option');
            opt.value = k;
            opt.textContent = lbl;
            sel.appendChild(opt);
          }
        });
      }
      if (settings && settings.active_event) activeEv = settings.active_event;
    } catch (_) {}

    if (!activeEv) activeEv = (localStorage.getItem('frc806_active_event') || '').trim();
    if (!activeEv) return;

    if (![...sel.options].some(o => o.value === activeEv)) {
      const opt = document.createElement('option');
      opt.value = activeEv;
      opt.textContent = activeEv;
      sel.appendChild(opt);
    }
    sel.value = activeEv;
    await onEventChange(true);
  }

// --- Admin User Management ---
  let adminUsersSnapshot = [];
  async function loadAdminUsers() {
    const listEl = document.getElementById('admin-users-list');
    const msgEl = document.getElementById('admin-users-msg');
    if (!listEl) return;
    if (msgEl) msgEl.textContent = 'Loading users from D1...';
    try {
      const data = await apiFetch('/api/users');
      const users = Array.isArray(data?.users) ? data.users : [];
      adminUsersSnapshot = users.map(u => ({ email: u.email, name: (u.name || '').trim(), role: u.role || 'scout' }));
      if (msgEl) msgEl.textContent = users.length + ' user(s) in D1.';
      if (!users.length) {
        listEl.innerHTML = '<p class="muted" style="font-size:0.85rem;">No users yet. Add an email above or wait for team members to sign in.</p>';
        return;
      }
      listEl.innerHTML = users.map((u, idx) => `
        <div style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center; background:var(--surface-2); padding:0.55rem 0.75rem; border-radius:8px; border:1px solid var(--border);">
          <strong style="min-width:200px; font-size:0.85rem;">${u.email}</strong>
          <input type="text" id="usr-name-${idx}" value="${(u.name || '').replace(/"/g, '&quot;')}" style="width:150px; margin:0; padding:0.3rem 0.5rem; font-size:0.85rem;" />
          <select id="usr-role-${idx}" style="width:auto; margin:0; padding:0.3rem 0.5rem; font-size:0.85rem;">
            <option value="scout" ${u.role === 'scout' ? 'selected' : ''}>Scout</option>
            <option value="scouting_lead" ${u.role === 'scouting_lead' ? 'selected' : ''}>Scouting Lead</option>
            <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
          </select>
          <button class="btn btn-secondary btn-sm" onclick="deleteAdminUser('${u.email.replace(/'/g, "\\'")}')">Remove</button>
        </div>
      `).join('');
    } catch (err) {
      if (msgEl) msgEl.textContent = '⚠️ ' + (err && err.message ? err.message : 'Failed to load users.');
    }
  }

  async function saveAllAdminUsers() {
    const changed = [];
    for (let idx = 0; idx < adminUsersSnapshot.length; idx++) {
      const orig = adminUsersSnapshot[idx];
      const name = (document.getElementById('usr-name-' + idx)?.value || '').trim();
      const role = document.getElementById('usr-role-' + idx)?.value || 'scout';
      if (name !== orig.name || role !== orig.role) {
        changed.push({ email: orig.email, name, role });
      }
    }
    if (!changed.length) {
      showFormMsg('admin-users-banner', 'No unsaved user changes.', false);
      return;
    }
    const updatedLabels = [];
    try {
      for (const u of changed) {
        await apiFetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(u)
        });
        updatedLabels.push(u.name ? u.name + ' (' + u.email + ')' : u.email);
      }
      showFormMsg('admin-users-banner', '✓ Updated ' + updatedLabels.length + ' user(s): <strong>' + updatedLabels.join(', ') + '</strong>', false);
      loadAdminUsers();
    } catch (err) {
      showFormMsg('admin-users-banner', '⚠️ Failed while saving: ' + err.message, true);
    }
  }

  async function addAdminUserFromForm() {
    const emailEl = document.getElementById('new-user-email');
    const nameEl = document.getElementById('new-user-name');
    const role = document.getElementById('new-user-role')?.value || 'scout';
    const email = (emailEl?.value || '').trim().toLowerCase();
    const name = (nameEl?.value || '').trim();
    const msgEl = document.getElementById('admin-users-msg');
    if (!email || !email.includes('@')) {
      if (msgEl) msgEl.textContent = '⚠️ Enter a valid email address.';
      return;
    }
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name, role })
      });
      if (emailEl) emailEl.value = '';
      if (nameEl) nameEl.value = '';
      if (msgEl) msgEl.textContent = '✓ Saved ' + email;
      loadAdminUsers();
    } catch (err) {
      if (msgEl) msgEl.textContent = '⚠️ ' + err.message;
    }
  }

  async function importUsersCSV(inputEl) {
    const file = inputEl?.files?.[0];
    const msgEl = document.getElementById('admin-users-msg');
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      let imported = 0, skipped = 0;
      for (let i = 0; i < lines.length; i++) {
        const parts = lines[i].split(',').map(s => s.trim().replace(/^["']|["']$/g, ''));
        const email = (parts[0] || '').toLowerCase();
        const name = (parts[1] || '').trim();
        if (i === 0 && email === 'email') continue;
        if (!email || !email.includes('@')) { skipped++; continue; }
        const existing = adminUsersSnapshot.find(u => u.email.toLowerCase() === email);
        const role = existing ? existing.role : 'scout';
        await apiFetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, name, role })
        });
        imported++;
      }
      if (msgEl) msgEl.textContent = '✓ Imported ' + imported + ' user(s)' + (skipped ? ' (' + skipped + ' skipped)' : '') + '.';
      loadAdminUsers();
    } catch (err) {
      if (msgEl) msgEl.textContent = '⚠️ CSV import failed: ' + err.message;
    } finally {
      inputEl.value = '';
    }
  }

  async function deleteAdminUser(email) {
    if (!confirm('Remove ' + email + ' from D1 team_users?')) return;
    const msgEl = document.getElementById('admin-users-msg');
    try {
      await apiFetch('/api/users?email=' + encodeURIComponent(email), { method: 'DELETE' });
      if (msgEl) msgEl.textContent = '✓ Removed ' + email;
      loadAdminUsers();
    } catch (err) {
      if (msgEl) msgEl.textContent = '⚠️ ' + err.message;
    }
  }

  async function prefillSchedulerScouts() {
    const el = document.getElementById('sched-scouts');
    if (!el || el.value.trim()) return;
    try {
      const data = await apiFetch('/api/users');
      const names = (Array.isArray(data?.users) ? data.users : [])
        .filter(u => u.role === 'scout')
        .map(u => (u.name || (u.email ? u.email.split('@')[0] : '')).trim())
        .filter(Boolean);
      if (names.length) el.value = names.join(', ');
    } catch (_) {}
  }

  async function loadPublishedSchedule() {
    const container = document.getElementById('published-schedule-container');
    if (!container) return;
    try {
      const data = await apiFetch('/api/schedule');
      const rows = Array.isArray(data?.results) ? data.results : [];
      if (!rows.length) return;
      publishedAssignments = rows.map(r => ({
        time: r.time_slot,
        slots: [r.red1, r.red2, r.red3, r.blue1, r.blue2, r.blue3]
      }));
      container.innerHTML = `<div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse; font-size:0.85rem;">
        <thead><tr style="border-bottom:1px solid var(--border); text-align:left;">
          <th style="padding:0.45rem;">Time</th>
          <th style="padding:0.45rem; color:var(--red);">Red 1</th>
          <th style="padding:0.45rem; color:var(--red);">Red 2</th>
          <th style="padding:0.45rem; color:var(--red);">Red 3</th>
          <th style="padding:0.45rem; color:var(--accent);">Blue 1</th>
          <th style="padding:0.45rem; color:var(--accent);">Blue 2</th>
          <th style="padding:0.45rem; color:var(--accent);">Blue 3</th>
        </tr></thead>
        <tbody>${rows.map(r => `<tr style="border-bottom:1px solid var(--border);">
          <td style="padding:0.45rem;">${r.time_slot}</td>
          <td style="padding:0.45rem;"><strong>${r.red1 || '—'}</strong></td>
          <td style="padding:0.45rem;"><strong>${r.red2 || '—'}</strong></td>
          <td style="padding:0.45rem;"><strong>${r.red3 || '—'}</strong></td>
          <td style="padding:0.45rem;"><strong>${r.blue1 || '—'}</strong></td>
          <td style="padding:0.45rem;"><strong>${r.blue2 || '—'}</strong></td>
          <td style="padding:0.45rem;"><strong>${r.blue3 || '—'}</strong></td>
        </tr>`).join('')}</tbody>
      </table></div>`;
      if (typeof updateScoutAssignment === 'function') updateScoutAssignment();
    } catch (_) {}
  }

// --- Persistent Offline Queue & Sync ---
  function getOfflineQueue() {
    try { return JSON.parse(localStorage.getItem('frc806_offline_queue') || '[]'); } catch (_) { return []; }
  }
  function saveOfflineQueue(q) {
    try { localStorage.setItem('frc806_offline_queue', JSON.stringify(q)); } catch (_) {}
    pendingQueue = q.length;
    setQueueBadges(pendingQueue > 0 ? `Offline Queue: ${pendingQueue}` : 'Online', pendingQueue > 0 ? 'badge badge-warn' : 'badge badge-ok');
  }
  function enqueueOfflineItem(url, body) {
    const q = getOfflineQueue();
    q.push({ url, body });
    saveOfflineQueue(q);
  }
  async function syncOfflineQueue() {
    const q = getOfflineQueue();
    if (!q.length) return;
    const remaining = [];
    let syncedMatches = 0;
    let syncedPits = 0;
    const syncedTeams = [];
    for (const item of q) {
      try {
        await apiFetch(item.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item.body)
        });
        if (item.url === '/api/scout') syncedMatches++;
        else if (item.url === '/api/pit') syncedPits++;
        if (item.body && item.body.team_num) syncedTeams.push('Team ' + item.body.team_num);
      } catch (_) {
        remaining.push(item);
      }
    }
    saveOfflineQueue(remaining);
    const totalSynced = syncedMatches + syncedPits;
    if (totalSynced > 0) {
      const parts = [];
      if (syncedMatches) parts.push(`${syncedMatches} match report(s)`);
      if (syncedPits) parts.push(`${syncedPits} pit report(s)`);
      const teamSummary = syncedTeams.length ? ` (${[...new Set(syncedTeams)].join(', ')})` : '';
      const msg = `✓ Back online! Synced ${parts.join(' & ')} to D1${teamSummary}.`;
      showSyncNotification(msg);
      if (typeof loadD1ScoutingData === 'function') loadD1ScoutingData();
    }
  }

  function setQueueBadges(label, cls) {
    ['queue-badge', 'pit-queue-badge'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.textContent = label; el.className = cls; }
    });
  }

  function showSyncNotification(message) {
    showBanner(message, false);
  }

  function updateNetworkStatus(offline) {
    isOffline = Boolean(offline);
    const qLen = getOfflineQueue().length;
    const label = isOffline
      ? (qLen > 0 ? `Offline (Queued: ${qLen})` : 'Offline')
      : (qLen > 0 ? `Syncing: ${qLen}` : 'Online');
    setQueueBadges(label, (isOffline || qLen > 0) ? 'badge badge-warn' : 'badge badge-ok');
  }

  window.addEventListener('offline', () => {
    updateNetworkStatus(true);
  });
  window.addEventListener('online', () => {
    updateNetworkStatus(false);
    if (isLoggedIn) syncOfflineQueue();
  });
  document.addEventListener('DOMContentLoaded', () => {
    updateNetworkStatus(!navigator.onLine);
  });

// --- Cached TBA OPR / DPR / CCWM / COPRs for Team Insights (5-minute cache) ---
  const tbaStatsCache = {};
  const TBA_CACHE_TTL_MS = 5 * 60 * 1000;

  async function loadTBAInsightsForTeam(forceRefresh) {
    const box = document.getElementById('insights-tba-box');
    const team = (document.getElementById('insightsTeamSelect')?.value || '').trim();
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!box) return;
    if (!ev) {
      const msg = 'No active event configured. Select an event in Event Manager first.';
      box.innerHTML = forceRefresh ? `<span style="color:var(--red); font-weight:600;">⚠️ ${msg}</span>` : msg;
      if (forceRefresh) showGlobalError(msg);
      return;
    }
    if (!team) {
      const msg = 'Select a team to view TBA official stats.';
      box.innerHTML = forceRefresh ? `<span style="color:var(--red); font-weight:600;">⚠️ ${msg}</span>` : msg;
      return;
    }

    const cached = tbaStatsCache[ev];
    const isFresh = cached && (Date.now() - cached.fetchedAt) < TBA_CACHE_TTL_MS;
    if (!isFresh || forceRefresh) {
      box.textContent = 'Loading TBA stats...';
      try {
        const [oprsRes, coprsRes] = await Promise.all([
          fetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=oprs', { credentials: 'same-origin' }),
          fetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=coprs', { credentials: 'same-origin' })
        ]);
        const oprs = oprsRes.ok ? await oprsRes.json() : null;
        const coprs = coprsRes.ok ? await coprsRes.json() : null;
        tbaStatsCache[ev] = { oprs, coprs, fetchedAt: Date.now() };
      } catch (err) {
        box.textContent = '⚠️ Unable to load TBA stats: ' + (err && err.message ? err.message : 'Network error');
        return;
      }
    }

    const entry = tbaStatsCache[ev];
    const tKey = 'frc' + team;
    const opr = entry?.oprs?.oprs?.[tKey];
    const dpr = entry?.oprs?.dprs?.[tKey];
    const ccwm = entry?.oprs?.ccwms?.[tKey];
    const coprs = entry?.coprs || {};
    const fmt = v => (typeof v === 'number' && Number.isFinite(v)) ? v.toFixed(2) : '—';
    const coprKeys = ['Hub Auto Fuel Count', 'Hub Teleop Fuel Count', 'Hub Endgame Fuel Count', 'totalTowerPoints', 'rp'];
    const coprItems = coprKeys
      .filter(k => coprs[k] && typeof coprs[k][tKey] === 'number')
      .map(k => `<span class="badge">${k}: ${fmt(coprs[k][tKey])}</span>`)
      .join(' ');

    if (opr === undefined && dpr === undefined && !coprItems) {
      box.textContent = `No TBA OPR/COPR data published yet for Team ${team} at ${ev}.`;
      return;
    }
    const syncedAt = new Date(entry.fetchedAt).toLocaleTimeString();
    box.innerHTML = `<div style="display:flex; gap:0.75rem; flex-wrap:wrap; margin-bottom:0.45rem;">
      <span><strong>OPR:</strong> ${fmt(opr)}</span>
      <span><strong>DPR:</strong> ${fmt(dpr)}</span>
      <span><strong>CCWM:</strong> ${fmt(ccwm)}</span>
    </div>
    ${coprItems ? `<div style="display:flex; gap:0.35rem; flex-wrap:wrap; margin-bottom:0.35rem;">${coprItems}</div>` : ''}
    <div class="muted" style="font-size:0.76rem;">Cached for 5 mins • Last synced: ${syncedAt}</div>`;
  }

// --- Register Service Worker for Offline App Shell ---
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

// --- Export Scouting Data to CSV ---
  function exportScoutingCSV() {
    const ev = (document.getElementById('eventChooser')?.value || 'all').trim();
    const isPit = document.getElementById('data-pit-panel')?.style.display !== 'none';
    const rows = isPit ? pitEntries : matchEntries;
    if (!rows.length) {
      showGlobalError('No ' + (isPit ? 'pit' : 'match') + ' entries to export.');
      return;
    }
    const normRows = rows.map(r => ({ row: r, details: normalizeDetails(r.details) }));
    const keys = Array.from(new Set(normRows.flatMap(x => Object.keys(x.details).filter(k => k !== '_autoStrokes'))));
    const headers = isPit ? ['Team', 'Scout', 'Time', ...keys] : ['Match', 'Team', 'Position', 'Scout', 'Time', ...keys];
    const escCsv = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [headers.map(escCsv).join(',')];
    normRows.forEach(({ row: r, details }) => {
      const base = isPit ? [r.team, r.scout, r.time] : [r.match, r.team, r.pos, r.scout, r.time];
      const vals = keys.map(k => {
        const v = details[k] ?? '';
        return Array.isArray(v) ? v.join('; ') : v;
      });
      lines.push([...base, ...vals].map(escCsv).join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `frc806_${ev}_${isPit ? 'pit' : 'match'}.csv`;
    a.click();
  }
