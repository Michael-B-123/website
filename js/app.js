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
  function downloadBlob(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() =>URL.revokeObjectURL(url), 1000);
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
      trimmed.split(' | ').forEach(part =>{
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
    Object.keys(teamAutoHistory).forEach(k =>delete teamAutoHistory[k]);
    matchEntries.forEach(e =>{
      const d = normalizeDetails(e.details);
      if (Array.isArray(d._autoStrokes) && d._autoStrokes.length) {
        const key = String(e.team);
        const pos = String(e.pos || '').trim().toLowerCase();
        const side = pos.startsWith('red') ? 'red' : (pos.startsWith('blue') ? 'blue' : null);
        if (!teamAutoHistory[key]) teamAutoHistory[key] = [];
        d._autoStrokes.forEach(pts =>{
          if (Array.isArray(pts) && pts.length) teamAutoHistory[key].push({ pts, side });
        });
      }
    });
  }
  function isPracticeMatch(matchStr) {
    return String(matchStr || '').trim().toUpperCase().startsWith('PR');
  }
  function getTeamOfficialMatches(teamNum) {
    return matchEntries.filter(e => String(e.team) === String(teamNum) && !isPracticeMatch(e.match));
  }
  function getTeamScoutStats(teamNum) {
    const rows = getTeamOfficialMatches(teamNum);
    if (!rows.length) return { count: 0, avg: null, stdDev: null, autoAvg: null, teleAvg: null, trend: null, trendDelta: 0, series: [] };
    const sorted = [...rows].sort((a, b) => matchSortKey(a.match) - matchSortKey(b.match));
    const climbPts = { 'Level 1': 10, 'Level 2': 20, 'Level 3': 30 };
    const scores = [], autos = [], teles = [], series = [];
    sorted.forEach((m, idx) =>{
      const d = normalizeDetails(m.details);
      const autoBalls = Math.max(0, Number(d['Balls in auton']) || 0);
      const teleBalls = Math.max(0, Number(d['Balls in teleop']) || 0);
      const autoClimb = d['Auto Climb'] === 'Level 1' ? 15 : 0;
      const endClimb = climbPts[d['Endgame Climb']] || 0;
      const a = autoBalls + autoClimb;
      const t = teleBalls + endClimb;
      const tot = a + t;
      autos.push(a);
      teles.push(t);
      scores.push(tot);
      series.push({ match: String(m.match || `#${idx + 1}`), auto: a, tele: t, total: tot, hadProblem: d['Had problems?'] === 'Yes' });
    });
    const avg = scores.reduce((s, v) =>s + v, 0) / scores.length;
    const autoAvg = autos.reduce((s, v) =>s + v, 0) / autos.length;
    const teleAvg = teles.reduce((s, v) =>s + v, 0) / teles.length;
    const variance = scores.reduce((s, v) =>s + (v - avg) ** 2, 0) / scores.length;
    const stdDev = Math.sqrt(variance);
    let trend = null, trendDelta = 0;
    if (scores.length >= 3) {
      const recent = scores.slice(-3);
      const recentAvg = (recent[0] + recent[1] + recent[2]) / 3;
      trendDelta = recentAvg - avg;
      trend = trendDelta >2 ? 'up' : (trendDelta < -2 ? 'down' : 'flat');
    }
    return { count: sorted.length, avg, stdDev, autoAvg, teleAvg, trend, trendDelta, series };
  }
  function getTeamScoutAvg(teamNum) {
    const st = getTeamScoutStats(teamNum);
    return { count: st.count, avg: st.avg };
  }
  function getTeamMaxClimb(teamNum) {
    const rows = getTeamOfficialMatches(teamNum);
    const ranks = { 'None': 0, 'Level 1': 1, 'Level 2': 2, 'Level 3': 3 };
    const labels = ['None', 'Level 1', 'Level 2', 'Level 3'];
    let best = -1;
    rows.forEach(m =>{
      const d = normalizeDetails(m.details);
      const rEnd = ranks[d['Endgame Climb']];
      const rAuto = ranks[d['Auto Climb']];
      if (Number.isFinite(rEnd) && rEnd > best) best = rEnd;
      if (Number.isFinite(rAuto) && rAuto > best) best = rAuto;
    });
    return best >= 0 ? { rank: best, label: labels[best] } : { rank: -1, label: '—' };
  }
  function matchSortKey(matchStr) {
    const s = String(matchStr || '').trim().toUpperCase();
    const tier = s.startsWith('PR') ? 0
      : (s.startsWith('QM') || /^Q\d/.test(s)) ? 1
      : s.startsWith('EF') ? 2
      : s.startsWith('QF') ? 3
      : (s.startsWith('SF') || /^P\d/.test(s)) ? 4
      : s.startsWith('F') ? 5
      : 1;
    const pair = s.match(/(\d+)\s*[-_]\s*(\d+)/);
    const rawNum = parseInt(s.replace(/\D/g, ''), 10) || 0;
    const num = pair
      ? (parseInt(pair[1], 10) * 100 + parseInt(pair[2], 10))
      : (/^P\d/.test(s) ? (rawNum * 100 + 1) : rawNum);
    return tier * 100000 + num;
  }
  function getTeamReliability(teamNum) {
    const rows = getTeamOfficialMatches(teamNum);
    if (!rows.length) return null;
    const sorted = [...rows].sort((a, b) => matchSortKey(a.match) - matchSortKey(b.match));
    let okW = 0, totW = 0;
    sorted.forEach((m, idx) =>{
      const w = idx >= sorted.length - 4 ? 2 : 1;
      totW += w;
      if (normalizeDetails(m.details)['Had problems?'] !== 'Yes') okW += w;
    });
    return totW ? (okW / totW) * 100 : null;
  }
  function getTeamDriverSkill(teamNum) {
    const vals = getTeamOfficialMatches(teamNum)
      .map(m =>Number(normalizeDetails(m.details)['Driver effectiveness']))
      .filter(v =>Number.isFinite(v) && v >0);
    if (!vals.length) return null;
    return vals.reduce((a, b) =>a + b, 0) / vals.length;
  }
  function getTeamSpeedAvg(teamNum) {
    const legacy = { 'Very fast': 5, 'Fast': 4, 'Average': 3, 'Slow': 2, 'Very Slow': 1 };
    const vals = getTeamOfficialMatches(teamNum)
      .map(m =>{
        const raw = normalizeDetails(m.details)['Speed'];
        if (typeof raw === 'string' && legacy[raw] !== undefined) return legacy[raw];
        return Number(raw);
      })
      .filter(v =>Number.isFinite(v) && v >0);
    if (!vals.length) return null;
    return vals.reduce((a, b) =>a + b, 0) / vals.length;
  }
  function getTeamDerivedOpr(teamNum, oprVal, ev) {
    const sc = getTeamScoutAvg(teamNum);
    const activeEv = ev || (document.getElementById('eventChooser')?.value || '').trim();
    const sbEpa = tbaStatsCache[activeEv]?.statbotics?.[String(teamNum)]?.total;
    const extVal = (oprVal !== null && Number.isFinite(oprVal)) ? oprVal : (Number.isFinite(sbEpa) ? sbEpa : null);
    if (extVal === null) return sc.avg;
    if (sc.avg === null) return extVal;
    const officialMatches = matchEntries.filter(e =>String(e.team) === String(teamNum) && !String(e.match || '').trim().toUpperCase().startsWith('PR')).length;
    const w = Math.min(0.5, officialMatches / 6);
    return (1 - w) * sc.avg + w * extVal;
  }
  function getTeamDerivedSplit(teamNum, ev) {
    const st = getTeamScoutStats(teamNum);
    const activeEv = ev || (document.getElementById('eventChooser')?.value || '').trim();
    const coprs = tbaStatsCache[activeEv]?.coprs || {};
    const sb = tbaStatsCache[activeEv]?.statbotics?.[String(teamNum)] || null;
    const tk = 'frc' + teamNum;
    const autoFuel = coprs['Hub Auto Fuel Count']?.[tk];
    const autoTower = coprs['autoTowerPoints']?.[tk];
    const teleFuel = coprs['Hub Teleop Fuel Count']?.[tk];
    const endFuel = coprs['Hub Endgame Fuel Count']?.[tk];
    const endTower = coprs['endgameTowerPoints']?.[tk];
    const totTower = coprs['totalTowerPoints']?.[tk];
    const coprAuto = Number.isFinite(autoFuel)
      ? autoFuel + (Number.isFinite(autoTower) ? autoTower : 0)
      : null;
    const coprTele = Number.isFinite(teleFuel)
      ? teleFuel +
        (Number.isFinite(endFuel) ? endFuel : 0) +
        (Number.isFinite(endTower)
          ? endTower
          : (!Number.isFinite(autoTower) && Number.isFinite(totTower) ? totTower : 0))
      : null;
    const extAuto = coprAuto !== null ? coprAuto : (Number.isFinite(sb?.auto) ? sb.auto : null);
    const extTele = coprTele !== null ? coprTele : (Number.isFinite(sb?.teleop) ? sb.teleop + (Number.isFinite(sb?.endgame) ? sb.endgame : 0) : null);
    const officialMatches = matchEntries.filter(e =>String(e.team) === String(teamNum) && !String(e.match || '').trim().toUpperCase().startsWith('PR')).length;
    const w = Math.min(0.5, officialMatches / 6);
    const fuse = (scVal, extVal) =>{
      if (extVal === null || !Number.isFinite(extVal)) return scVal;
      if (scVal === null) return extVal;
      return (1 - w) * scVal + w * extVal;
    };
    return { auto: fuse(st.autoAvg, extAuto), tele: fuse(st.teleAvg, extTele) };
  }
  function getMedianEventDpr(ev) {
    const activeEv = ev || (document.getElementById('eventChooser')?.value || '').trim();
    const dprs = Object.values(tbaStatsCache[activeEv]?.oprs?.dprs || {}).filter(v =>typeof v === 'number' && Number.isFinite(v)).sort((a, b) =>a - b);
    if (!dprs.length) return null;
    const mid = Math.floor(dprs.length / 2);
    return dprs.length % 2 !== 0 ? dprs[mid] : (dprs[mid - 1] + dprs[mid]) / 2;
  }
  function getTeamDefenseScore(teamNum, ev) {
    const activeEv = ev || (document.getElementById('eventChooser')?.value || '').trim();
    const dpr = tbaStatsCache[activeEv]?.oprs?.dprs?.['frc' + teamNum];
    if (typeof dpr !== 'number' || !Number.isFinite(dpr)) return null;
    const med = getMedianEventDpr(activeEv);
    return med !== null ? (dpr - med) : null;
  }
  function getPitMatchMismatches(teamNum) {
    const pits = pitEntries.filter(e =>String(e.team) === String(teamNum));
    const matches = getTeamOfficialMatches(teamNum);
    if (!matches.length) return [];
    const flags = [];

    const shooterTypes = new Set();
    const drivetrainTypes = new Set();
    matches.forEach(m =>{
      const d = normalizeDetails(m.details);
      if (d['Shooter type']) shooterTypes.add(String(d['Shooter type']));
      if (d['Drivetrain Type']) drivetrainTypes.add(String(d['Drivetrain Type']));
    });
    if (shooterTypes.size >1) {
      flags.push(`Shooter type differs across matches: ${[...shooterTypes].join(', ')}`);
    }
    if (drivetrainTypes.size >1) {
      flags.push(`Drivetrain Type differs across matches: ${[...drivetrainTypes].join(', ')}`);
    }

    if (pits.length) {
      const pitD = normalizeDetails(pits[0].details);
      if (pitD['Shooter type'] && shooterTypes.size && [...shooterTypes].some(s =>s !== String(pitD['Shooter type']))) {
        flags.push(`Pit lists Shooter type "${pitD['Shooter type']}", but matches have ${[...shooterTypes].join(', ')}`);
      }
      if (pitD['Drivetrain Type'] && drivetrainTypes.size && [...drivetrainTypes].some(dt =>dt !== String(pitD['Drivetrain Type']))) {
        flags.push(`Pit lists Drivetrain Type "${pitD['Drivetrain Type']}", but matches have ${[...drivetrainTypes].join(', ')}`);
      }
      if (matches.length >= 2) {
        const capRaw = pitD['Scoring Capabilities'];
        const canScoreField = String(pitD['Can Score?'] || '').trim().toLowerCase();
        const canShoot = canScoreField !== 'no' && (Array.isArray(capRaw) ? capRaw.includes('Shooting') : String(capRaw || '') === 'Shooting');
        const cantShoot = canScoreField === 'no' || (Array.isArray(capRaw) ? (capRaw.includes('None') && !canShoot) : String(capRaw || '') === 'None');
        const totalBalls = matches.reduce((s, m) =>{
          const d = normalizeDetails(m.details);
          return s + (Number(d['Balls in auton']) || 0) + (Number(d['Balls in teleop']) || 0);
        }, 0);
        if (canShoot && totalBalls === 0) {
          flags.push('Pit lists Shooting capability, but 0 balls scored across ' + matches.length + ' matches');
        }
        if (cantShoot && totalBalls >0) {
          flags.push('Pit lists no Shooting capability (None), but ' + totalBalls + ' balls scored across ' + matches.length + ' matches');
        }
        if (canShoot && shooterTypes.size === 1 && shooterTypes.has('No shooter')) {
          flags.push('Pit lists Shooting capability, but match scouting lists "No shooter"');
        }
        const bps = Number(pitD['Est. Balls Per Second (BPS)']);
        if (Number.isFinite(bps) && bps >0) {
          const avgTeleBalls = matches.reduce((s, m) =>s + (Number(normalizeDetails(m.details)['Balls in teleop']) || 0), 0) / matches.length;
          if (bps >= 3 && avgTeleBalls < 8) {
            flags.push(`Pit lists ${bps} BPS, but avg teleop balls is ${avgTeleBalls.toFixed(1)} across ${matches.length} matches`);
          } else if (bps <= 1 && avgTeleBalls >25) {
            flags.push(`Pit lists ${bps} BPS, but avg teleop balls is ${avgTeleBalls.toFixed(1)} across ${matches.length} matches`);
          }
        }
      }
    }
    return flags;
  }
  const tbaStatsCache = {};
  const tbaCacheMeta = {};
  const TBA_CACHE_TTL_MS = 5 * 60 * 1000;
  function isTbaCacheFresh(ts) {
    return Number.isFinite(ts) && (Date.now() - ts) < TBA_CACHE_TTL_MS;
  }
  function isStatsCacheFresh(entry) {
    if (!entry) return false;
    return entry.retryAt ? Date.now() < entry.retryAt : isTbaCacheFresh(entry.fetchedAt);
  }
  function lsGetJson(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }
  function lsSetJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }
  function lsRemove(key) {
    try { localStorage.removeItem(key); } catch (_) {}
  }
  function saveScoutingEventCache(ev) {
    if (!ev || simMode) return;
    lsSetJson('frc806_cache_scout_' + ev, matchEntries);
    lsSetJson('frc806_cache_pit_' + ev, pitEntries);
  }
  function clearAllScoutingEventCaches() {
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('frc806_cache_scout_') || k.startsWith('frc806_cache_pit_') || k === 'frc806_cache_schedule')) {
          toRemove.push(k);
        }
      }
      toRemove.forEach(k => localStorage.removeItem(k));
    } catch (_) {}
  }
  function parseD1UtcMs(ts) {
    const s = String(ts || '');
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
      const ms = Date.parse(s.replace(' ', 'T') + 'Z');
      return Number.isFinite(ms) ? ms : NaN;
    }
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : NaN;
  }
  window.addEventListener('error', (event) =>{
    if (!event || !event.message) return;
    if (/^Script error\.?$/i.test(event.message) && !event.lineno && !event.filename) return;
    showGlobalError(event.message);
  });
  window.addEventListener('unhandledrejection', (event) =>{
    const reason = event && event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason || 'Unhandled network or script error');
    showGlobalError(msg);
  });

  let simMode = false;

  async function apiFetch(url, options = {}) {
    const { silent = false, ...fetchOpts } = options;
    const method = String(fetchOpts.method || 'GET').toUpperCase();
    if (simMode && method !== 'GET') {
      const simErr = new Error('Disabled in Simulation Mode — exit Sim Mode to save to D1.');
      if (!silent) showGlobalError(simErr.message);
      throw simErr;
    }
    const ctrl = !fetchOpts.signal ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() =>ctrl.abort(), 15000) : null;
    let res;
    try {
      const cacheOpt = (method === 'GET' && fetchOpts.cache === undefined) ? { cache: 'no-store' } : {};
      res = await fetch(url, { credentials: 'same-origin', ...cacheOpt, ...fetchOpts, ...(ctrl ? { signal: ctrl.signal } : {}) });
    } catch (err) {
      if (timer) clearTimeout(timer);
      const isTimeout = err && err.name === 'AbortError';
      const msg = isTimeout
        ? `Request to ${url} timed out after 15s`
        : 'Network error reaching ' + url + ': ' + (err && err.message ? err.message : 'Offline or blocked');
      if (!silent) showGlobalError(msg);
      const netErr = new Error(msg);
      netErr.isNetworkError = true;
      throw netErr;
    }
    if (timer) clearTimeout(timer);
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      data = null;
    }
    if (!res.ok) {
      const msg = (data && (data.error || data.Error || data.message)) || ('Request failed (HTTP ' + res.status + ')');
      if (!silent) showGlobalError(msg);
      const httpErr = new Error(msg);
      httpErr.status = res.status;
      throw httpErr;
    }
    if (data && data.ok === false) {
      const msg = data.error || data.Error || 'API returned an error.';
      if (!silent) showGlobalError(msg);
      const apiErr = new Error(msg);
      apiErr.status = res.status;
      throw apiErr;
    }
    return data;
  }

// --- Navigation & Cloudflare Access Auth ---
  let isLoggedIn = false;
  let currentUserName = '';
  let currentUserEmail = '';
  let currentUserRole = 'guest';

  function toggleNavGroup(btn, e) {
    if (e) e.stopPropagation();
    const grp = btn?.closest('.nav-group');
    if (!grp) return;
    const wasOpen = grp.classList.contains('open');
    document.querySelectorAll('.nav-group.open').forEach(g =>g.classList.remove('open'));
    if (!wasOpen) grp.classList.add('open');
  }
  document.addEventListener('click', e =>{
    if (!e.target?.closest?.('.nav-group')) {
      document.querySelectorAll('.nav-group.open').forEach(g =>g.classList.remove('open'));
    }
  });

  const SCOUT_ALLOWED_VIEWS = new Set(['match', 'pit', 'pitdisplay', 'match-schedule', 'schedule', 'whiteboard', 'scoutdata', 'insights', 'leaderboard', 'picklist', 'comparison', 'set-alliances']);
  const LEAD_ALLOWED_VIEWS = new Set([...SCOUT_ALLOWED_VIEWS, 'admin-scheduler', 'admin-builder', 'customize-leaderboard']);
  function isViewAllowedForRole(view, role) {
    if (role === 'admin') return true;
    if (role === 'scouting_lead') return LEAD_ALLOWED_VIEWS.has(view);
    return SCOUT_ALLOWED_VIEWS.has(view);
  }
  function switchView(id, btn) {
    if (isLoggedIn && id !== 'login') {
      const role = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
      if (!isViewAllowedForRole(id, role)) id = 'match';
    }
    const target = document.getElementById('view-' + id);
    if (!target) return;
    document.querySelectorAll('.view').forEach(v =>v.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b =>b.classList.remove('active'));
    document.querySelectorAll('.nav-group.open').forEach(g =>g.classList.remove('open'));
    target.classList.add('active');
    const navBtn = btn || Array.from(document.querySelectorAll('#mainNav .nav-btn')).find(b =>(b.getAttribute('onclick') || '').includes(`'${id}'`));
    if (navBtn) {
      navBtn.classList.add('active');
      const parentToggle = navBtn.closest('.nav-group')?.querySelector('.nav-toggle');
      if (parentToggle) parentToggle.classList.add('active');
    }
    if (isLoggedIn && id !== 'login' && location.hash !== '#' + id) {
      try { history.replaceState(null, '', '#' + id); } catch (_) { location.hash = id; }
    }
    if (id === 'whiteboard' && typeof renderWhiteboard === 'function') renderWhiteboard();
    if (id === 'admin-users' && typeof loadAdminUsers === 'function') loadAdminUsers();
    if (id === 'admin-scheduler' && typeof prefillSchedulerScouts === 'function') prefillSchedulerScouts();
    if (id === 'admin-audit' && typeof loadAuditLog === 'function') loadAuditLog();
    if (id === 'pitdisplay' && typeof refreshPitDisplay === 'function') refreshPitDisplay();
    if (id === 'match-schedule' && typeof renderMatchSchedule === 'function') renderMatchSchedule(false);
    if (id === 'leaderboard' && typeof renderLeaderboard === 'function') renderLeaderboard();
    if (id === 'picklist' && typeof loadPicklist === 'function') loadPicklist();
    if (id === 'comparison' && typeof renderComparison === 'function') renderComparison();
    if (id === 'set-alliances' && typeof renderSetAlliances === 'function') renderSetAlliances();
    if (id === 'customize-leaderboard' && typeof renderCustomizeLeaderboard === 'function') renderCustomizeLeaderboard();
    if (id === 'insights' && typeof renderInsights === 'function') renderInsights();
    if (id === 'scoutdata' && typeof renderScoutingData === 'function') renderScoutingData();
  }
  function isViewActive(id) {
    return Boolean(document.getElementById('view-' + id)?.classList.contains('active'));
  }
  function refreshDependentViews() {
    if (typeof renderScoutingData === 'function') renderScoutingData();
    if (typeof renderPitProgress === 'function') renderPitProgress();
    if (isViewActive('insights') && typeof renderInsights === 'function') renderInsights();
    if (isViewActive('leaderboard') && typeof renderLeaderboard === 'function') renderLeaderboard();
    if (isViewActive('picklist') && typeof renderPicklist === 'function') renderPicklist();
    if (isViewActive('comparison') && typeof renderComparison === 'function') renderComparison();
    if (isViewActive('set-alliances') && typeof renderSetAlliances === 'function') renderSetAlliances(false);
    if (isViewActive('match-schedule') && typeof renderMatchSchedule === 'function') renderMatchSchedule(false);
    if (isViewActive('pitdisplay') && typeof redrawPitOverlay === 'function') redrawPitOverlay();
  }
  window.addEventListener('hashchange', () =>{
    if (!isLoggedIn) return;
    const h = (location.hash || '').replace(/^#/, '');
    if (h && document.getElementById('view-' + h)) switchView(h);
  });

  function applyAuthenticatedSession(user) {
    isLoggedIn = true;
    currentUserEmail = user.email || '';
    currentUserName = user.name || (user.email ? user.email.split('@')[0] : 'Member');
    currentUserRole = user.role || 'scout';
    if (!user._fromCache) {
      lsSetJson('frc806_cached_user', { email: currentUserEmail, name: currentUserName, role: currentUserRole });
    }

    const mainNav = document.getElementById('mainNav');
    if (mainNav) mainNav.style.display = 'flex';

    document.querySelectorAll('.auth-only').forEach(el =>{
      if (currentUserRole !== 'admin' && currentUserRole !== 'scouting_lead' && (el.classList.contains('admin-only') || el.id === 'roleSelect' || el.id === 'confirmRoleBtn')) {
        el.style.display = 'none';
      } else {
        el.style.display = '';
      }
    });

    const roleSel = document.getElementById('roleSelect');
    if (roleSel) {
      const adminOpt = roleSel.querySelector('option[value="admin"]');
      if (adminOpt) {
        adminOpt.hidden = currentUserRole !== 'admin';
        adminOpt.disabled = currentUserRole !== 'admin';
      }
      roleSel.value = currentUserRole;
    }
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
    if (typeof restoreActiveEvent === 'function') restoreActiveEvent();
    if (typeof loadPublishedSchedule === 'function') loadPublishedSchedule();
    if (!isOffline && typeof getOfflineQueue === 'function' && getOfflineQueue().length >0 && typeof syncOfflineQueue === 'function') {
      syncOfflineQueue();
    }

    const hashView = (location.hash || '').replace(/^#/, '');
    const role = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
    const initialView = (hashView && document.getElementById('view-' + hashView) && isViewAllowedForRole(hashView, role)) ? hashView : 'match';
    switchView(initialView);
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
        errEl.textContent = 'No active Cloudflare Access session detected. Refresh the page to sign in through Cloudflare Access, or click "Retry Session Check".';
        errEl.style.display = 'block';
      }
    } catch (err) {
      const isHttpStatus = /Auth endpoint returned HTTP/.test(err?.message || '');
      const cachedUser = !isHttpStatus ? lsGetJson('frc806_cached_user', null) : null;
      if (cachedUser && cachedUser.email && !isHttpStatus) {
        applyAuthenticatedSession({ ...cachedUser, _fromCache: true });
        if (typeof showBanner === 'function') {
          showBanner('Offline mode: loaded cached session for ' + cachedUser.email + '. Submissions will queue locally and auto-sync online.', false);
        }
        return;
      }
      if (statusEl) statusEl.textContent = 'Unable to verify Cloudflare Access session.';
      if (errEl) {
        errEl.textContent = 'Auth check error: ' + (err && err.message ? err.message : 'Unknown error');
        errEl.style.display = 'block';
      }
    }
  }

  function logout() {
    isLoggedIn = false;
    lsRemove('frc806_cached_user');
    window.location.href = '/cdn-cgi/access/logout';
  }

  document.addEventListener('DOMContentLoaded', () =>{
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
    document.querySelectorAll(`#${containerId} .scout-field`).forEach(el =>{
      if (el.style.display === 'none' || el.dataset.required === 'false') return;
      const type = el.dataset.type;
      const name = el.dataset.name;
      if (type === 'range') {
        const inputs = el.querySelectorAll('input[type="number"]');
        const v0 = parseFloat(inputs[0]?.value);
        const v1 = parseFloat(inputs[1]?.value);
        if (!inputs[0]?.value.trim() || !inputs[1]?.value.trim() || !Number.isFinite(v0) || !Number.isFinite(v1)) {
          missing.push(name);
        } else if (v0 > v1) {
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
    if (missing.length >0) {
      showFormMsg(msgId, `<strong>Please fill out all required fields:</strong> ${missing.join(', ')}`, true);
      return false;
    }
    return true;
  }

  let isOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false;
  const teamAutoHistory = {};
  async function saveScoutEntry() {
    if (simMode) { showFormMsg('match-msg', 'Simulation Mode is active — exit Sim Mode before submitting real scouting data.', true); return; }
    try {
    const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
    if (!activeEvent) { showFormMsg('match-msg', 'No active event configured. Ask an Admin to select an event in Event Manager.', true); return; }
    if (!validateScoutingForm('custom-scouting-metrics', 'match-msg')) return;
    const matchVal = document.getElementById('matchNumSelect').value.trim().toUpperCase();
    const posVal = document.getElementById('matchPosSelect').value;
    const team = document.getElementById('matchTeamSelect').value;
    if (!matchVal || !posVal || !team) { showFormMsg('match-msg', 'Please fill out Match Number, Position, and Team before submitting.', true); return; }
    if (!matchVal.startsWith('PR') && !isOffline) {
      if (!Object.keys(tbaMatchLookup).length) {
        if (Array.isArray(tbaMatchesCache[activeEvent]) && tbaMatchesCache[activeEvent].length && isTbaCacheFresh(tbaCacheMeta[activeEvent]?.matchesAt)) {
          populateTbaMatchLookup(tbaMatchesCache[activeEvent]);
        } else {
          try {
            const mRes = await fetch('/api/tba?event=' + encodeURIComponent(activeEvent) + '&endpoint=matches', { credentials: 'same-origin' });
            if (mRes.ok) {
              const matches = await mRes.json().catch(() => null);
              if (Array.isArray(matches)) {
                tbaMatchesCache[activeEvent] = matches;
                tbaCacheMeta[activeEvent] = { ...(tbaCacheMeta[activeEvent] || {}), matchesAt: Date.now(), hasVideos: true };
                populateTbaMatchLookup(matches);
              }
            }
          } catch (_) {}
        }
      }
      if (Object.keys(tbaMatchLookup).length && !tbaMatchLookup[matchVal]) {
        showFormMsg('match-msg', `Match "${matchVal}" does not exist in the TBA schedule for ${activeEvent}.`, true);
        return;
      }
    }
    const isDup = matchEntries.some(e =>String(e.match || '').toUpperCase() === matchVal && e.pos === posVal);
    if (isDup) {
      showFormMsg('match-msg', 'Duplicate blocked: ' + matchVal + ' (' + posVal + ') has already been scouted!', true);
      return;
    }
    const autoStrokes = [];
    document.querySelectorAll('#custom-scouting-metrics canvas.field-draw-canvas').forEach(c =>{
      if (c.closest('.scout-field')?.style.display === 'none') return;
      if (Array.isArray(c._strokes) && c._strokes.length) {
        autoStrokes.push(...c._strokes.map(s =>s.map(pt =>pt.slice())));
      }
    });
    const details = collectFormDetails('custom-scouting-metrics');
    if (autoStrokes.length) details._autoStrokes = autoStrokes;
    const payload = { event_key: activeEvent, match_num: matchVal, team_num: team, position: posVal, data_json: JSON.stringify(details) };
    let savedId = null;
    let queueId = null;
    const nowMs = Date.now();
    if (isOffline) {
      queueId = enqueueOfflineItem('/api/scout', payload);
      showFormMsg('match-msg', `✓ Offline: Match report for Team ${team} queued locally for sync! <button class="btn btn-secondary btn-sm" style="margin-left:0.5rem;" onclick="undoLastMatch()">Undo</button>`, false);
    } else {
      try {
        const res = await apiFetch('/api/scout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          silent: true
        });
        savedId = res && res.id ? res.id : null;
        updateNetworkStatus(false);
        showFormMsg('match-msg', `✓ Match report for Team ${team} saved to D1! <button class="btn btn-secondary btn-sm" style="margin-left:0.5rem;" onclick="undoLastMatch()">Undo</button>`, false);
      } catch (err) {
        if (err && !err.isNetworkError && (!err.status || err.status < 500)) {
          showFormMsg('match-msg', '' + err.message, true);
          return;
        }
        queueId = enqueueOfflineItem('/api/scout', payload);
        showFormMsg('match-msg', `Network unavailable — Match report for Team ${team} saved to offline queue! <button class="btn btn-secondary btn-sm" style="margin-left:0.5rem;" onclick="undoLastMatch()">Undo</button>`, false);
      }
    }
    matchEntries.unshift({ id: savedId, queueId, eventKey: activeEvent, match: matchVal, team, pos: posVal, scout: currentUserName || 'Scout', scoutEmail: currentUserEmail || '', time: new Date(nowMs).toLocaleTimeString(), createdAtMs: nowMs, details });
    saveScoutingEventCache(activeEvent);
    rebuildTeamAutoHistory();
    refreshDependentViews();
    resetFormFields('custom-scouting-metrics');
    const mMatch = matchVal.match(/^([A-Z]+)(\d+)$/);
    if (mMatch) {
      const nextMatch = mMatch[1] + (parseInt(mMatch[2], 10) + 1);
      const mInput = document.getElementById('matchNumSelect');
      if (mInput) mInput.value = nextMatch;
      const nextTeam = tbaMatchLookup[nextMatch]?.[posVal];
      const tSel = document.getElementById('matchTeamSelect');
      if (tSel) tSel.value = nextTeam || '';
    }
    } catch (err) { showFormMsg('match-msg', 'Error: ' + err.message, true); }
  }

  async function savePitReport() {
    if (simMode) { showFormMsg('pit-msg', 'Simulation Mode is active — exit Sim Mode before submitting real pit data.', true); return; }
    try {
      const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
      if (!activeEvent) { showFormMsg('pit-msg', 'No active event configured. Ask an Admin to select an event in Event Manager.', true); return; }
      if (!validateScoutingForm('custom-pit-metrics', 'pit-msg')) return;
      const team = document.getElementById('pitTeamSelect').value;
      if (!team) { showFormMsg('pit-msg', 'Please select a Team before submitting.', true); return; }
      if (pitEntries.some(e =>String(e.team) === String(team))) {
        showFormMsg('pit-msg', `Duplicate blocked: Team ${team} already has a pit report!`, true);
        return;
      }
      const details = collectFormDetails('custom-pit-metrics');
      const payload = { event_key: activeEvent, team_num: team, data_json: JSON.stringify(details) };
      let savedId = null;
      let queueId = null;
      const nowMs = Date.now();
      if (isOffline) {
        queueId = enqueueOfflineItem('/api/pit', payload);
        showFormMsg('pit-msg', `✓ Offline: Pit report for Team ${team} queued locally for sync! <button class="btn btn-secondary btn-sm" style="margin-left:0.5rem;" onclick="undoLastPit()">Undo</button>`, false);
      } else {
        try {
          const res = await apiFetch('/api/pit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            silent: true
          });
          savedId = res && res.id ? res.id : null;
          updateNetworkStatus(false);
          showFormMsg('pit-msg', `✓ Pit report for Team ${team} saved to D1! <button class="btn btn-secondary btn-sm" style="margin-left:0.5rem;" onclick="undoLastPit()">Undo</button>`, false);
        } catch (err) {
          if (err && !err.isNetworkError && (!err.status || err.status < 500)) {
            showFormMsg('pit-msg', '' + err.message, true);
            return;
          }
          queueId = enqueueOfflineItem('/api/pit', payload);
          showFormMsg('pit-msg', `Network unavailable — Pit report for Team ${team} saved to offline queue! <button class="btn btn-secondary btn-sm" style="margin-left:0.5rem;" onclick="undoLastPit()">Undo</button>`, false);
        }
      }
      pitEntries.unshift({ id: savedId, queueId, eventKey: activeEvent, team, scout: currentUserName || 'Scout', scoutEmail: currentUserEmail || '', time: new Date(nowMs).toLocaleTimeString(), createdAtMs: nowMs, details });
      saveScoutingEventCache(activeEvent);
      refreshDependentViews();
      renderScoutingMetrics();
    } catch (err) { showFormMsg('pit-msg', 'Error: ' + err.message, true); }
  }

  // --- Shared Team List ---
  const teams = [];
  function renderTeams() {
    const opts = teams.map(t =>`<option value="${escHtml(t.num)}">Team ${escHtml(t.num)} — ${escHtml(t.name)}</option>`).join('');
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
          teams.map(t =>`<div style="background:var(--surface-2); padding:0.35rem 0.6rem; border-radius:6px; border:1px solid var(--border); font-size:0.85rem;"><strong>Team ${escHtml(t.num)}</strong>— ${escHtml(t.name)}</div>`).join('') +
          '</div>';
      }
    }
  }
  renderTeams();

const matchEntries = [];
const pitEntries = [];
function collectFormDetails(containerId) {
  const obj = {};
  document.querySelectorAll('#' + containerId + ' .scout-field').forEach(el =>{
    if (el.style.display === 'none') return;
    const type = el.dataset.type, name = el.dataset.name;
    const otherText = (el.querySelector('.other-text-input')?.value || '').trim();
    if (type === 'slider') {
      obj[name] = Number(el.querySelector('input').value);
    } else if (type === 'range') {
      const i = el.querySelectorAll('input');
      obj[name] = i[0].value + '-' + i[1].value;
    } else if (type === 'multi') {
      obj[name] = Array.from(el.querySelectorAll('input:checked')).map(x =>{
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
function removeQueuedEntry(url, entry) {
  if (simMode || !entry || typeof getOfflineQueue !== 'function') return;
  const ev = (entry.eventKey || document.getElementById('eventChooser')?.value || '').trim();
  const q = getOfflineQueue().filter(item =>{
    if (entry.queueId && item.clientId) return item.clientId !== entry.queueId;
    if (item.url !== url) return true;
    if (ev && item.body?.event_key && item.body.event_key !== ev) return true;
    if (url === '/api/scout') {
      return !(String(item.body?.match_num || '').toUpperCase() === String(entry.match || '').toUpperCase() && item.body?.position === entry.pos);
    }
    return String(item.body?.team_num) !== String(entry.team);
  });
  saveOfflineQueue(q);
}
async function deleteMatchEntry(i) {
  const entry = matchEntries[i];
  if (entry && entry.id) {
    try { await apiFetch('/api/scout?id=' + encodeURIComponent(entry.id), { method: 'DELETE' }); } catch (_) { return; }
  } else if (entry) {
    removeQueuedEntry('/api/scout', entry);
  }
  matchEntries.splice(i, 1);
  saveScoutingEventCache((document.getElementById('eventChooser')?.value || '').trim());
  rebuildTeamAutoHistory();
  refreshDependentViews();
}
async function deletePitEntry(i) {
  const entry = pitEntries[i];
  if (entry && entry.id) {
    try { await apiFetch('/api/pit?id=' + encodeURIComponent(entry.id), { method: 'DELETE' }); } catch (_) { return; }
  } else if (entry) {
    removeQueuedEntry('/api/pit', entry);
  }
  pitEntries.splice(i, 1);
  saveScoutingEventCache((document.getElementById('eventChooser')?.value || '').trim());
  refreshDependentViews();
}
function openDeleteAllModal() {
  document.getElementById('delete-all-modal').style.display = 'flex';
}
function resetLocalScoutingState() {
  matchEntries.length = 0;
  pitEntries.length = 0;
  publishedAssignments = [];
  clearAllScoutingEventCaches();
  const schedEl = document.getElementById('published-schedule-container');
  if (schedEl) schedEl.innerHTML = '<p class="muted">No schedule published yet. An Admin or Scouting Lead can generate and publish one in Scouting Scheduler.</p>';
  rebuildTeamAutoHistory();
  refreshDependentViews();
  if (typeof updateScoutAssignment === 'function') updateScoutAssignment();
}
async function confirmDeleteAll() {
  if (simMode) {
    document.getElementById('delete-all-modal').style.display = 'none';
    matchEntries.length = 0;
    pitEntries.length = 0;
    Object.keys(teamAutoHistory).forEach(k =>delete teamAutoHistory[k]);
    refreshDependentViews();
    return;
  }
  try {
    await apiFetch('/api/reset', { method: 'DELETE' });
  } catch (_) {
    document.getElementById('delete-all-modal').style.display = 'none';
    return;
  }
  document.getElementById('delete-all-modal').style.display = 'none';
  resetLocalScoutingState();
}
function editScoutingEntry(kind, idx, detailRowId) {
  const list = kind === 'pit' ? pitEntries : matchEntries;
  const entry = list[idx];
  const rowId = detailRowId || ((kind === 'pit' ? 'p-det-' : 'm-det-') + idx);
  const row = document.getElementById(rowId);
  if (!entry || !row) return;
  const isTr = row.tagName === 'TR';
  row.style.display = isTr ? 'table-row' : 'block';
  const d = normalizeDetails(entry.details);
  const colSpan = rowId.startsWith('ins-') ? 9 : (kind === 'pit' ? 4 : 6);
  const containerId = `edit-form-${kind}-${idx}`;
  const targetMetrics = scoutingMetrics.map((m, i) =>({ m, i })).filter(x =>x.m.target === kind);
  const metricNames = new Set(targetMetrics.map(x =>x.m.name));
  const extraFields = Object.entries(d).filter(([k]) =>k !== '_autoStrokes' && !metricNames.has(k));

  const errId = `edit-err-${kind}-${idx}`;
  const innerHtml = `
    <div id="${errId}" style="display:none; padding:0.55rem 0.75rem; border-radius:6px; margin-bottom:0.5rem; font-size:0.84rem;"></div>
    <div id="${containerId}" data-entry-id="${escHtml(entry.id ?? '')}" data-queue-id="${escHtml(entry.queueId ?? '')}" style="background:var(--surface); border:1px solid var(--border); border-radius:8px; padding:0.85rem; margin-bottom:0.65rem;">
      ${targetMetrics.map(({ m, i }) =>renderFieldHTML({ ...m, target: kind }, `edit-${kind}-${idx}-${i}`)).join('')}
      ${extraFields.length ? `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(190px, 1fr)); gap:0.5rem; margin-top:0.5rem;">
        ${extraFields.map(([k, v], fi) =>`<div><label class="muted" style="font-size:0.75rem; display:block;">${escHtml(k)}</label><input type="text" data-edit-key="${escHtml(k)}" data-edit-is-array="${Array.isArray(v) ? '1' : '0'}" id="edit-${kind}-${idx}-extra-${fi}" value="${escHtml(Array.isArray(v) ? v.join(', ') : String(v ?? ''))}" style="margin:0; padding:0.3rem 0.5rem; font-size:0.84rem;" /></div>`).join('')}
      </div>` : ''}
    </div>
    <div style="display:flex; gap:0.4rem;">
      <button class="btn btn-sm" onclick="saveEditedEntry('${kind}', ${idx})">Save Changes</button>
      <button class="btn btn-secondary btn-sm" onclick="${rowId.startsWith('ins-') ? 'renderInsights()' : 'renderScoutingData()'}">Cancel</button>
    </div>`;
  row.innerHTML = isTr ? `<td colspan="${colSpan}" style="padding:0.85rem;">${innerHtml}</td>` : innerHtml;

  const container = document.getElementById(containerId);
  if (container) {
    container.querySelectorAll('.scout-field').forEach(el =>{
      const type = el.dataset.type;
      const name = el.dataset.name;
      const val = d[name];
      if (type === 'slider' && val !== undefined && val !== '') {
        const inp = el.querySelector('input[type="range"]');
        if (inp) {
          inp.value = val;
          const strong = el.querySelector('strong');
          if (strong) strong.textContent = val;
        }
      } else if (type === 'range' && typeof val === 'string' && val.includes('-')) {
        const [v0, v1] = val.split('-');
        const inputs = el.querySelectorAll('input[type="number"]');
        if (inputs[0]) inputs[0].value = v0;
        if (inputs[1]) inputs[1].value = v1;
      } else if (type === 'multi') {
        const arr = Array.isArray(val) ? val : (val ? [String(val)] : []);
        el.querySelectorAll('input[type="checkbox"]').forEach(cb =>{
          const lbl = cb.parentElement.textContent.trim();
          const otherMatch = arr.find(v =>String(v).startsWith('Other: '));
          if (arr.includes(lbl) || (lbl === 'Other' && otherMatch)) {
            cb.checked = true;
            if (lbl === 'Other' && otherMatch) {
              const ot = el.querySelector('.other-text-input');
              if (ot) { ot.style.display = 'block'; ot.value = otherMatch.slice(7); }
            }
          }
        });
      } else if (type === 'single' && val !== undefined && val !== '') {
        const strVal = String(val);
        el.querySelectorAll('input[type="radio"]').forEach(rb =>{
          const lbl = rb.parentElement.textContent.trim();
          if (lbl === strVal || (lbl === 'Other' && strVal.startsWith('Other: '))) {
            rb.checked = true;
            if (lbl === 'Other' && strVal.startsWith('Other: ')) {
              const ot = el.querySelector('.other-text-input');
              if (ot) { ot.style.display = 'block'; ot.value = strVal.slice(7); }
            }
          }
        });
      } else if ((type === 'pos_int' || type === 'pos_dec' || type === 'text') && val !== undefined && val !== null) {
        const inp = el.querySelector('input');
        if (inp) inp.value = val;
      } else if (type === 'field') {
        const c = el.querySelector('canvas.field-draw-canvas');
        if (c) {
          drawRebuiltField(c);
          if (Array.isArray(d._autoStrokes) && d._autoStrokes.length) {
            c._strokes = d._autoStrokes.map(s =>s.map(pt =>pt.slice()));
            c.dataset.marked = 'true';
            const ctx = c.getContext('2d');
            ctx.strokeStyle = '#f97316';
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            c._strokes.forEach(pts =>{
              if (!Array.isArray(pts) || !pts.length) return;
              const valid = pts.filter(pt => Array.isArray(pt) && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])));
              if (!valid.length) return;
              if (valid.length === 1) {
                ctx.fillStyle = '#f97316';
                ctx.beginPath();
                ctx.arc(Number(valid[0][0]) * c.width, Number(valid[0][1]) * c.height, 4, 0, Math.PI * 2);
                ctx.fill();
                return;
              }
              ctx.beginPath();
              ctx.moveTo(Number(valid[0][0]) * c.width, Number(valid[0][1]) * c.height);
              for (let k = 1; k < valid.length; k++) ctx.lineTo(Number(valid[k][0]) * c.width, Number(valid[k][1]) * c.height);
              ctx.stroke();
            });
          }
          bindFieldDrawCanvas(c);
        }
      }
    });
    // Wire conditional updates to this edit container
    container.querySelectorAll('input').forEach(inp =>{
      inp.addEventListener('change', () =>updateConditionalFields(containerId));
      inp.addEventListener('input', () =>updateConditionalFields(containerId));
    });
    updateConditionalFields(containerId);
  }
}
async function saveEditedEntry(kind, idx) {
  const list = kind === 'pit' ? pitEntries : matchEntries;
  const containerId = `edit-form-${kind}-${idx}`;
  const errId = `edit-err-${kind}-${idx}`;
  const container = document.getElementById(containerId);
  if (!container) return;
  const entryIdAttr = container.dataset.entryId || '';
  const queueIdAttr = container.dataset.queueId || '';
  const entry = (entryIdAttr ? list.find(e => String(e.id) === entryIdAttr) : null)
    || (queueIdAttr ? list.find(e => e.queueId === queueIdAttr) : null)
    || list[idx];
  if (!entry) return;
  if (!validateScoutingForm(containerId, errId)) return;
  const updated = collectFormDetails(containerId);
  const autoStrokes = [];
  container.querySelectorAll('canvas.field-draw-canvas').forEach(c =>{
    if (c.closest('.scout-field')?.style.display === 'none') return;
    if (Array.isArray(c._strokes) && c._strokes.length) {
      autoStrokes.push(...c._strokes.map(s =>s.map(pt =>pt.slice())));
    }
  });
  if (autoStrokes.length) updated._autoStrokes = autoStrokes;
  container.querySelectorAll('input[data-edit-key]').forEach(inp =>{
    const raw = inp.value.trim();
    updated[inp.dataset.editKey] = inp.dataset.editIsArray === '1'
      ? (raw ? raw.split(',').map(s => s.trim()).filter(Boolean) : [])
      : raw;
  });
  try {
    if (entry.id) {
      await apiFetch(kind === 'pit' ? '/api/pit' : '/api/scout', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: entry.id, data_json: JSON.stringify(updated) })
      });
    } else if (!simMode && typeof getOfflineQueue === 'function') {
      const targetUrl = kind === 'pit' ? '/api/pit' : '/api/scout';
      const ev = (entry.eventKey || document.getElementById('eventChooser')?.value || '').trim();
      const q = getOfflineQueue().map(item =>{
        const matchesQueue = (entry.queueId && item.clientId)
          ? (item.clientId === entry.queueId)
          : (item.url === targetUrl && (!ev || !item.body?.event_key || item.body.event_key === ev) && (
              targetUrl === '/api/scout'
                ? (String(item.body?.match_num || '').toUpperCase() === String(entry.match || '').toUpperCase() && item.body?.position === entry.pos)
                : String(item.body?.team_num) === String(entry.team)
            ));
        return matchesQueue ? { ...item, body: { ...item.body, data_json: JSON.stringify(updated) } } : item;
      });
      saveOfflineQueue(q);
    }
    entry.details = updated;
    saveScoutingEventCache((entry.eventKey || document.getElementById('eventChooser')?.value || '').trim());
    if (kind === 'match') rebuildTeamAutoHistory();
    refreshDependentViews();
  } catch (_) {}
}
function renderScoutingData() {
  const mt = document.getElementById('data-match-tbody');
  const pt = document.getElementById('data-pit-tbody');
  const role = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
  const canEdit = role === 'admin' || role === 'scouting_lead';
  const canDeleteEntry = e => canEdit || (!e.id && !simMode) || (Boolean(currentUserEmail) && Boolean(e.scoutEmail) && e.scoutEmail.toLowerCase() === currentUserEmail.toLowerCase());
  if (mt) mt.innerHTML = matchEntries.map((e, i) =>{
    const editBtn = canEdit ? `<button class="btn btn-secondary btn-sm" style="margin-right:0.25rem;" onclick="editScoutingEntry('match', ${i})">Edit</button>` : '';
    const delBtn = canDeleteEntry(e) ? `<button class="btn btn-secondary btn-sm" onclick="deleteMatchEntry(${i})">✕</button>` : '';
    return `<tr style="cursor:pointer;" onclick="toggleEntryDetail('m-det-${i}')"><td><strong>${escHtml(e.match)}</strong></td><td>Team ${escHtml(e.team)}</td><td>${escHtml(e.pos)}</td><td>${escHtml(e.scout)}</td><td class="muted">${escHtml(e.time)}</td><td onclick="event.stopPropagation()">${editBtn}${delBtn}</td></tr>` +
           `<tr id="m-det-${i}" style="display:none; background:var(--surface-2);"><td colspan="6" class="muted" style="font-size:0.85rem; padding:0.6rem 0.75rem;">${formatDetailsSummary(e.details)}</td></tr>`;
  }).join('') || '<tr><td colspan="6" class="muted">No match entries yet.</td></tr>';
  if (pt) pt.innerHTML = pitEntries.map((e, i) =>{
    const editBtn = canEdit ? `<button class="btn btn-secondary btn-sm" style="margin-right:0.25rem;" onclick="editScoutingEntry('pit', ${i})">Edit</button>` : '';
    const delBtn = canDeleteEntry(e) ? `<button class="btn btn-secondary btn-sm" onclick="deletePitEntry(${i})">✕</button>` : '';
    return `<tr style="cursor:pointer;" onclick="toggleEntryDetail('p-det-${i}')"><td><strong>Team ${escHtml(e.team)}</strong></td><td>${escHtml(e.scout)}</td><td class="muted">${escHtml(e.time)}</td><td onclick="event.stopPropagation()">${editBtn}${delBtn}</td></tr>` +
    `<tr id="p-det-${i}" style="display:none; background:var(--surface-2);"><td colspan="4" class="muted" style="font-size:0.85rem; padding:0.6rem 0.75rem;">${formatDetailsSummary(e.details)}</td></tr>`;
  }).join('') || '<tr><td colspan="4" class="muted">No pit entries yet.</td></tr>';
  const covEl = document.getElementById('scout-coverage-list');
  if (covEl) {
    const counts = {};
    matchEntries.forEach(e =>{ const s = e.scout || 'Scout'; counts[s] = (counts[s] || 0) + 1; });
    const sorted = Object.entries(counts).sort((a, b) =>b[1] - a[1]);
    covEl.innerHTML = sorted.length
      ? sorted.map(([name, cnt]) =>`<span class="badge badge-ok">${escHtml(name)}: ${cnt} match${cnt === 1 ? '' : 'es'}</span>`).join('')
      : '<span class="muted" style="font-size:0.85rem;">No match scouting entries logged yet.</span>';
  }
}
function switchDataTab(tab) {
  document.getElementById('data-match-panel').style.display = tab === 'match' ? 'block' : 'none';
  document.getElementById('data-pit-panel').style.display = tab === 'pit' ? 'block' : 'none';
  document.getElementById('tab-data-match').className = tab === 'match' ? 'btn btn-sm' : 'btn btn-secondary btn-sm';
  document.getElementById('tab-data-pit').className = tab === 'pit' ? 'btn btn-sm' : 'btn btn-secondary btn-sm';
}
renderScoutingData();


// --- 2026 FRC REBUILT Field Map Helper ---
  const rebuiltFieldImg = new Image();
  rebuiltFieldImg.src = '/assets/rebuilt_field.png';
  rebuiltFieldImg.onload = () =>{
    clearCanvas();
    const sel = document.getElementById('insightsTeamSelect');
    if (sel && typeof drawHeatmap === 'function') drawHeatmap(sel.value);
    if (typeof renderMatchAutoOverlay === 'function') renderMatchAutoOverlay();
    if (typeof redrawPitOverlay === 'function') redrawPitOverlay();
  };

  function drawRebuiltField(c) {
    const ctx = c.getContext('2d');
    const w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);
    if (rebuiltFieldImg.complete && rebuiltFieldImg.naturalWidth >0) {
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
    document.querySelectorAll('#custom-scouting-metrics canvas, #custom-pit-metrics canvas').forEach(c =>{
      c._strokes = [];
      c.dataset.marked = 'false';
      drawRebuiltField(c);
    });
  }
  function resetFormFields(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.querySelectorAll('.scout-field').forEach(el =>{
      const type = el.dataset.type;
      if (type === 'slider') {
        const inp = el.querySelector('input[type="range"]');
        if (inp) {
          inp.value = '3';
          const strong = el.querySelector('strong');
          if (strong) strong.textContent = '3';
        }
      } else if (type === 'multi' || type === 'single') {
        el.querySelectorAll('input[type="checkbox"], input[type="radio"]').forEach(inp =>{ inp.checked = false; });
        const ot = el.querySelector('.other-text-input');
        if (ot) { ot.value = ''; ot.style.display = 'none'; }
      } else if (type === 'pos_int' || type === 'pos_dec' || type === 'text' || type === 'range') {
        el.querySelectorAll('input').forEach(inp =>{ inp.value = ''; });
      } else if (type === 'field') {
        const c = el.querySelector('canvas');
        if (c) { c._strokes = []; c.dataset.marked = 'false'; drawRebuiltField(c); }
      }
    });
    updateConditionalFields(containerId);
  }


// --- Admin RBAC ---
  
  function getEffectiveRole() {
    const sel = document.getElementById('roleSelect');
    const chosen = sel ? sel.value : '';
    const actual = typeof currentUserRole === 'string' && currentUserRole ? currentUserRole : 'scout';
    if (actual === 'admin') return chosen || 'admin';
    if (actual === 'scouting_lead') return chosen === 'scout' ? 'scout' : 'scouting_lead';
    return 'scout';
  }

  function applyRolePermissions(role) {
    document.querySelectorAll('.nav-btn.auth-only').forEach(btn =>{
      const m = (btn.getAttribute('onclick') || '').match(/switchView\('([^']+)'/);
      const view = m ? m[1] : '';
      if (!isLoggedIn) { btn.style.display = 'none'; return; }
      btn.style.display = isViewAllowedForRole(view, role) ? '' : 'none';
    });
    document.querySelectorAll('.admin-only:not(.nav-btn)').forEach(el =>{
      el.style.display = (isLoggedIn && role === 'admin') ? '' : 'none';
    });
    document.querySelectorAll('#mainNav .nav-group').forEach(grp =>{
      const hasVisible = Array.from(grp.querySelectorAll('.nav-menu .nav-btn')).some(b =>b.style.display !== 'none');
      grp.style.display = hasVisible ? '' : 'none';
    });
    if (isLoggedIn) {
      const activeSection = document.querySelector('[id^="view-"].active');
      if (activeSection) {
        const activeView = activeSection.id.replace(/^view-/, '');
        const allowed = isViewAllowedForRole(activeView, role);
        if (!allowed && typeof switchView === 'function') {
          const matchBtn = document.querySelector(".nav-btn[onclick*=\"switchView('match'\"]");
          switchView('match', matchBtn || undefined);
        }
      }
    }
  }

  function renderAdmin() {
    const role = getEffectiveRole();
    const sel = document.getElementById('roleSelect');
    if (sel && sel.value !== role) sel.value = role;
    const badge = document.getElementById('userBadge');
    if (badge && isLoggedIn) {
      badge.textContent = currentUserEmail ? `${currentUserEmail} (${role})` : role;
    }
    applyRolePermissions(role);
    if (isLoggedIn) {
      if (typeof renderScoutingData === 'function') renderScoutingData();
      if (typeof renderPicklist === 'function') renderPicklist();
    }
  }
  renderAdmin();

  // --- 1. Theme & Color ---
  function updateTheme(color, skipSave) {
    if (!color) return;
    try { localStorage.setItem('frc806_theme_color', color); } catch (_) {}
    if (!skipSave && typeof logAudit === 'function') logAudit('Changed accent color to ' + color, true);
    let r = 255, g = 255, b = 255;
    const hex = String(color).trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(hex)) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
    } else if (/^[0-9a-f]{6}$/i.test(hex)) {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    }
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const accentText = lum >0.55 ? '#000000' : '#ffffff';
    const shift = lum >0.55 ? -28 : 28;
    const toHex = v =>Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
    const accentHover = `#${toHex(r + shift)}${toHex(g + shift)}${toHex(b + shift)}`;
    document.documentElement.style.setProperty('--accent', color);
    document.documentElement.style.setProperty('--accent-hover', accentHover);
    document.documentElement.style.setProperty('--accent-text', accentText);
    const inp = document.getElementById('themeColor');
    if (inp) inp.value = color;
    if (!skipSave && !simMode && currentUserRole === 'admin') {
      apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme_color: color }),
        silent: true
      }).catch(() =>{});
    }
  }
  function toggleThemeMode(mode, skipSave) {
    const m = mode === 'light' ? 'light' : 'dark';
    try { localStorage.setItem('frc806_theme_mode', m); } catch (_) {}
    if (!skipSave && typeof logAudit === 'function') logAudit('Switched theme to ' + m + ' mode', true);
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
    if (!skipSave && !simMode && currentUserRole === 'admin') {
      apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme_mode: m }),
        silent: true
      }).catch(() =>{});
    }
  }

  // --- 3. Scouting Form Builder (Match + Pit) ---
  const CODE_FORM_UPDATED_AT = '2026-12-18T19:00:00Z';
  const scoutingMetrics = [
    { target: 'match', name: 'Drivetrain Type', type: 'single', opts: ['Swerve', 'Tank', 'Mecanum'], required: true },
    { target: 'match', name: 'Shooter type', type: 'single', opts: ['Single turret', 'Double turret', 'Drum', 'No shooter', 'Other'], required: true },
    { target: 'match', name: 'Has an auton?', type: 'single', opts: ['Yes', 'No'], required: true },
    { target: 'match', name: 'Autonomous Path Drawing', type: 'field', showIf: 'Yes', required: true },
    { target: 'match', name: 'Balls in auton', subtitle: 'whole number, estimate', type: 'pos_int', showIf: 'Yes', required: true },
    { target: 'match', name: 'Auto Climb', type: 'single', opts: ['None', 'Level 1'], required: true },
    { target: 'match', name: 'Main Role', type: 'single', opts: ['Shooting', 'Defense/Ferry'], required: true },
    { target: 'match', name: 'Balls in teleop', subtitle: 'whole number, estimate', type: 'pos_int', required: true },
    { target: 'match', name: 'Endgame Climb', type: 'single', opts: ['None', 'Level 1', 'Level 2', 'Level 3'], required: true },
    { target: 'match', name: 'Speed', type: 'slider', val: 3, required: true },
    { target: 'match', name: 'Driver effectiveness', type: 'slider', val: 3, required: true },
    { target: 'match', name: 'Had problems?', type: 'single', opts: ['Yes', 'No'], required: true },
    { target: 'match', name: 'Problems', subtitle: "broke = couldn't drive", type: 'multi', opts: ["Couldn't drive at all from the start", 'Broke during the match for no clear reason', 'Broke during the match after a collision', 'Major part fell off', 'Something fell off', 'Stuttered (kept moving and stopping)', 'Other'], showIf: 'Yes', required: true },
    { target: 'pit', name: 'Drivetrain Type', type: 'single', opts: ['Swerve', 'Tank', 'Mecanum'], required: true },
    { target: 'pit', name: 'Can Score?', type: 'single', opts: ['Yes', 'No'], required: true },
    { target: 'pit', name: 'Scoring Capabilities', type: 'multi', opts: ['Shooting', 'Climb'], showIf: 'Yes', required: true },
    { target: 'pit', name: 'Max Climb Level', type: 'single', opts: ['None', 'Level 1', 'Level 2', 'Level 3'], showIf: 'Climb', required: true },
    { target: 'pit', name: 'Est. Balls Per Second (BPS)', type: 'pos_int', showIf: 'Shooting', required: true },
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
      return Array.from(el.querySelectorAll('input[type="checkbox"]:checked')).map(c =>c.parentElement.textContent.trim());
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
    fields.forEach((el, idx) =>{
      const cond = (el.dataset.showIf || '').trim();
      if (!cond) {
        el.style.display = 'block';
        return;
      }
      if (idx === 0) { el.style.display = 'none'; return; }
      let match = false;
      for (let p = idx - 1; p >= 0; p--) {
        const prev = fields[p];
        if (prev.style.display === 'none') continue;
        const ans = getFieldAnswer(prev);
        const hits = Array.isArray(ans)
          ? ans.some(v =>v.toLowerCase() === cond.toLowerCase())
          : String(ans).toLowerCase() === cond.toLowerCase();
        if (hits) { match = true; break; }
        if (!(prev.dataset.showIf || '').trim()) break;
      }
      el.style.display = match ? 'block' : 'none';
      if (match && el.dataset.type === 'field') {
        const c = el.querySelector('canvas');
        if (c && c.dataset.marked !== 'true') drawRebuiltField(c);
      }
    });
  }

  function bindFieldDrawCanvas(canvas, onMark) {
    let drawing = false;
    const ctx = canvas.getContext('2d');
    const getPos = (e) =>{
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return [(e.clientX - r.left) * (canvas.width / r.width), (e.clientY - r.top) * (canvas.height / r.height)];
    };
    canvas.addEventListener('pointerdown', e =>{
      const pos = getPos(e);
      if (!pos) return;
      const [x, y] = pos;
      drawing = true;
      canvas.setPointerCapture?.(e.pointerId);
      canvas.dataset.marked = 'true';
      if (!canvas._strokes) canvas._strokes = [];
      canvas._strokes.push([[x / canvas.width, y / canvas.height]]);
      ctx.strokeStyle = '#f97316';
      ctx.fillStyle = '#f97316';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, y);
      if (typeof onMark === 'function') onMark();
    });
    canvas.addEventListener('pointermove', e =>{
      if (!drawing) return;
      const pos = getPos(e);
      if (!pos) return;
      const [x, y] = pos;
      ctx.lineTo(x, y);
      ctx.stroke();
      if (canvas._strokes && canvas._strokes.length) canvas._strokes[canvas._strokes.length - 1].push([x / canvas.width, y / canvas.height]);
    });
    const stop = () =>{ drawing = false; };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
  }

  function initFieldDrawCanvases() {
    document.querySelectorAll('#custom-scouting-metrics canvas.field-draw-canvas, #custom-pit-metrics canvas.field-draw-canvas').forEach(canvas =>{
      const cid = canvas.closest('#custom-scouting-metrics') ? 'custom-scouting-metrics' : 'custom-pit-metrics';
      bindFieldDrawCanvas(canvas, () =>updateConditionalFields(cid));
    });
  }

  function renderFieldHTML(m, i) {
    const isReq = m.required !== false;
    const reqAttr = `data-required="${isReq}"`;
    const reqStar = isReq ? ' <span style="color:var(--red);">*</span>' : '';
    const safeName = escHtml(m.name);
    const subHtml = m.subtitle ? `<div class="muted" style="font-size:0.78rem; margin-bottom:0.25rem;">${escHtml(m.subtitle)}</div>` : '';
    const condAttr = `data-show-if="${escHtml(m.showIf || '')}" ${reqAttr}`;
    const condStyle = m.showIf ? 'display:none;' : '';
    const cid = m.target === 'match' ? 'custom-scouting-metrics' : 'custom-pit-metrics';
    if (m.type === 'slider') {
      return `<div class="scout-field" data-type="slider" data-name="${safeName}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text);">${safeName}: <strong id="val-m-${i}">${m.val || 3}</strong>/5</label>
        <input type="range" min="1" max="5" value="${m.val || 3}" oninput="document.getElementById('val-m-${i}').textContent=this.value; updateConditionalFields('${cid}');" style="margin-bottom:0;" />
      </div>`;
    }
    if (m.type === 'range') {
      return `<div class="scout-field" data-type="range" data-name="${safeName}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text);">${safeName} ${reqStar}</label>${subHtml}
        <div style="display:flex; gap:0.5rem;">
          <input type="number" placeholder="Min" value="" style="margin:0;" />
          <input type="number" placeholder="Max" value="" style="margin:0;" />
        </div>
      </div>`;
    }
    if (m.type === 'multi') {
      return `<div class="scout-field" data-type="multi" data-name="${safeName}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text); display:block; margin-bottom:0.3rem;">${safeName} ${reqStar}</label>${subHtml}
        <div style="display:flex; flex-wrap:wrap; gap:0.75rem;">
          ${(m.opts || ['Option A', 'Option B']).map(o =>`<label style="display:flex; align-items:center; gap:0.3rem; cursor:pointer; font-size:0.88rem;"><input type="checkbox" onchange="const ot=this.closest('.scout-field').querySelector('.other-text-input'); if(ot && this.parentElement.textContent.trim()==='Other') ot.style.display=this.checked?'block':'none'; updateConditionalFields('${cid}');" style="width:auto; margin:0;" />${escHtml(o)}</label>`).join('')}
        </div>
      <input type="text" class="other-text-input" placeholder="Other (please specify)..." style="display:none; margin-top:0.4rem; margin-bottom:0;" /></div>`;
    }
    if (m.type === 'single') {
      return `<div class="scout-field" data-type="single" data-name="${safeName}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text); display:block; margin-bottom:0.3rem;">${safeName} ${reqStar}</label>${subHtml}
        <div style="display:flex; flex-wrap:wrap; gap:0.75rem;">
          ${(m.opts || ['Yes', 'No']).map((o, idx) =>`<label style="display:flex; align-items:center; gap:0.3rem; cursor:pointer; font-size:0.88rem;"><input type="radio" name="radio-${i}" onchange="const ot=this.closest('.scout-field').querySelector('.other-text-input'); if(ot) ot.style.display=(this.parentElement.textContent.trim()==='Other' && this.checked)?'block':'none'; updateConditionalFields('${cid}');" style="width:auto; margin:0;" />${escHtml(o)}</label>`).join('')}
        </div>
      <input type="text" class="other-text-input" placeholder="Other (please specify)..." style="display:none; margin-top:0.4rem; margin-bottom:0;" /></div>`;
    }
    if (m.type === 'pos_int' || m.type === 'pos_dec') {
      const step = m.type === 'pos_int' ? '1' : 'any';
      const ph = m.type === 'pos_int' ? 'Enter whole number (0, 1, 2...)' : 'Enter positive number...';
      const quickBtns = m.type === 'pos_int'
        ? `<div style="display:flex; gap:0.25rem; flex-shrink:0; flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="const i=this.closest('.scout-field').querySelector('input'); i.value=Math.max(0,(parseInt(i.value,10)||0)-5); updateConditionalFields('${cid}')">-5</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="const i=this.closest('.scout-field').querySelector('input'); i.value=Math.max(0,(parseInt(i.value,10)||0)-1); updateConditionalFields('${cid}')">-1</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="const i=this.closest('.scout-field').querySelector('input'); i.value=(parseInt(i.value,10)||0)+1; updateConditionalFields('${cid}')">+1</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="const i=this.closest('.scout-field').querySelector('input'); i.value=(parseInt(i.value,10)||0)+5; updateConditionalFields('${cid}')">+5</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="const i=this.closest('.scout-field').querySelector('input'); i.value=(parseInt(i.value,10)||0)+10; updateConditionalFields('${cid}')">+10</button>
          </div>`
        : '';
      return `<div class="scout-field" data-type="${m.type}" data-name="${safeName}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text);">${safeName}${reqStar}</label>${subHtml}
        <div style="display:flex; gap:0.4rem; align-items:center;">
          <input type="number" min="0" step="${step}" placeholder="${ph}" value="" oninput="updateConditionalFields('${cid}')" style="margin-bottom:0;" />
          ${quickBtns}
        </div>
      </div>`;
    }
    if (m.type === 'text') {
      return `<div class="scout-field" data-type="text" data-name="${safeName}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text);">${safeName} ${reqStar}</label>${subHtml}
        <input type="text" placeholder="Enter response..." value="" oninput="updateConditionalFields('${cid}')" style="margin-bottom:0;" />
      </div>`;
    }
    if (m.type === 'field') {
      return `<div class="scout-field" data-type="field" data-name="${safeName}" ${condAttr} style="margin-bottom:0.75rem; width:fit-content; max-width:100%;${condStyle}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.3rem;">
          <div><label style="color:var(--text); margin:0;">${safeName} ${reqStar}</label>${subHtml}</div>
          <button type="button" class="btn btn-secondary btn-sm" onclick="const c=this.closest('.scout-field').querySelector('canvas');c._strokes=[];c.dataset.marked='false';drawRebuiltField(c);updateConditionalFields('${cid}');">Clear</button>
        </div>
        <div style="background:#0d131d; border:1px solid var(--border); border-radius:8px; padding:0.5rem; display:inline-block; max-width:100%;">
          <canvas class="field-draw-canvas" width="520" height="260" style="display:block; width:100%; max-width:520px; height:auto; border:1px dashed var(--border); cursor:crosshair; touch-action:none;"></canvas>
        </div>
      </div>`;
    }
    return '';
  }

  const PROTECTED_MATCH_METRICS = new Set([
    'Drivetrain Type', 'Shooter type', 'Has an auton?', 'Autonomous Path Drawing',
    'Balls in auton', 'Balls in teleop', 'Auto Climb', 'Main Role',
    'Endgame Climb', 'Speed', 'Driver effectiveness', 'Had problems?'
  ]);
  const PROTECTED_PIT_METRICS = new Set(['Drivetrain Type', 'Can Score?', 'Scoring Capabilities', 'Max Climb Level', 'Est. Balls Per Second (BPS)']);
  function isProtectedMetric(m) {
    return Boolean(m && ((m.target === 'match' && PROTECTED_MATCH_METRICS.has(m.name)) || (m.target === 'pit' && PROTECTED_PIT_METRICS.has(m.name))));
  }

  function renderScoutingMetrics() {
    document.getElementById('custom-scouting-metrics').innerHTML =
      scoutingMetrics.map((m, i) =>m.target === 'match' ? renderFieldHTML(m, i) : '').join('');
    document.getElementById('custom-pit-metrics').innerHTML =
      scoutingMetrics.map((m, i) =>m.target === 'pit' ? renderFieldHTML(m, i) : '').join('');

    const renderList = (target) =>{
      const items = scoutingMetrics.map((m, i) =>({ m, i })).filter(x =>x.m.target === target);
      return items.map(({ m, i }, pos) =>{
        const locked = isProtectedMetric(m);
        return `
        <div id="metric-row-${i}" style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; background:var(--surface-2); padding:0.35rem 0.6rem; border-radius:6px; font-size:0.82rem; flex-wrap:wrap;">
          <span style="flex:1;">${escHtml(m.name)} <span class="muted">(${m.type})</span>${locked ? ' <span class="badge" title="Analytics-bound: title, type, and options locked">🔒</span>' : ''} ${m.showIf ? '<span class="badge badge-warn">if prev="' + escHtml(m.showIf) + '"</span>' : ''}</span>
          <div style="display:flex; gap:0.2rem;">
            <button class="btn btn-secondary btn-sm" onclick="moveScoutingMetric(${i}, -1, '${target}')" ${pos === 0 ? 'disabled' : ''}>↑</button>
            <button class="btn btn-secondary btn-sm" onclick="moveScoutingMetric(${i}, 1, '${target}')" ${pos === items.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="btn btn-secondary btn-sm" onclick="editScoutingMetric(${i})">Edit</button>
            <button class="btn btn-secondary btn-sm" onclick="removeScoutingMetric(${i})">✕</button>
          </div>
        </div>
      `;
      }).join('') || '<span class="muted" style="font-size:0.82rem;">No fields yet.</span>';
    };

    document.getElementById('admin-metrics-match').innerHTML = renderList('match');
    document.getElementById('admin-metrics-pit').innerHTML = renderList('pit');
    clearCanvas();
    initFieldDrawCanvases();
    updateConditionalFields('custom-scouting-metrics');
    updateConditionalFields('custom-pit-metrics');
    updateFormUndoBtn();
  }

  const formUndoStack = [];
  function updateFormUndoBtn() {
    const btn = document.getElementById('builder-undo-btn');
    if (btn) btn.disabled = formUndoStack.length === 0;
  }
  function pushFormUndo() {
    formUndoStack.push(JSON.parse(JSON.stringify(scoutingMetrics)));
    updateFormUndoBtn();
  }
  function undoScoutingForm() {
    if (!formUndoStack.length) return;
    const prev = formUndoStack.pop();
    scoutingMetrics.length = 0;
    scoutingMetrics.push(...prev);
    formDirty = formUndoStack.length >0;
    renderScoutingMetrics();
    const msg = document.getElementById('builder-save-msg');
    if (msg) { msg.style.color = 'var(--muted)'; msg.textContent = 'Undid last Form Builder change.'; }
  }

  function moveScoutingMetric(idx, dir, target) {
    const indices = scoutingMetrics.map((m, i) =>m.target === target ? i : -1).filter(i =>i !== -1);
    const pos = indices.indexOf(idx);
    const swapPos = pos + dir;
    if (swapPos < 0 || swapPos >= indices.length) return;
    const swapIdx = indices[swapPos];
    pushFormUndo();
    formDirty = true; [scoutingMetrics[idx], scoutingMetrics[swapIdx]] = [scoutingMetrics[swapIdx], scoutingMetrics[idx]];
    renderScoutingMetrics();
  }

  function editScoutingMetric(idx) {
    const row = document.getElementById(`metric-row-${idx}`);
    if (!row) return;
    const m = scoutingMetrics[idx];
    const locked = isProtectedMetric(m);
    const esc = (s) =>(s || '').replace(/"/g, '&quot;');
    const types = [
      ['slider', 'Slider (1-5)'], ['range', 'Range (Min-Max)'], ['multi', 'Multiple Choice'],
      ['single', 'Single Choice'], ['field', 'Field Map (Canvas)'], ['text', 'Text Input'],
      ['pos_int', 'Positive Integer'], ['pos_dec', 'Positive Decimal']
    ];
    row.style.flexDirection = 'column';
    row.style.alignItems = 'stretch';
    row.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
        <strong>Editing: ${escHtml(m.name)}</strong>
        <div style="display:flex; gap:0.25rem;">
          <button class="btn btn-sm" onclick="saveMetricEdit(${idx})">Save</button>
          <button class="btn btn-secondary btn-sm" onclick="renderScoutingMetrics()">Cancel</button>
        </div>
      </div>
      ${locked ? '<div class="muted" style="font-size:0.78rem; margin-bottom:0.35rem;">🔒 Analytics-bound: you can edit the description/subtitle and move it, but title, type, options, condition, and required status are locked.</div>' : ''}
      <div style="display:flex; flex-direction:column; gap:0.35rem;">
        <input type="text" id="edit-metric-${idx}" value="${esc(m.name)}" placeholder="Question / Metric Name" ${locked ? 'disabled' : ''} style="margin:0; ${locked ? 'opacity:0.6;' : ''}" />
        <input type="text" id="edit-sub-${idx}" value="${esc(m.subtitle)}" placeholder="Note / Subtitle (optional)" style="margin:0;" />
        <select id="edit-type-${idx}" ${locked ? 'disabled' : ''} onchange="document.getElementById('edit-opts-wrap-${idx}').style.display=(this.value==='multi'||this.value==='single')?'block':'none'; document.getElementById('edit-range-wrap-${idx}').style.display=(this.value==='range')?'flex':'none';" style="margin:0; ${locked ? 'opacity:0.6;' : ''}">
          ${types.map(([v, l]) =>`<option value="${v}" ${m.type===v?'selected':''}>${l}</option>`).join('')}
        </select>
        <div id="edit-opts-wrap-${idx}" style="display:${(m.type==='multi'||m.type==='single')?'block':'none'};">
          <input type="text" id="edit-opts-${idx}" value="${esc((m.opts||[]).join(', '))}" placeholder="Options (comma-sep)" ${locked ? 'disabled' : ''} style="margin:0; ${locked ? 'opacity:0.6;' : ''}" />
        </div>
        <div id="edit-range-wrap-${idx}" style="display:${m.type==='range'?'flex':'none'}; gap:0.4rem;">
          <input type="number" id="edit-min-${idx}" value="${m.min ?? 1}" placeholder="Min" style="margin:0;" />
          <input type="number" id="edit-max-${idx}" value="${m.max ?? 10}" placeholder="Max" style="margin:0;" />
        </div>
        <input type="text" id="edit-showif-${idx}" value="${esc(m.showIf)}" placeholder="Only show if previous answer is... (optional)" ${locked ? 'disabled' : ''} style="margin:0; ${locked ? 'opacity:0.6;' : ''}" />
        <label style="display:flex; align-items:center; gap:0.4rem; font-size:0.82rem; cursor:${locked ? 'not-allowed' : 'pointer'}; ${locked ? 'opacity:0.6;' : ''}">
          <input type="checkbox" id="edit-req-${idx}" ${m.required!==false?'checked':''} ${locked ? 'disabled' : ''} style="width:auto; margin:0;" />Required question
        </label>
      </div>
    `;
  }

  function saveMetricEdit(idx) {
    const m = scoutingMetrics[idx];
    if (!m) return;
    const msg = document.getElementById('builder-save-msg');
    const locked = isProtectedMetric(m);
    if (!locked) {
      const name = document.getElementById(`edit-metric-${idx}`).value.trim();
      if (!name) {
        if (msg) { msg.style.color = 'var(--red)'; msg.textContent = 'Field name cannot be empty.'; }
        return;
      }
      if (isProtectedMetric({ target: m.target, name })) {
        if (msg) { msg.style.color = 'var(--red)'; msg.textContent = `"${name}" is a reserved analytics-bound field name.`; }
        return;
      }
      const dup = scoutingMetrics.some((other, oi) => oi !== idx && other.target === m.target && String(other.name || '').trim().toLowerCase() === name.toLowerCase());
      if (dup) {
        if (msg) { msg.style.color = 'var(--red)'; msg.textContent = `A ${m.target} field named "${name}" already exists.`; }
        return;
      }
      const nextType = document.getElementById(`edit-type-${idx}`).value;
      const rawMin = parseInt(document.getElementById(`edit-min-${idx}`).value, 10);
      const rawMax = parseInt(document.getElementById(`edit-max-${idx}`).value, 10);
      const min = Number.isFinite(rawMin) ? rawMin : 1;
      const max = Number.isFinite(rawMax) ? rawMax : 10;
      if (nextType === 'range' && min > max) {
        if (msg) { msg.style.color = 'var(--red)'; msg.textContent = 'Range Min cannot be greater than Max.'; }
        return;
      }
      pushFormUndo();
      m.name = name;
      m.type = nextType;
      const optsRaw = document.getElementById(`edit-opts-${idx}`).value.trim();
      m.opts = optsRaw ? optsRaw.split(',').map(s =>s.trim()).filter(Boolean) : ['Option 1', 'Option 2'];
      m.min = min;
      m.max = max;
      m.showIf = document.getElementById(`edit-showif-${idx}`).value.trim();
      m.required = document.getElementById(`edit-req-${idx}`).checked;
    } else {
      pushFormUndo();
    }
    m.subtitle = document.getElementById(`edit-sub-${idx}`).value.trim();
    if (msg) msg.textContent = '';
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
    const rawMin = parseInt(document.getElementById('new-metric-min').value, 10);
    const rawMax = parseInt(document.getElementById('new-metric-max').value, 10);
    const min = Number.isFinite(rawMin) ? rawMin : 1;
    const max = Number.isFinite(rawMax) ? rawMax : 10;
    const msg = document.getElementById('builder-save-msg');
    if (!name) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = 'Enter a Question / Metric Name first.'; }
      return;
    }
    if (scoutingMetrics.some(x => x.target === target && String(x.name || '').trim().toLowerCase() === name.toLowerCase())) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = `A ${target} field named "${name}" already exists.`; }
      return;
    }
    if (type === 'range' && min > max) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = 'Range Min cannot be greater than Max.'; }
      return;
    }
    if (msg) msg.textContent = '';
    const opts = optsRaw ? optsRaw.split(',').map(s =>s.trim()).filter(Boolean) : ['Option 1', 'Option 2'];
    if (typeof logAudit === 'function') logAudit("Added " + target + " field: " + name);
    pushFormUndo();
    formDirty = true;
    scoutingMetrics.push({ target, name, subtitle, type, val: 3, min, max, opts, showIf, required });
    document.getElementById('new-metric-name').value = '';
    document.getElementById('new-metric-opts').value = '';
    if (document.getElementById('new-metric-showif')) document.getElementById('new-metric-showif').value = '';
    if (document.getElementById('new-metric-subtitle')) document.getElementById('new-metric-subtitle').value = '';
    renderScoutingMetrics();
  }

  function removeScoutingMetric(i) {
    const m = scoutingMetrics[i];
    if (isProtectedMetric(m)) {
      const errText = `"${m.name}" is locked (analytics-bound) and cannot be deleted.`;
      const msg = document.getElementById('builder-save-msg');
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = errText; }
      if (typeof showGlobalError === 'function') showGlobalError(errText);
      return;
    }
    pushFormUndo();
    logAudit("Removed field: " + scoutingMetrics[i].name); formDirty = true; scoutingMetrics.splice(i, 1);
    renderScoutingMetrics();
  }
  renderScoutingMetrics();

// --- Audit Log (D1 Persistent) ---
const auditLog = [];
function renderAuditLog() {
  const el = document.getElementById('audit-log-list');
  if (!el) return;
  el.innerHTML = auditLog.map(a =>'<div style="background:var(--surface-2); padding:0.4rem 0.65rem; border-radius:6px; font-size:0.85rem;"><strong>' + escHtml(a.time) + '</strong>— <code>' + escHtml(a.user) + '</code>: ' + escHtml(a.action) + '</div>').join('') || '<span class="muted">No actions logged yet.</span>';
}
function logAudit(action, isSystem) {
  const actor = (isSystem || !currentUserName) ? 'System' : currentUserName;
  auditLog.unshift({ time: new Date().toLocaleTimeString(), user: actor, action });
  renderAuditLog();
  if (isLoggedIn && !simMode) {
    apiFetch('/api/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor, action, is_system: Boolean(isSystem || !currentUserName) }),
      silent: true
    }).catch(() =>{});
  }
}
async function loadAuditLog() {
  try {
    const data = await apiFetch('/api/audit');
    if (data && Array.isArray(data.results)) {
      auditLog.length = 0;
      data.results.forEach(r =>{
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
async function saveScoutingForm() {
  const msg = document.getElementById('builder-save-msg');
  if (!formDirty) {
    msg.style.color = 'var(--muted)';
    msg.textContent = 'No changes to save.';
    return;
  }
  msg.style.color = 'var(--muted)';
  msg.textContent = 'Saving...';
  try {
    await apiFetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scouting_metrics: scoutingMetrics, scouting_metrics_updated_at: new Date().toISOString() })
    });
    formDirty = false;
    formUndoStack.length = 0;
    updateFormUndoBtn();
    msg.style.color = 'var(--green)';
    msg.textContent = '✓ Scouting form changes saved to D1!';
    if (typeof logAudit === 'function') logAudit('Saved Scouting Form Builder changes');
  } catch (err) {
    formDirty = true;
    msg.style.color = 'var(--red)';
    msg.textContent = '✗ Failed to save: ' + (err?.message || 'Error');
  }
}


// --- 4. Role-Gated Team Insights (Pit + Match) ---
  function renderInsightsTrendSvg(series) {
    if (!Array.isArray(series) || !series.length) return '';
    const padL = 40, padR = 16, padT = 16, padB = 34, W = 504, H = 165;
    const rawMax = Math.max(10, ...series.map(p =>Number.isFinite(p.total) ? p.total : 0));
    const yMax = Math.ceil(rawMax / 10) * 10;
    const xFor = idx =>series.length === 1 ? (padL + W / 2) : (padL + (idx / (series.length - 1)) * W);
    const yFor = v =>padT + H - (Math.max(0, Number(v) || 0) / yMax) * H;
    const gridVals = [0, yMax / 2, yMax];
    const gridSvg = gridVals.map(v =>{
      const y = yFor(v).toFixed(1);
      return `<line x1="${padL}" y1="${y}" x2="${padL + W}" y2="${y}" stroke="var(--border)" stroke-dasharray="${v === 0 ? '' : '3 3'}" stroke-width="1" />` +
        `<text x="${padL - 6}" y="${y}" text-anchor="end" dominant-baseline="middle" font-size="11" fill="var(--muted)">${Math.round(v)}</text>`;
    }).join('');
    const ptsFor = key =>series.map((p, i) =>`${xFor(i).toFixed(1)},${yFor(p[key]).toFixed(1)}`).join(' ');
    const linesSvg = series.length > 1
      ? `<polyline points="${ptsFor('auto')}" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="4 3" />` +
        `<polyline points="${ptsFor('tele')}" fill="none" stroke="#10b981" stroke-width="2" />` +
        `<polyline points="${ptsFor('total')}" fill="none" stroke="#38bdf8" stroke-width="2.5" />`
      : '';
    const dotsSvg = series.map((p, i) =>{
      const x = xFor(i).toFixed(1);
      const yA = yFor(p.auto).toFixed(1);
      const yT = yFor(p.tele).toFixed(1);
      const yTot = yFor(p.total).toFixed(1);
      const tip = escHtml(`${p.match} — Total: ${p.total} (Auto: ${p.auto}, Teleop: ${p.tele})${p.hadProblem ? ' [Problem]' : ''}`);
      return `<circle cx="${x}" cy="${yA}" r="3" fill="#f59e0b"><title>${tip}</title></circle>` +
        `<circle cx="${x}" cy="${yT}" r="3" fill="#10b981"><title>${tip}</title></circle>` +
        `<circle cx="${x}" cy="${yTot}" r="4" fill="#38bdf8"><title>${tip}</title></circle>` +
        (p.hadProblem ? `<circle cx="${x}" cy="${yTot}" r="7" fill="none" stroke="#ef4444" stroke-width="2"><title>${tip}</title></circle>` : '');
    }).join('');
    const step = Math.max(1, Math.ceil(series.length / 10));
    const labelsSvg = series.map((p, i) =>{
      const isLast = i === series.length - 1;
      const isStep = (i % step === 0) && (isLast || (series.length - 1 - i) >= step / 2);
      if (!isLast && !isStep) return '';
      return `<text x="${xFor(i).toFixed(1)}" y="${padT + H + 20}" text-anchor="middle" font-size="10.5" fill="var(--muted)">${escHtml(p.match)}</text>`;
    }).join('');
    return `<svg viewBox="0 0 560 215" style="width:100%; height:auto; display:block;" role="img" aria-label="Match-by-Match Score Progression Chart">${gridSvg}${linesSvg}${dotsSvg}${labelsSvg}</svg>`;
  }
  function renderInsights() {
    const role = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
    const allowed = ['admin', 'scouting_lead', 'scout'].includes(role);
    const container = document.getElementById('insights-content');
    if (!container) return;
    if (!allowed) {
      container.innerHTML = `<div class="card" style="border-color:var(--red);">
        <h3>Access Restricted</h3>
        <p class="muted">Your current rank (<code>${escHtml(role)}</code>) does not have permission to view combined Pit &amp; Match Scouting insights.</p>
      </div>`;
      return;
    }
    const team = document.getElementById('insightsTeamSelect')?.value || '';
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    const tbaOprVal = tbaStatsCache[ev]?.oprs?.oprs?.['frc' + team];
    const oprNum = Number.isFinite(tbaOprVal) ? tbaOprVal : null;
    const st = getTeamScoutStats(team);
    const mc = getTeamMaxClimb(team);
    const derived = getTeamDerivedOpr(team, oprNum);
    const split = getTeamDerivedSplit(team, ev);
    const trendHtml = st.trend === 'up'
      ? `<span class="badge badge-ok" title="Last 3 matches vs overall">↑ +${st.trendDelta.toFixed(1)}</span>`
      : st.trend === 'down'
      ? `<span class="badge" style="background:rgba(239,68,68,0.15); color:var(--red); border:1px solid rgba(239,68,68,0.3);" title="Last 3 matches vs overall">↓ ${st.trendDelta.toFixed(1)}</span>`
      : st.trend === 'flat'
      ? '<span class="badge">→ Steady</span>'
      : '';
    const driveSkill = team ? getTeamDriverSkill(team) : null;
    const speedAvg = team ? getTeamSpeedAvg(team) : null;
    const rel = team ? getTeamReliability(team) : null;
    const scoutAvgText = st.count
      ? `<div style="display:flex; gap:0.75rem; flex-wrap:wrap; margin-bottom:0.4rem; font-size:0.88rem;">
          <span><strong>Scout Avg:</strong> ${st.avg.toFixed(2)}</span>
          <span><strong>Std Dev:</strong> ±${st.stdDev.toFixed(1)}</span>
          <span><strong>Matches:</strong> ${st.count}</span>
          ${trendHtml ? `<span>${trendHtml}</span>` : ''}
        </div>
        <div style="display:flex; gap:0.75rem; flex-wrap:wrap; margin-bottom:0.4rem; font-size:0.88rem;">
          <span><strong>Max Climb:</strong> ${escHtml(mc.label)}</span>
          <span><strong>Reliability:</strong> ${rel !== null ? Math.round(rel) + '%' : '—'}</span>
          <span><strong>Drive Skill:</strong> ${driveSkill !== null ? driveSkill.toFixed(1) : '—'}</span>
          <span><strong>Speed:</strong> ${speedAvg !== null ? speedAvg.toFixed(1) : '—'}</span>
        </div>`
      : `<p class="muted" style="font-size:0.88rem; margin-bottom:0.4rem;">No match scouting reports submitted yet for Team ${escHtml(team || '—')}.</p>`;
    const derivedText = derived !== null ? derived.toFixed(2) : '—';
    const mismatches = team ? getPitMatchMismatches(team) : [];
    const mismatchHtml = mismatches.length
      ? `<div style="margin-top:0.5rem; padding:0.45rem 0.65rem; border-radius:6px; background:rgba(245,158,11,0.12); border:1px solid var(--yellow); color:var(--yellow); font-size:0.82rem;"><strong>Pit vs Match Check:</strong> ${mismatches.map(escHtml).join(' · ')}</div>`
      : '';

    const teamPits = pitEntries.filter(e =>String(e.team) === String(team));
    const trendChartCard = (st.series && st.series.length > 0)
      ? `<div class="card" style="margin-top:1.25rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.5rem;">
            <h3 style="margin:0;">Match-by-Match Score Progression — Team ${escHtml(team || '—')}</h3>
            <div style="display:flex; gap:0.7rem; flex-wrap:wrap; font-size:0.78rem; align-items:center;">
              <span style="display:inline-flex; align-items:center; gap:0.25rem;"><span style="width:12px; height:3px; background:#38bdf8; display:inline-block;"></span>Total</span>
              <span style="display:inline-flex; align-items:center; gap:0.25rem;"><span style="width:12px; height:3px; background:#10b981; display:inline-block;"></span>Teleop</span>
              <span style="display:inline-flex; align-items:center; gap:0.25rem;"><span style="width:12px; height:0; border-top:2px dashed #f59e0b; display:inline-block;"></span>Auto</span>
              <span style="display:inline-flex; align-items:center; gap:0.25rem;"><span style="width:9px; height:9px; border-radius:50%; border:2px solid #ef4444; display:inline-block;"></span>Problem</span>
            </div>
          </div>
          ${renderInsightsTrendSvg(st.series)}
        </div>`
      : '';
    container.innerHTML = `<div class="grid-2">
      <div class="card">
        <h3>Scout-Measured Avg OPR — Team ${escHtml(team || '—')}</h3>
        ${scoutAvgText}
        ${st.count ? `<div style="display:flex; gap:0.75rem; flex-wrap:wrap; font-size:0.85rem;">
          <span><strong>Derived OPR:</strong> ${derivedText}</span>
          <span><strong>Auto:</strong> ${split.auto !== null ? split.auto.toFixed(1) : '—'}</span>
          <span><strong>Teleop:</strong> ${split.tele !== null ? split.tele.toFixed(1) : '—'}</span>
        </div>` : ''}
        ${mismatchHtml}
      </div>
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.4rem;">
          <h3 style="margin:0;">TBA Official Data — Team ${escHtml(team || '—')}</h3>
          <button class="btn btn-secondary btn-sm" onclick="loadTBAInsightsForTeam(true)">↻ Refresh TBA</button>
        </div>
        <div id="insights-tba-box" style="font-size:0.88rem;">Select an active event to load TBA OPR / DPR / CCWM &amp; COPRs.</div>
      </div>
    </div>
    <div class="grid-2" style="margin-top:1.25rem;">
      <div class="card">
        <h3>Auto-Path Heatmap — Team ${escHtml(team || '—')}</h3>
        <canvas id="insights-heatmap" width="260" height="130" style="width:100%; max-width:300px; border:1px solid var(--border); border-radius:8px;"></canvas>
      </div>
      <div class="card">
        <h3>Physical Robot Properties (Pit Scouting) — Team ${escHtml(team || '—')}</h3>
        ${(() =>{
          if (!teamPits.length) return '<p class="muted" style="font-size:0.88rem;">No pit scouting report submitted yet for Team ' + escHtml(team || '—') + '.</p>';
          const latest = teamPits[0];
          const pitIdx = pitEntries.indexOf(latest);
          const role = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
          const canEdit = role === 'admin' || role === 'scouting_lead';
          const rows = Object.entries(normalizeDetails(latest.details)).filter(([k, v]) =>k !== '_autoStrokes' && v !== '' && v !== null && v !== undefined && !(Array.isArray(v) && !v.length));
          const propsHtml = rows.length
            ? '<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(180px, 1fr)); gap:0.5rem; margin-top:0.5rem;">' +
              rows.map(([k, v]) =>`<div style="background:var(--surface-2); padding:0.5rem 0.7rem; border-radius:6px; border:1px solid var(--border); font-size:0.85rem;"><div class="muted" style="font-size:0.75rem;">${escHtml(k)}</div><strong>${escHtml(Array.isArray(v) ? v.join(', ') : String(v))}</strong></div>`).join('') +
              '</div>'
            : '<p class="muted" style="font-size:0.88rem;">Pit report recorded, but no properties filled in.</p>';
          const canDelPit = canEdit || (!latest.id && !simMode) || (Boolean(currentUserEmail) && Boolean(latest.scoutEmail) && latest.scoutEmail.toLowerCase() === currentUserEmail.toLowerCase());
          const actionsHtml = `<span style="display:inline-flex; gap:0.25rem; margin-left:0.5rem;">${canEdit ? `<button class="btn btn-secondary btn-sm" onclick="editScoutingEntry('pit', ${pitIdx}, 'ins-pit-edit')">Edit</button>` : ''}${canDelPit ? `<button class="btn btn-secondary btn-sm" onclick="deletePitEntry(${pitIdx})">✕</button>` : ''}</span>`;
          return `${propsHtml}<p class="muted" style="font-size:0.76rem; margin-top:0.5rem; display:flex; align-items:center; flex-wrap:wrap; gap:0.25rem;">Latest pit report by ${escHtml(latest.scout || 'Scout')}${latest.time ? ' • ' + escHtml(latest.time) : ''} ${actionsHtml}</p><div id="ins-pit-edit" style="display:none; margin-top:0.75rem;"></div>`;
        })()}
      </div>
    </div>
    ${trendChartCard}
    <div class="card" style="margin-top:1.25rem;">
      <h3>Match-by-Match Breakdown — Team ${escHtml(team || '—')}</h3>
      ${(() =>{
        const tm = matchEntries.filter(e =>String(e.team) === String(team)).sort((a, b) => matchSortKey(b.match) - matchSortKey(a.match));
        if (!tm.length) return '<p class="muted" style="font-size:0.88rem;">No match scouting entries yet for Team ' + escHtml(team || '—') + '.</p>';
        const role = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
        const canEdit = role === 'admin' || role === 'scouting_lead';
        return '<div style="overflow-x:auto;"><table><thead><tr><th>Match</th><th>Auto</th><th>Teleop</th><th>Climb</th><th>Driver</th><th>Speed</th><th>Problems</th><th>Scout</th><th></th></tr></thead><tbody>' +
          tm.map(m =>{
            const globalIdx = matchEntries.indexOf(m);
            const d = normalizeDetails(m.details);
            const autoL = d['Auto Climb'] && d['Auto Climb'] !== 'None' ? 'A:' + String(d['Auto Climb']).replace('Level ', 'L') : '';
            const teleL = d['Endgame Climb'] && d['Endgame Climb'] !== 'None' ? 'T:' + String(d['Endgame Climb']).replace('Level ', 'L') : '';
            const climb = [autoL, teleL].filter(Boolean).join(', ') || 'None';
            const prob = d['Had problems?'] === 'Yes' ? (Array.isArray(d['Problems']) ? d['Problems'].join(', ') : (d['Problems'] || 'Yes')) : 'No';
            const editBtn = canEdit ? `<button class="btn btn-secondary btn-sm" style="margin-right:0.25rem;" onclick="editScoutingEntry('match', ${globalIdx}, 'ins-det-${globalIdx}')">Edit</button>` : '';
            const mUpper = String(m.match || '').trim().toUpperCase();
            const tbaM = ev && Array.isArray(tbaMatchesCache[ev]) ? tbaMatchesCache[ev].find(tmObj => formatTbaMatchLabel(tmObj).toUpperCase() === mUpper || (tmObj.comp_level === 'sf' && tmObj.match_number === 1 && tmObj.set_number != null && ('P' + tmObj.set_number) === mUpper)) : null;
            const matchHref = getMatchVideoUrl(tbaM, ev);
            const matchCell = matchHref
              ? `<a href="${matchHref}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="color:var(--accent); font-weight:700; text-decoration:none;" title="${tbaM ? 'Open match video / TBA page' : 'Open event results on TBA'}">${escHtml(m.match)} Video</a>`
              : `<strong>${escHtml(m.match)}</strong>`;
            const canDelM = canEdit || (!m.id && !simMode) || (Boolean(currentUserEmail) && Boolean(m.scoutEmail) && m.scoutEmail.toLowerCase() === currentUserEmail.toLowerCase());
            const delBtnM = canDelM ? `<button class="btn btn-secondary btn-sm" onclick="deleteMatchEntry(${globalIdx})">✕</button>` : '';
            return `<tr style="cursor:pointer;" onclick="toggleEntryDetail('ins-det-${globalIdx}')"><td>${matchCell}</td><td>${escHtml(d['Balls in auton'] ?? '—')}</td><td>${escHtml(d['Balls in teleop'] ?? '—')}</td><td>${escHtml(climb)}</td><td>${escHtml(d['Driver effectiveness'] ?? '—')}</td><td>${escHtml(d['Speed'] ?? '—')}</td><td>${escHtml(prob)}</td><td class="muted">${escHtml(m.scout || '')}</td><td onclick="event.stopPropagation()">${editBtn}${delBtnM}</td></tr>` +
              `<tr id="ins-det-${globalIdx}" style="display:none; background:var(--surface-2);"><td colspan="9" style="font-size:0.82rem; padding:0.75rem;">${formatDetailsSummary(m.details)}</td></tr>`;
          }).join('') + '</tbody></table></div>';
      })()}
    </div>`;
    drawHeatmap(team);
    if (typeof loadTBAInsightsForTeam === 'function') loadTBAInsightsForTeam(false);
  }
  renderInsights();

  // --- Comparison, 3-Team & 6-Team Alliance Simulators ---
  function renderComparison() {
    const container = document.getElementById('comparison-content');
    if (!container) return;
    const teamOpts = teams.length
      ? teams.map(t =>`<option value="${escHtml(t.num)}">Team ${escHtml(t.num)} — ${escHtml(t.name)}</option>`).join('')
      : '<option value="">—</option>';
    const numOpts = '<option value="">—</option>' + (teams.length
      ? teams.map(t =>`<option value="${escHtml(t.num)}">${escHtml(t.num)}</option>`).join('')
      : '');
    container.innerHTML = `
      <div class="card">
        <h3>Team Comparison Mode</h3>
        <div style="display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap;">
          <select id="cmp-a" style="width:auto; margin:0;">${teamOpts}</select>
          <span class="muted">vs</span>
          <select id="cmp-b" style="width:auto; margin:0;">${teams.map((t,i)=>'<option value="'+escHtml(t.num)+'" '+(i===1?'selected':'')+'>Team '+escHtml(t.num)+' — '+escHtml(t.name)+'</option>').join('') || '<option value="">—</option>'}</select>
          <button class="btn btn-sm" onclick="runTeamCompare()">Compare</button>
        </div>
        <div id="cmp-out"></div>
      </div>
      <div class="card" style="margin-top:1.25rem;">
        <h3>3-Team Alliance Simulator</h3>
        <p class="muted" style="font-size:0.85rem; margin-bottom:0.75rem;">Pick any 3 teams to see their combined projected Derived OPR.</p>
        <div style="display:flex; gap:0.6rem; align-items:center; flex-wrap:wrap;">
          <select id="sim-t1" onchange="runAllianceSim()" style="width:auto; margin:0;">${numOpts}</select>
          <select id="sim-t2" onchange="runAllianceSim()" style="width:auto; margin:0;">${numOpts}</select>
          <select id="sim-t3" onchange="runAllianceSim()" style="width:auto; margin:0;">${numOpts}</select>
          <div id="sim-result" style="font-size:0.95rem; margin-left:0.5rem;"></div>
        </div>
      </div>
      <div class="card" style="margin-top:1.25rem;">
        <h3>6-Team Match Simulator (Red vs Blue)</h3>
        <p class="muted" style="font-size:0.85rem; margin-bottom:0.75rem;">Simulate a full 3v3 match using Derived OPR.</p>
        <div style="display:flex; gap:1rem; align-items:center; flex-wrap:wrap;">
          <div style="display:flex; flex-direction:column; gap:0.4rem;">
            <div style="display:flex; gap:0.4rem; align-items:center; flex-wrap:wrap;">
              <strong style="color:var(--red); min-width:42px;">Red:</strong>
              <select id="sim-r1" onchange="runMatchSim()" style="width:auto; margin:0;">${numOpts}</select>
              <select id="sim-r2" onchange="runMatchSim()" style="width:auto; margin:0;">${numOpts}</select>
              <select id="sim-r3" onchange="runMatchSim()" style="width:auto; margin:0;">${numOpts}</select>
            </div>
            <div style="display:flex; gap:0.4rem; align-items:center; flex-wrap:wrap;">
              <strong style="color:var(--cyan); min-width:42px;">Blue:</strong>
              <select id="sim-b1" onchange="runMatchSim()" style="width:auto; margin:0;">${numOpts}</select>
              <select id="sim-b2" onchange="runMatchSim()" style="width:auto; margin:0;">${numOpts}</select>
              <select id="sim-b3" onchange="runMatchSim()" style="width:auto; margin:0;">${numOpts}</select>
            </div>
          </div>
          <div id="match-sim-result" style="font-size:0.95rem;"></div>
        </div>
      </div>`;
    runAllianceSim();
    runMatchSim();
  }

  // --- Static TBA Alliances View ---
  const tbaAlliancesCache = {};
  async function renderSetAlliances(forceRefresh) {
    const container = document.getElementById('set-alliances-content');
    if (!container) return;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!ev) {
      container.innerHTML = '<div class="card"><h2>Event Alliances</h2><p class="muted">No active event configured. Select an event in Event Manager.</p></div>';
      return;
    }
    if (forceRefresh || !tbaAlliancesCache[ev] || !isTbaCacheFresh(tbaCacheMeta[ev]?.alliancesAt)) {
      container.innerHTML = '<div class="card"><h2>Event Alliances</h2><p class="muted">Loading alliances from TBA...</p></div>';
      try {
        const res = await fetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=alliances' + (forceRefresh ? '&fresh=1' : ''), { credentials: 'same-origin', ...(forceRefresh ? { cache: 'no-store' } : {}) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json().catch(() =>null);
        tbaAlliancesCache[ev] = Array.isArray(data) ? data : [];
        tbaCacheMeta[ev] = { ...(tbaCacheMeta[ev] || {}), alliancesAt: Date.now() };
      } catch (err) {
        container.innerHTML = `<div class="card"><h2>Event Alliances</h2><p style="color:var(--red);">Failed to load TBA alliances: ${escHtml(err.message)}</p></div>`;
        return;
      }
    }
    if (forceRefresh || !isStatsCacheFresh(tbaStatsCache[ev])) {
      if (typeof loadTBAInsightsForTeam === 'function') await loadTBAInsightsForTeam(Boolean(forceRefresh));
    }
    const alliances = tbaAlliancesCache[ev] || [];
    const oprMap = tbaStatsCache[ev]?.oprs?.oprs || {};
    const fmtTeam = k =>{
      if (!k) return '<span class="muted">—</span>';
      const n = k.replace(/^frc/, '');
      return n === '806' ? '<strong>806</strong>' : escHtml(n);
    };
    container.innerHTML = `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;">
          <div>
            <h2>Event Alliances</h2>
            <p class="muted" style="font-size:0.85rem;">Official TBA playoff alliances for ${escHtml(ev)}. Backup teams are shown but excluded from Projected Derived OPR.</p>
          </div>
          <button class="btn btn-secondary btn-sm" onclick="renderSetAlliances(true)">↻ Refresh</button>
        </div>
        ${!alliances.length ? '<p class="muted">No playoff alliances published on TBA yet for ' + escHtml(ev) + '.</p>' : `
        <div style="overflow-x:auto;">
          <table>
            <thead><tr><th>Alliance</th><th>Captain</th><th>1st Pick</th><th>2nd Pick</th><th>Backup</th><th>Proj. Derived OPR</th></tr></thead>
            <tbody>
              ${alliances.map((a, idx) =>{
                const picks = Array.isArray(a.picks) ? a.picks : [];
                const backupKey = picks[3] || a.backup?.in || '';
                let sum = 0, count = 0;
                picks.slice(0, 3).forEach(k =>{
                  const t = k.replace(/^frc/, '');
                  const oprVal = Number.isFinite(oprMap[k]) ? oprMap[k] : null;
                  const d = getTeamDerivedOpr(t, oprVal, ev);
                  if (d !== null) { sum += d; count++; }
                });
                const backupHtml = backupKey
                  ? `${fmtTeam(backupKey)} <span class="badge badge-warn">Backup</span>`
                  : '<span class="muted">—</span>';
                return `<tr>
                  <td><strong>${escHtml(a.name || ('Alliance ' + (idx + 1)))}</strong></td>
                  <td>${fmtTeam(picks[0])}</td>
                  <td>${fmtTeam(picks[1])}</td>
                  <td>${fmtTeam(picks[2])}</td>
                  <td>${backupHtml}</td>
                  <td>${count ? `<strong>${sum.toFixed(1)}</strong>` : '<span class="muted">—</span>'}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`}
      </div>`;
  }

  // --- Team Leaderboard & Customize Columns ---
  const LEADERBOARD_COLS_META = [
    { key: 'num', label: 'Team #' },
    { key: 'name', label: 'Name' },
    { key: 'rp', label: 'RP' },
    { key: 'scoutAvg', label: 'Scout Avg' },
    { key: 'stdDev', label: 'Std Dev' },
    { key: 'trendDelta', label: 'Trend' },
    { key: 'derivedAuto', label: 'Auto' },
    { key: 'derivedTele', label: 'Teleop' },
    { key: 'derivedOpr', label: 'Derived OPR' },
    { key: 'maxClimb', label: 'Max Climb' },
    { key: 'reliability', label: 'Reliability' },
    { key: 'driveSkill', label: 'Drive Skill' },
    { key: 'speedAvg', label: 'Speed' },
    { key: 'matches', label: 'Matches' },
    { key: 'pitCount', label: 'Pit Reports' },
    { key: 'tbaOpr', label: 'TBA OPR' },
    { key: 'sbEpa', label: 'SB EPA' },
    { key: 'tbaDpr', label: 'TBA DPR' },
    { key: 'defScore', label: 'Defense Score' },
    { key: 'tbaCcwm', label: 'TBA CCWM' }
  ];
  let leaderboardColOrder = LEADERBOARD_COLS_META.map(c =>c.key);
  function applyLeaderboardColOrder(order) {
    if (!Array.isArray(order)) return;
    const valid = new Set(LEADERBOARD_COLS_META.map(c =>c.key));
    const next = order.filter(k =>valid.has(k));
    LEADERBOARD_COLS_META.forEach(c =>{ if (!next.includes(c.key)) next.push(c.key); });
    leaderboardColOrder = next;
  }
  function getOrderedLeaderboardCols() {
    const byKey = Object.fromEntries(LEADERBOARD_COLS_META.map(c =>[c.key, c]));
    return leaderboardColOrder.map(k =>byKey[k]).filter(Boolean);
  }
  function renderCustomizeLeaderboard() {
    const container = document.getElementById('customize-leaderboard-content');
    if (!container) return;
    const cols = getOrderedLeaderboardCols();
    container.innerHTML = `
      <div class="card" style="max-width:600px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;">
          <div>
            <h2>Customize Leaderboard</h2>
            <p class="muted" style="font-size:0.85rem;">Reorder Leaderboard columns. Columns cannot be renamed or deleted.</p>
          </div>
          <div style="display:flex; gap:0.5rem; align-items:center;">
            <span id="lb-order-msg" class="muted" style="font-size:0.82rem;"></span>
            <button class="btn btn-sm" onclick="saveLeaderboardColOrder()">Save Order</button>
          </div>
        </div>
        <div style="display:flex; flex-direction:column; gap:0.4rem;">
          ${cols.map((c, idx) =>`
            <div style="display:flex; justify-content:space-between; align-items:center; background:var(--surface-2); padding:0.45rem 0.7rem; border-radius:6px; border:1px solid var(--border); font-size:0.88rem;">
              <span><strong>${idx + 1}.</strong> ${escHtml(c.label)}</span>
              <div style="display:flex; gap:0.25rem;">
                <button class="btn btn-secondary btn-sm" onclick="moveLeaderboardCol(${idx}, -1)" ${idx === 0 ? 'disabled' : ''}>↑</button>
                <button class="btn btn-secondary btn-sm" onclick="moveLeaderboardCol(${idx}, 1)" ${idx === cols.length - 1 ? 'disabled' : ''}>↓</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>`;
  }
  function moveLeaderboardCol(idx, dir) {
    const swap = idx + dir;
    if (swap < 0 || swap >= leaderboardColOrder.length) return;
    [leaderboardColOrder[idx], leaderboardColOrder[swap]] = [leaderboardColOrder[swap], leaderboardColOrder[idx]];
    renderCustomizeLeaderboard();
  }
  async function saveLeaderboardColOrder() {
    const msgEl = document.getElementById('lb-order-msg');
    try {
      await apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leaderboard_cols: leaderboardColOrder })
      });
      if (msgEl) { msgEl.style.color = 'var(--green)'; msgEl.textContent = '✓ Order saved to D1!'; }
      if (isViewActive('leaderboard')) renderLeaderboard();
    } catch (err) {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = '' + err.message; }
    }
  }

  let leaderboardSort = { col: 'rp', dir: 'desc' };
  function sortLeaderboard(col) {
    if (leaderboardSort.col === col) {
      leaderboardSort.dir = leaderboardSort.dir === 'asc' ? 'desc' : 'asc';
    } else {
      leaderboardSort.col = col;
      leaderboardSort.dir = (col === 'num' || col === 'name') ? 'asc' : 'desc';
    }
    renderLeaderboard();
  }
  function openTeamInInsights(teamNum) {
    const sel = document.getElementById('insightsTeamSelect');
    if (sel) sel.value = String(teamNum);
    const btn = Array.from(document.querySelectorAll('#mainNav .nav-btn')).find(b =>(b.getAttribute('onclick') || '').includes("'insights'"));
    switchView('insights', btn);
  }
  function renderLeaderboard() {
    const thead = document.getElementById('leaderboard-thead');
    const tbody = document.getElementById('leaderboard-tbody');
    const statusEl = document.getElementById('leaderboard-status');
    if (!thead || !tbody) return;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    const oprData = tbaStatsCache[ev]?.oprs || {};
    const rankData = tbaStatsCache[ev]?.rankings || {};
    if (!renderLeaderboard._attemptedEv) renderLeaderboard._attemptedEv = {};
    const lbCanTry = !renderLeaderboard._attemptedEv[ev] || (Date.now() - renderLeaderboard._attemptedEv[ev]) > 30000;
    if (ev && !isStatsCacheFresh(tbaStatsCache[ev]) && !renderLeaderboard._fetching && lbCanTry && typeof loadTBAInsightsForTeam === 'function') {
      renderLeaderboard._fetching = true;
      renderLeaderboard._attemptedEv[ev] = Date.now();
      loadTBAInsightsForTeam(false).finally(() =>{ renderLeaderboard._fetching = false; renderLeaderboard(); });
    }
    const cols = getOrderedLeaderboardCols();
    thead.innerHTML = '<tr>' + cols.map(c =>{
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

    const rows = teams.map(t =>{
      const st = getTeamScoutStats(t.num);
      const split = getTeamDerivedSplit(t.num, ev);
      const mc = getTeamMaxClimb(t.num);
      const rel = getTeamReliability(t.num);
      const pitCount = pitEntries.filter(p =>String(p.team) === String(t.num)).length;
      const tk = 'frc' + t.num;
      const tbaOpr = Number.isFinite(oprData.oprs?.[tk]) ? oprData.oprs[tk] : null;
      const sbTot = tbaStatsCache[ev]?.statbotics?.[String(t.num)]?.total;
      return {
        num: Number(t.num) || 0,
        name: t.name || '',
        rp: Number.isFinite(rankData[tk]) ? rankData[tk] : null,
        scoutAvg: st.avg,
        stdDev: st.stdDev,
        trend: st.trend,
        trendDelta: st.trend !== null ? st.trendDelta : null,
        derivedAuto: split.auto,
        derivedTele: split.tele,
        derivedOpr: getTeamDerivedOpr(t.num, tbaOpr, ev),
        maxClimb: mc.rank >= 0 ? mc.rank : null,
        maxClimbLabel: mc.label,
        reliability: rel,
        driveSkill: getTeamDriverSkill(t.num),
        speedAvg: getTeamSpeedAvg(t.num),
        matches: st.count,
        pitCount,
        tbaOpr,
        sbEpa: Number.isFinite(sbTot) ? sbTot : null,
        tbaDpr: Number.isFinite(oprData.dprs?.[tk]) ? oprData.dprs[tk] : null,
        defScore: getTeamDefenseScore(t.num, ev),
        tbaCcwm: Number.isFinite(oprData.ccwms?.[tk]) ? oprData.ccwms[tk] : null
      };
    });

    const { col, dir } = leaderboardSort;
    rows.sort((a, b) =>{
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

    renderLeaderboard._lastRows = rows;
    if (statusEl) {
      statusEl.textContent = rows.length + ' team(s)' + (ev ? ' · Event: ' + ev : '') + ' · Click any row to open Team Insights';
    }
    const fmt = v =>v === null ? '<span class="muted">—</span>' : v.toFixed(1);
    const fmtTrend = r =>{
      if (r.trend === 'up') return `<span style="color:var(--green);">↑ +${r.trendDelta.toFixed(1)}</span>`;
      if (r.trend === 'down') return `<span style="color:var(--red);">↓ ${r.trendDelta.toFixed(1)}</span>`;
      if (r.trend === 'flat') return '<span class="muted">→ 0.0</span>';
      return '<span class="muted">—</span>';
    };
    const cellFor = (r, key) =>{
      switch (key) {
        case 'num': return `<td style="padding:0.45rem 0.6rem; font-weight:600;">${r.num}</td>`;
        case 'name': return `<td style="padding:0.45rem 0.6rem;">${escHtml(r.name)}</td>`;
        case 'rp': return `<td style="padding:0.45rem 0.6rem;">${r.rp === null ? '<span class="muted">—</span>' : r.rp}</td>`;
        case 'scoutAvg': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.scoutAvg)}</td>`;
        case 'stdDev': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.stdDev)}</td>`;
        case 'trendDelta': return `<td style="padding:0.45rem 0.6rem;">${fmtTrend(r)}</td>`;
        case 'derivedAuto': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.derivedAuto)}</td>`;
        case 'derivedTele': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.derivedTele)}</td>`;
        case 'derivedOpr': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.derivedOpr)}</td>`;
        case 'maxClimb': return `<td style="padding:0.45rem 0.6rem;">${r.maxClimb === null ? '<span class="muted">—</span>' : escHtml(r.maxClimbLabel)}</td>`;
        case 'reliability': return `<td style="padding:0.45rem 0.6rem;">${r.reliability === null ? '<span class="muted">—</span>' : Math.round(r.reliability) + '%'}</td>`;
        case 'driveSkill': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.driveSkill)}</td>`;
        case 'speedAvg': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.speedAvg)}</td>`;
        case 'matches': return `<td style="padding:0.45rem 0.6rem;">${r.matches}</td>`;
        case 'pitCount': return `<td style="padding:0.45rem 0.6rem;">${r.pitCount}</td>`;
        case 'tbaOpr': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.tbaOpr)}</td>`;
        case 'sbEpa': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.sbEpa)}</td>`;
        case 'tbaDpr': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.tbaDpr)}</td>`;
        case 'defScore': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.defScore)}</td>`;
        case 'tbaCcwm': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.tbaCcwm)}</td>`;
        default: return '<td></td>';
      }
    };
    tbody.innerHTML = rows.map(r =>
      '<tr style="border-bottom:1px solid var(--border); cursor:pointer;" onclick="openTeamInInsights(' + r.num + ')">' +
      cols.map(c =>cellFor(r, c.key)).join('') +
      '</tr>'
    ).join('');
  }
  function exportLeaderboardCSV() {
    const rows = renderLeaderboard._lastRows || [];
    if (!rows.length) { showGlobalError('No leaderboard data to export.'); return; }
    const ev = (document.getElementById('eventChooser')?.value || 'all').trim();
    const escCsv = v =>`"${String(v ?? '').replace(/"/g, '""')}"`;
    const cols = getOrderedLeaderboardCols();
    const headers = cols.map(c =>c.label);
    const lines = [headers.map(escCsv).join(',')];
    const f = v =>v === null ? '' : v.toFixed(1);
    const csvVal = (r, key) =>{
      if (key === 'maxClimb') return r.maxClimbLabel;
      if (key === 'reliability') return r.reliability === null ? '' : Math.round(r.reliability);
      if (['num', 'name', 'rp', 'matches', 'pitCount'].includes(key)) return r[key] ?? '';
      return f(r[key]);
    };
    rows.forEach(r =>{
      lines.push(cols.map(c =>csvVal(r, c.key)).map(escCsv).join(','));
    });
    downloadBlob(lines.join('\n'), `frc806_${ev}_leaderboard.csv`, 'text/csv;charset=utf-8;');
  }

  // --- Alliance Picklist (Offense / Defense / DNP) ---
  let pickedTeamsSet = new Set();
  let picklistNotes = {};
  let picklistOverrides = {};
  async function savePicklistState() {
    if (simMode) return;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!ev) return;
    lsSetJson('frc806_cache_picklist_' + ev, { picked: Array.from(pickedTeamsSet), notes: picklistNotes, overrides: picklistOverrides });
    try {
      await apiFetch('/api/picklist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_key: ev, picked: Array.from(pickedTeamsSet), notes: picklistNotes, overrides: picklistOverrides })
      });
    } catch (_) {}
  }
  async function loadPicklist() {
    if (simMode) { renderPicklist(); return; }
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (ev) {
      try {
        const data = await apiFetch('/api/picklist?event=' + encodeURIComponent(ev));
        pickedTeamsSet = new Set((data?.picked || []).map(String));
        picklistNotes = (data?.notes && typeof data.notes === 'object' && !Array.isArray(data.notes)) ? data.notes : {};
        picklistOverrides = (data?.overrides && typeof data.overrides === 'object' && !Array.isArray(data.overrides)) ? data.overrides : {};
        lsSetJson('frc806_cache_picklist_' + ev, { picked: Array.from(pickedTeamsSet), notes: picklistNotes, overrides: picklistOverrides });
      } catch (err) {
        if (err?.isNetworkError) {
          const cached = lsGetJson('frc806_cache_picklist_' + ev, null);
          if (cached) {
            pickedTeamsSet = new Set((cached.picked || []).map(String));
            picklistNotes = (cached.notes && typeof cached.notes === 'object' && !Array.isArray(cached.notes)) ? cached.notes : {};
            picklistOverrides = (cached.overrides && typeof cached.overrides === 'object' && !Array.isArray(cached.overrides)) ? cached.overrides : {};
          }
        }
      }
    } else {
      pickedTeamsSet.clear();
      picklistNotes = {};
      picklistOverrides = {};
    }
    renderPicklist();
  }
  async function togglePicklistTeam(teamNum) {
    const key = String(teamNum);
    if (pickedTeamsSet.has(key)) pickedTeamsSet.delete(key);
    else pickedTeamsSet.add(key);
    renderPicklist();
    await savePicklistState();
  }
  async function clearPicklist() {
    if (pickedTeamsSet.size === 0) return;
    if (!confirm(`Clear all ${pickedTeamsSet.size} picked team(s) from the picklist?`)) return;
    pickedTeamsSet.clear();
    renderPicklist();
    await savePicklistState();
  }
  async function editPicklistNote(teamNum, ev) {
    if (ev) ev.stopPropagation();
    const key = String(teamNum);
    const cur = picklistNotes[key] || '';
    const next = prompt(`Picklist note for Team ${key}:`, cur);
    if (next === null) return;
    if (next.trim()) picklistNotes[key] = next.trim();
    else delete picklistNotes[key];
    renderPicklist();
    await savePicklistState();
  }
  async function togglePicklistDnpOverride(teamNum, isCurrentlyDnp, ev) {
    if (ev) ev.stopPropagation();
    const key = String(teamNum);
    if (picklistOverrides[key]) {
      if (!confirm(`Remove manual DNP override for Team ${key}?`)) return;
      delete picklistOverrides[key];
    } else {
      const mode = isCurrentlyDnp ? 'un-dnp' : 'force-dnp';
      const label = mode === 'un-dnp' ? 'Un-DNP (restore from DNP)' : 'Force DNP';
      const reason = prompt(`Required reason to ${label} Team ${key}:`);
      if (reason === null) return;
      if (!reason.trim()) { showGlobalError('A reason is required to override DNP status.'); return; }
      picklistOverrides[key] = {
        mode,
        reason: reason.trim().slice(0, 200),
        by: currentUserName || currentUserEmail || 'Lead'
      };
    }
    renderPicklist();
    await savePicklistState();
  }
  function renderPicklist() {
    const offEl = document.getElementById('picklist-offense');
    const defEl = document.getElementById('picklist-defense');
    const dnpEl = document.getElementById('picklist-dnp');
    const statusEl = document.getElementById('picklist-status');
    if (!offEl || !defEl || !dnpEl) return;

    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    const oprData = tbaStatsCache[ev]?.oprs || {};
    const oprMap = oprData.oprs || {};
    const dprMap = oprData.dprs || {};
    const ccwmMap = oprData.ccwms || {};
    if (!renderPicklist._attemptedEv) renderPicklist._attemptedEv = {};
    const plCanTry = !renderPicklist._attemptedEv[ev] || (Date.now() - renderPicklist._attemptedEv[ev]) > 30000;
    if (ev && !isStatsCacheFresh(tbaStatsCache[ev]) && !renderPicklist._fetching && plCanTry && typeof loadTBAInsightsForTeam === 'function') {
      renderPicklist._fetching = true;
      renderPicklist._attemptedEv[ev] = Date.now();
      loadTBAInsightsForTeam(false).finally(() =>{ renderPicklist._fetching = false; renderPicklist(); });
    }
    if (!teams.length) {
      if (statusEl) statusEl.textContent = 'No teams loaded. Select an event in Event Manager.';
      offEl.innerHTML = defEl.innerHTML = dnpEl.innerHTML = '<span class="muted" style="font-size:0.84rem;">No teams.</span>';
      return;
    }

    const rankedForTop32 = teams
      .map(t =>{
        const oprVal = Number.isFinite(oprMap['frc' + t.num]) ? oprMap['frc' + t.num] : null;
        return { num: String(t.num), derivedVal: getTeamDerivedOpr(t.num, oprVal, ev) };
      })
      .filter(x =>x.derivedVal !== null && Number.isFinite(x.derivedVal))
      .sort((a, b) =>b.derivedVal - a.derivedVal || (Number(a.num) - Number(b.num)));
    const top32Set = rankedForTop32.length >32 ? new Set(rankedForTop32.slice(0, 32).map(x =>x.num)) : null;
    const top16Set = new Set(rankedForTop32.slice(0, 16).map(x =>x.num));
    const medIdx = Math.floor(rankedForTop32.length / 2);
    const medDerivedOpr = !rankedForTop32.length
      ? null
      : (rankedForTop32.length % 2 !== 0
          ? rankedForTop32[medIdx].derivedVal
          : (rankedForTop32[medIdx - 1].derivedVal + rankedForTop32[medIdx].derivedVal) / 2);

    const safeWeight = (id, fallback) =>{
      const v = parseFloat(document.getElementById(id)?.value ?? String(fallback));
      return Number.isFinite(v) ? v : fallback;
    };
    const wOpr = safeWeight('pw-opr', 1);
    const wAuto = safeWeight('pw-auto', 0);
    const wClimb = safeWeight('pw-climb', 0);
    const wRel = safeWeight('pw-rel', 0);
    const setWVal = (id, v) =>{ const el = document.getElementById(id); if (el) el.textContent = v.toFixed(1); };
    setWVal('pw-opr-val', wOpr); setWVal('pw-auto-val', wAuto); setWVal('pw-climb-val', wClimb); setWVal('pw-rel-val', wRel);
    const customWeightsActive = (wOpr !== 1 || wAuto !== 0 || wClimb !== 0 || wRel !== 0);

    const off = [], def = [], dnp = [];
    teams.forEach(t =>{
      const tm = getTeamOfficialMatches(t.num);
      let offCount = 0, defCount = 0, probCount = 0;
      tm.forEach(m =>{
        const d = normalizeDetails(m.details);
        if (d['Main Role'] === 'Defense/Ferry') defCount++;
        else if (d['Main Role'] === 'Shooting') offCount++;
        if (d['Had problems?'] === 'Yes') probCount++;
      });
      const sc = getTeamScoutStats(t.num);
      const split = getTeamDerivedSplit(t.num, ev);
      const mc = getTeamMaxClimb(t.num);
      const rel = getTeamReliability(t.num);
      const oprVal = Number.isFinite(oprMap['frc' + t.num]) ? oprMap['frc' + t.num] : null;
      const dprVal = Number.isFinite(dprMap['frc' + t.num]) ? dprMap['frc' + t.num] : null;
      const defScore = getTeamDefenseScore(t.num, ev);
      const ccwmVal = Number.isFinite(ccwmMap['frc' + t.num]) ? ccwmMap['frc' + t.num] : null;
      const derivedVal = getTeamDerivedOpr(t.num, oprVal, ev);
      const climbPts = mc.rank >0 ? mc.rank * 10 : 0;
      const relBonus = rel !== null ? (rel / 100) * 20 : 0;
      const weightedScore = (derivedVal !== null ? derivedVal * wOpr : 0) + (split.auto !== null ? split.auto * wAuto : 0) + (climbPts * wClimb) + (relBonus * wRel);
      const sortScore = customWeightsActive ? weightedScore : (derivedVal !== null ? derivedVal : -Infinity);
      const item = { num: t.num, name: t.name, scAvg: sc.avg, trend: sc.trend, trendDelta: sc.trendDelta, mcLabel: mc.label, rel, derivedVal, oprVal, dprVal, defScore, ccwmVal, probCount, sortScore, customScore: customWeightsActive ? weightedScore : null };

      const tmSorted = [...tm].sort((a, b) => matchSortKey(a.match) - matchSortKey(b.match));
      const recentProbCount = tmSorted.slice(-4).filter(m =>normalizeDetails(m.details)['Had problems?'] === 'Yes').length;
      const isTop16 = top16Set.has(String(t.num));
      const goodDefMehOpr = defScore !== null && defScore <= -5 && (derivedVal === null || medDerivedOpr === null || derivedVal <= medDerivedOpr) && !isTop16;
      const isRoleDef = defCount >offCount;
      const isStatsDef = goodDefMehOpr && offCount <= defCount + 1;
      const isDefense = isRoleDef || isStatsDef;
      const dnpReasons = [];
      if (recentProbCount >= 2 || (rel !== null && rel < 65)) dnpReasons.push('reliability');
      if (oprVal !== null && oprVal < 0 && defScore !== null && defScore > 0) dnpReasons.push('neg OPR + pos def');
      if (!isDefense && top32Set && !top32Set.has(String(t.num))) dnpReasons.push('outside top 32');

      const ov = picklistOverrides[String(t.num)] || null;
      if (ov && ov.mode === 'force-dnp') {
        dnpReasons.push('Manual: ' + ov.reason);
        item.manualOverride = ov;
        item.dnpReasons = dnpReasons;
        dnp.push(item);
      } else if (ov && ov.mode === 'un-dnp') {
        item.manualOverride = ov;
        if (isDefense) {
          item.defReason = isRoleDef ? 'role' : 'stats';
          def.push(item);
        } else {
          off.push(item);
        }
      } else if (dnpReasons.length >0) {
        item.dnpReasons = dnpReasons;
        dnp.push(item);
      } else if (isDefense) {
        item.defReason = isRoleDef ? 'role' : 'stats';
        def.push(item);
      } else {
        off.push(item);
      }
    });

    const byScore = (a, b) =>b.sortScore - a.sortScore || (Number(a.num) - Number(b.num));
    const byDefScore = (a, b) =>{
      if (a.defScore !== null && b.defScore !== null) return a.defScore - b.defScore;
      if (a.defScore !== null) return -1;
      if (b.defScore !== null) return 1;
      return byScore(a, b);
    };
    off.sort(byScore); def.sort(byDefScore); dnp.sort(byScore);

    if (statusEl) {
      statusEl.textContent = `${off.length} Offense · ${def.length} Defense · ${dnp.length} DNP · ${pickedTeamsSet.size} Picked` + (ev ? ` · Event: ${ev}` : '');
    }

    renderPicklist._last = { off, def, dnp };
    const effRole = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
    const canNote = effRole === 'admin' || effRole === 'scouting_lead';
    const renderList = (arr, emptyMsg, isInDnp) =>arr.map((item, idx) =>{
      const isPicked = pickedTeamsSet.has(String(item.num));
      const note = picklistNotes[String(item.num)] || '';
      const f = v =>v !== null ? v.toFixed(1) : '—';
      const trendHtml = item.trend === 'up'
        ? `<span style="color:var(--green);">↑ +${item.trendDelta.toFixed(1)}</span>`
        : item.trend === 'down'
        ? `<span style="color:var(--red);">↓ ${item.trendDelta.toFixed(1)}</span>`
        : item.trend === 'flat'
        ? '<span class="muted">→ 0.0</span>'
        : '<span class="muted">—</span>';
      const pillsArr = [];
      if (item.defReason) {
        pillsArr.push(`<span class="badge" style="background:rgba(56,189,248,0.14); color:var(--cyan); border:1px solid rgba(56,189,248,0.3);">${escHtml(item.defReason)}</span>`);
      }
      (item.dnpReasons || []).forEach(r =>{
        const isMan = r.startsWith('Manual: ');
        pillsArr.push(`<span class="badge" style="${isMan ? 'background:rgba(245,158,11,0.14); color:var(--yellow); border:1px solid rgba(245,158,11,0.35);' : 'background:rgba(239,68,68,0.14); color:var(--red); border:1px solid rgba(239,68,68,0.3);'}">${escHtml(r)}</span>`);
      });
      if (item.manualOverride?.mode === 'un-dnp') {
        pillsArr.push(`<span class="badge badge-warn" title="Manually restored from DNP by ${escHtml(item.manualOverride.by || 'Lead')}">Un-DNP: ${escHtml(item.manualOverride.reason)}</span>`);
      }
      const reasonPills = pillsArr.join('');
      const overrideBtn = canNote
        ? `<button class="btn btn-secondary btn-sm" style="padding:0.1rem 0.35rem; font-size:0.72rem; ${item.manualOverride ? 'border-color:var(--yellow); color:var(--yellow);' : ''}" onclick="togglePicklistDnpOverride('${escHtml(item.num)}', ${isInDnp}, event)" title="${item.manualOverride ? 'Clear manual DNP override' : (isInDnp ? 'Restore team from DNP' : 'Force team into DNP')}">${item.manualOverride ? 'Clear Override' : (isInDnp ? 'Un-DNP' : 'DNP')}</button>`
        : '';
      return `<div onclick="togglePicklistTeam('${escHtml(item.num)}')" style="cursor:pointer; background:var(--surface); border:1px solid var(--border); border-radius:6px; padding:0.5rem 0.65rem; ${isPicked ? 'opacity:0.45; text-decoration:line-through;' : ''}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
          <strong>#${idx + 1} Team ${escHtml(item.num)} — ${escHtml(item.name)}</strong>
          <div style="display:flex; gap:0.25rem; align-items:center; flex-wrap:wrap;">
            ${overrideBtn}
            ${canNote ? `<button class="btn btn-secondary btn-sm" style="padding:0.1rem 0.35rem; font-size:0.72rem;" onclick="editPicklistNote('${escHtml(item.num)}', event)" title="Add/edit note">Note</button>` : ''}
            ${isPicked ? '<span class="badge badge-warn">Picked</span>' : ''}
          </div>
        </div>
        <div class="muted" style="font-size:0.78rem; margin-top:0.2rem;">
          ${item.customScore !== null ? `Score: <strong>${f(item.customScore)}</strong> · ` : ''}Derived: <strong>${f(item.derivedVal)}</strong> · Scout Avg: <strong>${f(item.scAvg)}</strong> · Trend: <strong>${trendHtml}</strong> · Climb: <strong>${escHtml(item.mcLabel)}</strong><br/>
          OPR: <strong>${f(item.oprVal)}</strong> · DPR: <strong>${f(item.dprVal)}</strong> · Def Score: <strong>${f(item.defScore)}</strong> · CCWM: <strong>${f(item.ccwmVal)}</strong> · Rel: <strong>${item.rel !== null ? Math.round(item.rel) + '%' : '—'}</strong> · Problems: <strong>${item.probCount}</strong>
        </div>
        ${note ? `<div style="font-size:0.76rem; color:var(--yellow); margin-top:0.2rem;">${escHtml(note)}</div>` : ''}
        ${reasonPills ? `<div style="display:flex; gap:0.25rem; flex-wrap:wrap; margin-top:0.35rem;">${reasonPills}</div>` : ''}
      </div>`;
    }).join('') || `<span class="muted" style="font-size:0.84rem;">${emptyMsg}</span>`;

    offEl.innerHTML = renderList(off, 'No offense teams.', false);
    defEl.innerHTML = renderList(def, 'No defense teams.', false);
    dnpEl.innerHTML = renderList(dnp, 'No DNP teams.', true);
  }
  function resetPicklistWeights() {
    const defaults = { 'pw-opr': '1', 'pw-auto': '0', 'pw-climb': '0', 'pw-rel': '0' };
    Object.entries(defaults).forEach(([id, v]) =>{ const el = document.getElementById(id); if (el) el.value = v; });
    renderPicklist();
  }
  function exportPicklistCSV() {
    const last = renderPicklist._last;
    if (!last) { showGlobalError('Open Picklist first to export.'); return; }
    const ev = (document.getElementById('eventChooser')?.value || 'all').trim();
    const escCsv = v =>`"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['Category', 'Rank', 'Team #', 'Name', 'Picked', 'Derived OPR', 'Scout Avg', 'Max Climb', 'OPR', 'DPR', 'Defense Score', 'CCWM', 'Reliability', 'Problems', 'Note', 'DNP Override'];
    const lines = [headers.map(escCsv).join(',')];
    [['Offense', last.off], ['Defense', last.def], ['DNP', last.dnp]].forEach(([cat, arr]) =>{
      arr.forEach((item, idx) =>{
        const f = v =>v !== null ? v.toFixed(1) : '';
        const ov = picklistOverrides[String(item.num)];
        const ovStr = ov ? `${ov.mode}: ${ov.reason}` : '';
        const relStr = item.rel !== null ? Math.round(item.rel) + '%' : '';
        lines.push([cat, idx + 1, item.num, item.name, pickedTeamsSet.has(String(item.num)) ? 'Yes' : 'No', f(item.derivedVal), f(item.scAvg), item.mcLabel, f(item.oprVal), f(item.dprVal), f(item.defScore), f(item.ccwmVal), relStr, item.probCount, picklistNotes[String(item.num)] || '', ovStr].map(escCsv).join(','));
      });
    });
    downloadBlob(lines.join('\n'), `frc806_${ev}_picklist.csv`, 'text/csv;charset=utf-8;');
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
    const rawScouts = document.getElementById('sched-scouts').value.split(',').map(s =>s.trim()).filter(Boolean);
    const seenScouts = new Set();
    const scouts = rawScouts.filter(s =>{
      const k = s.toLowerCase();
      if (seenScouts.has(k)) return false;
      seenScouts.add(k);
      return true;
    });
    const len = parseInt(document.getElementById('sched-len').value, 10);
    const start = toMins(document.getElementById('sched-start').value);
    const end = toMins(document.getElementById('sched-end').value);
    const lStart = toMins(document.getElementById('sched-lunch-start').value);
    const lEnd = toMins(document.getElementById('sched-lunch-end').value);
    const out = document.getElementById('sched-output');
    const saveBtn = document.getElementById('saveSchedBtn');

    if (scouts.length === 0 || !Number.isFinite(len) || len <= 0 || isNaN(start) || isNaN(end) || start >= end) {
      out.innerHTML = '<p style="color:var(--red);">Please enter at least one scout, a valid shift length, and a valid Start/End time window.</p>';
      if (saveBtn) saveBtn.style.display = 'none';
      return;
    }

    const counts = Object.fromEntries(scouts.map(s =>[s, 0]));
    let lastSlotScouts = new Set();
    const rows = [];

    for (let t = start; t + len <= end; t += len) {
      const slotEnd = t + len;
      const overlapsLunch = !isNaN(lStart) && !isNaN(lEnd) && lStart < lEnd && (t < lEnd && slotEnd >lStart);
      if (overlapsLunch) {
        rows.push({ time: `${fmtTime(t)} – ${fmtTime(slotEnd)}`, isBreak: true });
        lastSlotScouts = new Set();
        continue;
      }

      const needed = Math.min(6, scouts.length);
      const sorted = [...scouts].sort((a, b) =>{
        const aConsec = lastSlotScouts.has(a) ? 1 : 0;
        const bConsec = lastSlotScouts.has(b) ? 1 : 0;
        if (aConsec !== bConsec) return aConsec - bConsec;
        return counts[a] - counts[b];
      });

      const chosen = sorted.slice(0, needed);
      chosen.forEach(s =>counts[s]++);
      lastSlotScouts = new Set(chosen);

      rows.push({
        time: `${fmtTime(t)} – ${fmtTime(slotEnd)}`,
        slots: [0, 1, 2, 3, 4, 5].map(idx =>chosen[idx] || '—')
      });
    }

    if (!rows.length) {
      out.innerHTML = '<p style="color:var(--red);">No shifts fit within that Start/End time window for the selected shift length.</p>';
      if (saveBtn) saveBtn.style.display = 'none';
      return;
    }

    const warn = scouts.length < 6
      ? `<p style="color:var(--yellow); font-size:0.85rem; margin-bottom:0.5rem;">Only ${scouts.length} scouts entered (6 needed per match).</p>`
      : '';

    const makeSelect = (selected) =>`
      <select class="sched-cell-select" onchange="updateRowBusyStates(this.closest('tr'))" style="margin:0; padding:0.25rem 0.4rem; font-size:0.85rem;">
        ${selected === '—' ? '<option value="—" selected>—</option>' : '<option value="—">—</option>'}
        ${scouts.map(s =>`<option value="${escHtml(s)}" ${s === selected ? 'selected' : ''}>${escHtml(s)}</option>`).join('')}
      </select>`;

    out.innerHTML = warn + `
      <table>
        <thead><tr><th>Time Slot</th><th>Red 1</th><th>Red 2</th><th>Red 3</th><th>Blue 1</th><th>Blue 2</th><th>Blue 3</th></tr></thead>
        <tbody>
          ${rows.map(r =>r.isBreak
            ? `<tr><td>${r.time}</td><td colspan="6" style="text-align:center;"><strong>Lunch Break</strong></td></tr>`
            : `<tr><td>${r.time}</td>${r.slots.map(s =>`<td>${makeSelect(s)}</td>`).join('')}</tr>`
          ).join('')}
        </tbody>
      </table>
    `;
    out.querySelectorAll('tbody tr').forEach(tr =>{
      if (tr.querySelector('select.sched-cell-select')) updateRowBusyStates(tr);
    });
    document.getElementById('saveSchedBtn').style.display = 'inline-block';
    document.getElementById('sched-save-msg').textContent = '';
  }

  function updateRowBusyStates(tr) {
    const selects = Array.from(tr.querySelectorAll('select.sched-cell-select'));
    const chosenInRow = selects.map(s =>s.value);
    const rowCounts = {};
    chosenInRow.forEach(v =>{ if (v && v !== '—') rowCounts[v] = (rowCounts[v] || 0) + 1; });

    selects.forEach((sel, myIdx) =>{
      if (sel.value !== '—' && rowCounts[sel.value] >1) {
        sel.style.borderColor = 'var(--red)';
        sel.style.backgroundColor = 'rgba(220,38,38,0.28)';
      } else {
        sel.style.borderColor = '';
        sel.style.backgroundColor = '';
      }
      const busyOthers = new Set(chosenInRow.filter((v, idx) =>idx !== myIdx && v !== '—'));
      Array.from(sel.options).forEach(opt =>{
        if (busyOthers.has(opt.value)) {
          opt.style.backgroundColor = '#dc2626';
          opt.style.color = '#ffffff';
        } else {
          opt.style.backgroundColor = '';
          opt.style.color = '';
        }
      });
    });
  }

  let publishedAssignments = [];
  function parseShiftRangeMins(timeStr) {
    const parseOne = str =>{
      const m = String(str || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
      if (!m) return null;
      let h = Number(m[1]);
      const min = Number(m[2]);
      const ap = (m[3] || '').toUpperCase();
      if (min < 0 || min >= 60) return null;
      if (ap) {
        if (h < 1 || h > 12) return null;
        if (ap === 'PM' && h < 12) h += 12;
        if (ap === 'AM' && h === 12) h = 0;
      } else if (h < 0 || h > 23) {
        return null;
      }
      return h * 60 + min;
    };
    const parts = String(timeStr || '').split(/[-–—]/).map(s =>s.trim());
    if (parts.length < 2) return null;
    const start = parseOne(parts[0]);
    const end = parseOne(parts[1]);
    if (start === null || end === null) return null;
    return { start, end };
  }
  function updateScoutAssignment() {
    const badge = document.getElementById('scout-assignment-badge');
    if (!badge) return;
    if (!currentUserName || publishedAssignments.length === 0) {
      badge.style.display = 'none';
      return;
    }
    const posNames = ['Red 1', 'Red 2', 'Red 3', 'Blue 1', 'Blue 2', 'Blue 3'];
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const found = [];
    publishedAssignments.forEach(row =>{
      const range = parseShiftRangeMins(row.time);
      (row.slots || []).forEach((name, idx) =>{
        if (String(name || '').trim().toLowerCase() === currentUserName.toLowerCase()) {
          found.push({ pos: posNames[idx], time: row.time, range });
        }
      });
    });
    if (found.length > 0) {
      const current = found.find(f => f.range && nowMins >= f.range.start && nowMins < f.range.end);
      const upcoming = found
        .filter(f => f.range && f.range.start > nowMins)
        .sort((a, b) => a.range.start - b.range.start)[0];
      const chosen = current || upcoming || found[0];
      badge.style.display = 'inline-block';
      badge.textContent = `Assigned: ${chosen.pos} (${chosen.time})`;
      const posSel = document.getElementById('matchPosSelect');
      if (posSel) posSel.value = chosen.pos;
    } else {
      badge.style.display = 'none';
    }
  }

  function importScoutSchedulePosition() {
    if (!publishedAssignments.length) {
      showFormMsg('match-msg', 'No scouting schedule has been published yet.', true);
      return;
    }
    if (!currentUserName) {
      showFormMsg('match-msg', 'Could not determine your scout name.', true);
      return;
    }
    const parseTimeToMins = str =>{
      const m = String(str || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
      if (!m) return null;
      let h = Number(m[1]);
      const min = Number(m[2]);
      const ap = (m[3] || '').toUpperCase();
      if (min < 0 || min >= 60) return null;
      if (ap) {
        if (h < 1 || h > 12) return null;
        if (ap === 'PM' && h < 12) h += 12;
        if (ap === 'AM' && h === 12) h = 0;
      } else if (h < 0 || h > 23) {
        return null;
      }
      return h * 60 + min;
    };
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const posNames = ['Red 1', 'Red 2', 'Red 3', 'Blue 1', 'Blue 2', 'Blue 3'];
    const currentRow = publishedAssignments.find(row =>{
      const parts = String(row.time || '').split(/[-–—]/).map(s =>s.trim());
      if (parts.length < 2) return false;
      const start = parseTimeToMins(parts[0]);
      const end = parseTimeToMins(parts[1]);
      if (start === null || end === null) return false;
      return nowMins >= start && nowMins < end;
    });
    if (!currentRow) {
      showFormMsg('match-msg', 'No scouting shift is scheduled for the current time.', true);
      return;
    }
    const idx = (currentRow.slots || []).findIndex(name =>String(name || '').trim().toLowerCase() === currentUserName.toLowerCase());
    if (idx === -1) {
      showFormMsg('match-msg', `You (${currentUserName}) are not scheduled for the current shift (${currentRow.time}).`, true);
      return;
    }
    const posSel = document.getElementById('matchPosSelect');
    if (posSel) posSel.value = posNames[idx];
    showFormMsg('match-msg', `✓ Imported schedule position: ${posNames[idx]} (${currentRow.time}).`, false);
  }

  async function saveSchedule() {
    const out = document.getElementById('sched-output');
    const msg = document.getElementById('sched-save-msg');
    const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
    if (!activeEvent) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = 'No active event configured. Select an event in Event Manager first.'; }
      return;
    }
    let hasDuplicate = false;
    out.querySelectorAll('tbody tr').forEach(tr =>{
      const selects = Array.from(tr.querySelectorAll('select.sched-cell-select'));
      if (selects.length === 6) {
        const vals = selects.map(s =>s.value).filter(v =>v && v !== '—');
        if (new Set(vals).size !== vals.length) hasDuplicate = true;
      }
    });
    if (hasDuplicate) {
      msg.style.color = 'var(--red)';
      msg.textContent = 'Cannot save: duplicate scout(s) in the same time slot (highlighted in red).';
      return;
    }

    const clone = out.cloneNode(true);
    publishedAssignments = [];
    const payloadRows = [];
    clone.querySelectorAll('tbody tr').forEach(tr =>{
      const selects = tr.querySelectorAll('select.sched-cell-select');
      const time = tr.cells[0]?.textContent || '';
      if (selects.length === 6) {
        const slots = Array.from(selects).map(s =>s.value);
        publishedAssignments.push({ time, slots });
        payloadRows.push({
          time_slot: time,
          red1: slots[0] || '', red2: slots[1] || '', red3: slots[2] || '',
          blue1: slots[3] || '', blue2: slots[4] || '', blue3: slots[5] || ''
        });
      } else if (tr.cells.length === 2 && /lunch break/i.test(tr.cells[1]?.textContent || '')) {
        payloadRows.push({
          time_slot: time,
          red1: '__LUNCH_BREAK__', red2: '', red3: '', blue1: '', blue2: '', blue3: ''
        });
      }
    });
    clone.querySelectorAll('select.sched-cell-select').forEach(sel =>{
      const strong = document.createElement('strong');
      strong.textContent = sel.value;
      sel.replaceWith(strong);
    });
    msg.style.color = 'var(--muted)';
    msg.textContent = 'Publishing schedule...';
    try {
      await apiFetch('/api/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: payloadRows })
      });
      document.getElementById('published-schedule-container').innerHTML = clone.innerHTML;
      msg.style.color = 'var(--green)';
      msg.textContent = '✓ Schedule published to Scouting Schedule tab!';
      if (typeof logAudit === 'function') logAudit('Published new Scout Shift Schedule');
      updateScoutAssignment();
    } catch (err) {
      msg.style.color = 'var(--red)';
      msg.textContent = '✗ Failed to publish schedule: ' + (err?.message || 'Error');
    }
  }

  async function deleteCurrentSchedule() {
    const msg = document.getElementById('sched-save-msg');
    if (!publishedAssignments.length) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = 'No published schedule to delete.'; }
      else if (typeof showGlobalError === 'function') showGlobalError('No published schedule to delete.');
      return;
    }
    if (!confirm('Delete the current published scouting schedule from D1?')) return;
    try {
      await apiFetch('/api/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: [] })
      });
      publishedAssignments = [];
      const container = document.getElementById('published-schedule-container');
      if (container) {
        container.innerHTML = '<p class="muted">No schedule published yet. An Admin or Scouting Lead can generate and publish one in Scouting Scheduler.</p>';
      }
      if (typeof updateScoutAssignment === 'function') updateScoutAssignment();
      if (typeof logAudit === 'function') logAudit('Deleted published Scout Shift Schedule');
    } catch (_) {}
  }

// --- 3-Team Alliance Simulator (Derived OPR) ---
function runAllianceSim() {
  const ev = (document.getElementById('eventChooser')?.value || '').trim();
  const oprMap = tbaStatsCache[ev]?.oprs?.oprs || {};
  const out = document.getElementById('sim-result');
  if (!out) return;
  let sum = 0, count = 0;
  ['sim-t1', 'sim-t2', 'sim-t3'].forEach(id =>{
    const teamNum = document.getElementById(id)?.value || '';
    if (!teamNum) return;
    const oprVal = Number.isFinite(oprMap['frc' + teamNum]) ? oprMap['frc' + teamNum] : null;
    const d = getTeamDerivedOpr(teamNum, oprVal, ev);
    if (d !== null) { sum += d; count++; }
  });
  out.innerHTML = count
    ? `Proj. Derived OPR: <strong>${sum.toFixed(1)}</strong>`
    : '<span class="muted">Proj. Derived OPR: —</span>';
}
function runMatchSim() {
  const ev = (document.getElementById('eventChooser')?.value || '').trim();
  const oprMap = tbaStatsCache[ev]?.oprs?.oprs || {};
  const out = document.getElementById('match-sim-result');
  if (!out) return;
  const sumFor = ids =>{
    let sum = 0, count = 0;
    ids.forEach(id =>{
      const t = document.getElementById(id)?.value || '';
      if (!t) return;
      const oprVal = Number.isFinite(oprMap['frc' + t]) ? oprMap['frc' + t] : null;
      const d = getTeamDerivedOpr(t, oprVal, ev);
      if (d !== null) { sum += d; count++; }
    });
    return { sum, count };
  };
  const r = sumFor(['sim-r1', 'sim-r2', 'sim-r3']);
  const b = sumFor(['sim-b1', 'sim-b2', 'sim-b3']);
  if (!r.count && !b.count) {
    out.innerHTML = '<span class="muted">Proj. Winner: —</span>';
    return;
  }
  const winnerLabel = Math.abs(r.sum - b.sum) < 1e-9 ? 'TIE' : (r.sum > b.sum ? 'RED' : 'BLUE');
  out.innerHTML =
    `<span style="color:var(--red);"><strong>Red:</strong> ${r.sum.toFixed(1)}</span> &nbsp;vs&nbsp; ` +
    `<span style="color:var(--cyan);"><strong>Blue:</strong> ${b.sum.toFixed(1)}</span> → ` +
    `<strong>${winnerLabel}</strong>`;
}

let pitDisplaySubtab = 'all';
let pitDisplayRotateTimer = null;
function setPitDisplaySubtab(tab) {
  pitDisplaySubtab = ['all', 'next', 'brief', 'rankings'].includes(tab) ? tab : 'all';
  ['all', 'next', 'brief', 'rankings'].forEach(t =>{
    const btn = document.getElementById('pd-tab-' + t);
    if (btn) btn.className = 'btn btn-sm' + (t === pitDisplaySubtab ? '' : ' btn-secondary');
  });
  const nextEl = document.getElementById('pd-next-panel');
  const briefEl = document.getElementById('pd-brief-card');
  const rankEl = document.getElementById('pd-rankings-card');
  if (nextEl) nextEl.style.display = (pitDisplaySubtab === 'all' || pitDisplaySubtab === 'next') ? '' : 'none';
  if (briefEl) briefEl.style.display = (pitDisplaySubtab === 'all' || pitDisplaySubtab === 'brief') ? '' : 'none';
  if (rankEl) rankEl.style.display = (pitDisplaySubtab === 'all' || pitDisplaySubtab === 'rankings') ? '' : 'none';
}
function togglePitDisplayAutoRotate(enabled) {
  if (pitDisplayRotateTimer) { clearInterval(pitDisplayRotateTimer); pitDisplayRotateTimer = null; }
  if (!enabled) return;
  const order = ['next', 'brief', 'rankings'];
  let idx = Math.max(0, order.indexOf(pitDisplaySubtab));
  setPitDisplaySubtab(order[idx]);
  pitDisplayRotateTimer = setInterval(() =>{
    if (!document.hidden && isViewActive('pitdisplay')) {
      idx = (idx + 1) % order.length;
      setPitDisplaySubtab(order[idx]);
    }
  }, 10000);
}

window._lastPitAllianceTeams = [];
window._lastPitAllianceSide = 'Red';
function redrawPitOverlay() {
  const c = document.getElementById('pd-auto-overlay');
  if (!c || typeof drawMultiAutoOverlay !== 'function') return;
  const palette = ['#f97316', '#22c55e', '#e879f9'];
  const entries = (window._lastPitAllianceTeams || []).slice(0, 3).map((t, i) =>({
    team: String(t),
    alliance: window._lastPitAllianceSide || 'Red',
    color: palette[i % palette.length],
    enabled: true
  }));
  drawMultiAutoOverlay(c, entries);
}

async function refreshPitDisplay() {
  const mEl = document.getElementById('pd-match');
  const qEl = document.getElementById('pd-queue');
  const aEl = document.getElementById('pd-alliance');
  const pEl = document.getElementById('pd-partners');
  const oEl = document.getElementById('pd-opponents');
  const sEl = document.getElementById('pd-sync');
  const rankBody = document.getElementById('pd-rankings-body');
  const ev = (document.getElementById('eventChooser')?.value || '').trim();
  if (!ev) {
    window._lastPitAllianceTeams = [];
    if (mEl) mEl.textContent = '—';
    if (qEl) qEl.textContent = 'Est. Queue: —';
    if (aEl) aEl.textContent = '—';
    if (pEl) pEl.textContent = 'Partners: —';
    if (oEl) oEl.textContent = '—';
    if (sEl) sEl.textContent = 'No active event selected';
    if (rankBody) rankBody.textContent = 'Select an active event to load TBA rankings.';
    return;
  }
  if (!refreshPitDisplay._attemptedEv) refreshPitDisplay._attemptedEv = {};
  const pdCanTry = !refreshPitDisplay._attemptedEv[ev] || (Date.now() - refreshPitDisplay._attemptedEv[ev]) > 30000;
  if (!isStatsCacheFresh(tbaStatsCache[ev]) && pdCanTry && typeof loadTBAInsightsForTeam === 'function') {
    refreshPitDisplay._attemptedEv[ev] = Date.now();
    await loadTBAInsightsForTeam(false);
  }
  if (rankBody) {
    const rankMap = tbaStatsCache[ev]?.rankings || {};
    const oprMap = tbaStatsCache[ev]?.oprs?.oprs || {};
    const ranked = teams.map(t =>({
      num: String(t.num),
      name: t.name || '',
      rp: Number.isFinite(rankMap['frc' + t.num]) ? rankMap['frc' + t.num] : null,
      opr: Number.isFinite(oprMap['frc' + t.num]) ? oprMap['frc' + t.num] : null
    })).sort((a, b) =>{
      const rDiff = (b.rp ?? -Infinity) - (a.rp ?? -Infinity);
      if (rDiff !== 0) return Number.isNaN(rDiff) ? 0 : rDiff;
      const oDiff = (b.opr ?? -Infinity) - (a.opr ?? -Infinity);
      return Number.isNaN(oDiff) ? (Number(a.num) - Number(b.num)) : oDiff;
    });
    if (ranked.length) {
      rankBody.innerHTML = `<div style="overflow-x:auto;"><table><thead><tr><th>#</th><th>Team</th><th>RP</th><th>TBA OPR</th></tr></thead><tbody>${ranked.slice(0, 16).map((r, i) =>`<tr style="${r.num === '806' ? 'background:rgba(56,189,248,0.14); font-weight:700;' : ''}"><td>${i + 1}</td><td>${escHtml(r.num)} — ${escHtml(r.name)}</td><td>${r.rp !== null ? r.rp : '—'}</td><td>${r.opr !== null ? r.opr.toFixed(1) : '—'}</td></tr>`).join('')}</tbody></table></div>`;
    } else {
      rankBody.textContent = 'No ranking data loaded yet.';
    }
  }
  try {
    const res = await fetch('/api/nexus?event=' + encodeURIComponent(ev), { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const nexus = await res.json().catch(() => null);
    const matches = Array.isArray(nexus?.matches) ? nexus.matches : [];
    const normTeams = arr => Array.isArray(arr) ? arr.map(String) : [];
    const next = matches.find(m => m && m.status !== 'On field' && (normTeams(m.redTeams).includes('806') || normTeams(m.blueTeams).includes('806')));
    if (next) {
      const redTeams = normTeams(next.redTeams);
      const blueTeams = normTeams(next.blueTeams);
      const isRed = redTeams.includes('806');
      const allianceTeams = isRed ? redTeams : blueTeams;
      const oppTeams = isRed ? blueTeams : redTeams;
      const pos = allianceTeams.indexOf('806') + 1;
      if (mEl) mEl.textContent = next.label || '—';
      if (qEl) qEl.textContent = 'Status: ' + (next.status || 'Scheduled');
      if (aEl) aEl.textContent = (isRed ? 'RED ' : 'BLUE ') + (pos || '');
      if (pEl) pEl.textContent = 'Partners: ' + allianceTeams.filter(t =>t !== '806').join(', ');
      if (oEl) oEl.textContent = oppTeams.join(' • ');
      const briefEl = document.getElementById('pd-alliance-brief');
      if (briefEl) {
        const oprMap = tbaStatsCache[ev]?.oprs?.oprs || {};
        const renderTeamBrief = t =>{
          const sc = getTeamScoutAvg(t);
          const mc = getTeamMaxClimb(t);
          const rel = getTeamReliability(t);
          const opr = Number.isFinite(oprMap['frc' + t]) ? oprMap['frc' + t].toFixed(1) : '—';
          return `<div style="background:var(--surface-2); padding:0.5rem 0.7rem; border-radius:6px; border:1px solid var(--border); font-size:0.84rem; cursor:pointer;" onclick="openTeamInInsights('${escHtml(t)}')">
            <strong>Team ${escHtml(t)}${t === '806' ? ' (Us)' : ''}</strong><br/>
            <span class="muted">Scout Avg:</span> <strong>${sc.avg !== null ? sc.avg.toFixed(1) : '—'}</strong> ·
            <span class="muted">Climb:</span> <strong>${escHtml(mc.label)}</strong> ·
            <span class="muted">Rel:</span> <strong>${rel !== null ? Math.round(rel) + '%' : '—'}</strong> ·
            <span class="muted">OPR:</span> <strong>${opr}</strong>
          </div>`;
        };
        const palette = ['#f97316', '#22c55e', '#e879f9'];
        const legendHtml = allianceTeams.slice(0, 3).map((t, i) =>{
          const cnt = (teamAutoHistory[String(t)] || []).length;
          return `<span style="display:inline-flex; align-items:center; gap:0.3rem;"><span style="width:10px; height:10px; border-radius:50%; background:${palette[i]}; display:inline-block;"></span><strong>${escHtml(t)}</strong>${cnt ? ` (${cnt})` : ' (no path)'}</span>`;
        }).join('');
        briefEl.innerHTML = `<div class="grid-2">
          <div><div class="muted" style="font-size:0.78rem; margin-bottom:0.35rem;">OUR ALLIANCE (${isRed ? 'RED' : 'BLUE'})</div><div style="display:flex; flex-direction:column; gap:0.4rem;">${allianceTeams.map(renderTeamBrief).join('')}</div></div>
          <div><div class="muted" style="font-size:0.78rem; margin-bottom:0.35rem;">OPPONENTS (${isRed ? 'BLUE' : 'RED'})</div><div style="display:flex; flex-direction:column; gap:0.4rem;">${oppTeams.map(renderTeamBrief).join('')}</div></div>
        </div>
        <div style="margin-top:0.85rem;">
          <div class="muted" style="font-size:0.78rem; margin-bottom:0.35rem;">OUR ALLIANCE AUTO PATH OVERLAY</div>
          <div style="display:flex; gap:0.75rem; flex-wrap:wrap; font-size:0.8rem; margin-bottom:0.4rem;">${legendHtml}</div>
          <canvas id="pd-auto-overlay" width="440" height="220" style="width:100%; max-width:520px; border:1px solid var(--border); border-radius:8px; cursor:default;"></canvas>
        </div>`;
        window._lastPitAllianceTeams = [...allianceTeams];
        window._lastPitAllianceSide = isRed ? 'Red' : 'Blue';
        redrawPitOverlay();
      }
    } else {
      window._lastPitAllianceTeams = [];
      if (mEl) mEl.textContent = '—';
      if (qEl) qEl.textContent = 'No upcoming Team 806 match in Nexus';
      if (aEl) aEl.textContent = '—';
      if (pEl) pEl.textContent = 'Partners: —';
      if (oEl) oEl.textContent = '—';
      const briefEl = document.getElementById('pd-alliance-brief');
      if (briefEl) briefEl.textContent = 'No upcoming Team 806 match in Nexus.';
    }
    if (sEl) sEl.textContent = 'Nexus Sync (' + ev + '): ' + new Date().toLocaleTimeString();
  } catch (_) {
    window._lastPitAllianceTeams = [];
    if (mEl) mEl.textContent = '—';
    if (qEl) qEl.textContent = 'Est. Queue: —';
    if (aEl) aEl.textContent = '—';
    if (pEl) pEl.textContent = 'Partners: —';
    if (oEl) oEl.textContent = '—';
    if (sEl) sEl.textContent = 'Nexus unavailable for ' + ev;
  }
}

setInterval(() =>{
  if (!document.hidden && document.getElementById('view-pitdisplay')?.classList.contains('active')) {
    refreshPitDisplay();
  }
}, 30000);

  const tbaMatchesCache = {};
  const sbMatchesCache = {};
  function formatTbaMatchLabel(m) {
    if (!m) return '';
    if (m.comp_level === 'qm') return 'Q' + m.match_number;
    if (m.comp_level === 'ef') return 'EF' + m.set_number + '-' + m.match_number;
    if (m.comp_level === 'qf') return 'QF' + m.set_number + '-' + m.match_number;
    if (m.comp_level === 'sf') return 'SF' + m.set_number + '-' + m.match_number;
    if (m.comp_level === 'f') return 'F' + m.match_number;
    return String(m.comp_level || '').toUpperCase() + (m.match_number || '');
  }
  async function renderMatchSchedule(forceRefresh) {
    const tbody = document.getElementById('match-schedule-tbody');
    const statusEl = document.getElementById('match-schedule-status');
    if (!tbody) return;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!ev) {
      if (statusEl) statusEl.textContent = 'No active event configured. Select an event in Event Manager.';
      tbody.innerHTML = '<tr><td colspan="5" class="muted">No event selected.</td></tr>';
      if (typeof renderMatchAutoOverlay === 'function') renderMatchAutoOverlay();
      return;
    }

    const meta = tbaCacheMeta[ev] || {};
    if (forceRefresh || !tbaMatchesCache[ev] || !meta.hasVideos || !isTbaCacheFresh(meta.matchesAt)) {
      if (statusEl) statusEl.textContent = 'Loading TBA match schedule...';
      try {
        const res = await fetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=matches' + (forceRefresh ? '&fresh=1' : ''), { credentials: 'same-origin', ...(forceRefresh ? { cache: 'no-store' } : {}) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json().catch(() => null);
        tbaMatchesCache[ev] = Array.isArray(data) ? data : [];
        tbaCacheMeta[ev] = { ...(tbaCacheMeta[ev] || {}), matchesAt: Date.now(), hasVideos: true };
      } catch (err) {
        if (statusEl) statusEl.textContent = 'Failed to load TBA schedule: ' + err.message;
        tbody.innerHTML = `<tr><td colspan="5" style="color:var(--red);">Failed to load TBA schedule: ${escHtml(err.message)}</td></tr>`;
        return;
      }
    }
    if (forceRefresh || !isStatsCacheFresh(tbaStatsCache[ev])) {
      if (typeof loadTBAInsightsForTeam === 'function') await loadTBAInsightsForTeam(Boolean(forceRefresh));
    }
    if (forceRefresh || !sbMatchesCache[ev] || !isTbaCacheFresh(tbaCacheMeta[ev]?.sbMatchesAt)) {
      try {
        const sbRes = await fetch('/api/statbotics?event=' + encodeURIComponent(ev) + '&endpoint=matches' + (forceRefresh ? '&fresh=1' : ''), { credentials: 'same-origin', ...(forceRefresh ? { cache: 'no-store' } : {}) });
        if (sbRes.ok) {
          const sbList = await sbRes.json().catch(() =>null);
          const sbMap = {};
          if (Array.isArray(sbList)) sbList.forEach(sm =>{ if (sm?.key) sbMap[sm.key] = sm; });
          sbMatchesCache[ev] = sbMap;
          tbaCacheMeta[ev] = { ...(tbaCacheMeta[ev] || {}), sbMatchesAt: Date.now() };
        }
      } catch (_) {}
    }

    const only806 = document.getElementById('schedule-only-806')?.checked !== false;
    const matches = [...(tbaMatchesCache[ev] || [])].filter(m =>{
      if (!only806) return true;
      const rKeys = m.alliances?.red?.team_keys || [];
      const bKeys = m.alliances?.blue?.team_keys || [];
      return rKeys.includes('frc806') || bKeys.includes('frc806');
    });
    const order = { qm: 1, ef: 2, qf: 3, sf: 4, f: 5 };
    matches.sort((a, b) =>(order[a.comp_level] || 9) - (order[b.comp_level] || 9) || ((a.set_number || 0) - (b.set_number || 0)) || ((a.match_number || 0) - (b.match_number || 0)));

    if (!matches.length) {
      const scope = only806 ? 'Team 806 ' : '';
      if (statusEl) statusEl.textContent = `No ${scope}TBA matches published yet for ${ev}.`;
      tbody.innerHTML = `<tr><td colspan="5" class="muted">No ${scope}matches scheduled yet.</td></tr>`;
      renderMatchAutoOverlay();
      return;
    }

    const oprMap = tbaStatsCache[ev]?.oprs?.oprs || {};
    const fmtTeams = keys =>(keys || []).map(k =>{
      const n = k.replace(/^frc/, '');
      return n === '806' ? '<strong>806</strong>' : escHtml(n);
    }).join(', ');
    const projWithDef = (ownKeys, oppKeys) =>{
      let sum = 0, hasOpr = false;
      (ownKeys || []).forEach(k =>{
        if (Number.isFinite(oprMap[k])) { sum += oprMap[k]; hasOpr = true; }
      });
      (oppKeys || []).forEach(k =>{
        const defAdj = getTeamDefenseScore(k.replace(/^frc/, ''), ev);
        if (defAdj !== null && defAdj < 0) sum += defAdj;
      });
      return hasOpr ? Math.max(0, sum) : null;
    };
    const wlTag = (us, them) =>{
      if (us === them) return ' <span class="badge badge-warn">Tie</span>';
      return us >them
        ? ' <span class="badge badge-ok">Win</span>'
        : ' <span class="badge" style="background:rgba(239,68,68,0.15); color:var(--red); border:1px solid rgba(239,68,68,0.3);">Loss</span>';
    };

    if (statusEl) statusEl.textContent = `${matches.length}${only806 ? ' Team 806' : ''} match(es) · Event: ${ev}`;
    tbody.innerHTML = matches.map(m =>{
      const lbl = formatTbaMatchLabel(m);
      const rKeys = m.alliances?.red?.team_keys || [];
      const bKeys = m.alliances?.blue?.team_keys || [];
      const isRed806 = rKeys.includes('frc806');
      const isBlue806 = bKeys.includes('frc806');
      const has806 = isRed806 || isBlue806;
      const rWithDef = projWithDef(rKeys, bKeys);
      const bWithDef = projWithDef(bKeys, rKeys);
      const rAct = m.alliances?.red?.score;
      const bAct = m.alliances?.blue?.score;
      const hasAct = Number.isFinite(rAct) && rAct >= 0 && Number.isFinite(bAct) && bAct >= 0;
      const actWL = (hasAct && has806) ? wlTag(isRed806 ? rAct : bAct, isRed806 ? bAct : rAct) : '';
      const actHtml = hasAct
        ? `<span style="color:var(--red); ${rAct >= bAct ? 'font-weight:700;' : ''}">${rAct}</span> - <span style="color:var(--cyan); ${bAct >= rAct ? 'font-weight:700;' : ''}">${bAct}</span>${actWL}`
        : '<span class="muted">—</span>';
      const sbMatch = sbMatchesCache[ev]?.[m.key];
      const rawRedProb = Number.isFinite(sbMatch?.pred?.red_win_prob) ? sbMatch.pred.red_win_prob : null;
      let sbBadge = '';
      if (rawRedProb !== null) {
        if (has806) {
          const sbProb = isBlue806 ? (1 - rawRedProb) : rawRedProb;
          sbBadge = ` <span class="badge" title="Statbotics Win Probability">SB ${Math.round(sbProb * 100)}%</span>`;
        } else {
          const favRed = rawRedProb >= 0.5;
          const pct = Math.round((favRed ? rawRedProb : (1 - rawRedProb)) * 100);
          sbBadge = ` <span class="badge" style="color:${favRed ? 'var(--red)' : 'var(--cyan)'};" title="Statbotics Win Probability">SB ${favRed ? 'R' : 'B'} ${pct}%</span>`;
        }
      }
      const fmtProj = (rVal, bVal, withSb) =>{
        const badge = withSb ? sbBadge : '';
        if (rVal === null || bVal === null) return badge || '<span class="muted">—</span>';
        const wl = has806 ? wlTag(isRed806 ? rVal : bVal, isRed806 ? bVal : rVal) : '';
        return `<span style="color:var(--red);">${rVal.toFixed(0)}</span> - <span style="color:var(--cyan);">${bVal.toFixed(0)}</span>${wl}${badge}`;
      };
      const scoutedCount = matchEntries.filter(e =>String(e.match || '').trim().toUpperCase() === lbl.toUpperCase()).length;
      const scoutAlert = hasAct
        ? (scoutedCount < 6
          ? ` <span class="badge badge-warn" title="Missing scouted robots (${scoutedCount}/6)">${scoutedCount}/6</span>`
          : ` <span class="badge badge-ok" title="All 6 robots scouted">✓ 6/6</span>`)
        : '';
      const matchHref = getMatchVideoUrl(m, ev);
      const matchLink = matchHref
        ? `<a href="${matchHref}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="color:var(--accent); font-weight:700; text-decoration:none;" title="Open match video / TBA page">${escHtml(lbl)} Video</a>`
        : `<strong>${escHtml(lbl)}</strong>`;
      return `<tr style="cursor:pointer;" onclick="selectMatchForOverlay('${escHtml(m.key || lbl)}')" title="Click to preview auto paths in overlay">
        <td>${matchLink}${scoutAlert}</td>
        <td style="${isRed806 ? 'background:rgba(239,68,68,0.14); border-radius:4px;' : ''}">${fmtTeams(rKeys)}</td>
        <td style="${isBlue806 ? 'background:rgba(56,189,248,0.14); border-radius:4px;' : ''}">${fmtTeams(bKeys)}</td>
        <td>${fmtProj(rWithDef, bWithDef, true)}</td>
        <td>${actHtml}</td>
      </tr>`;
    }).join('');
    renderMatchAutoOverlay();
  }

  function drawMultiAutoOverlay(canvas, entries) {
    if (!canvas) return;
    drawRebuiltField(canvas);
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    (entries || []).forEach(({ team, alliance, color, enabled }) =>{
      if (!enabled || !team) return;
      const strokes = teamAutoHistory[String(team)] || [];
      if (!strokes.length) return;
      const targetSide = alliance ? String(alliance).toLowerCase() : null;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      let startPt = null, startFlip = false;
      strokes.forEach(item =>{
        const rawPts = Array.isArray(item) ? item : item?.pts;
        const side = Array.isArray(item) ? null : item?.side;
        if (!Array.isArray(rawPts) || !rawPts.length) return;
        const pts = rawPts
          .filter(pt => Array.isArray(pt) && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])))
          .map(pt => [Number(pt[0]), Number(pt[1])]);
        if (!pts.length) return;
        const flip180 = Boolean(targetSide && side && side !== targetSide);
        const tx = x =>flip180 ? (1 - x) : x;
        const ty = y =>flip180 ? (1 - y) : y;
        if (!startPt) { startPt = pts[0]; startFlip = flip180; }
        if (pts.length === 1) {
          ctx.beginPath();
          ctx.arc(tx(pts[0][0]) * w, ty(pts[0][1]) * h, 4, 0, Math.PI * 2);
          ctx.fill();
          return;
        }
        ctx.beginPath();
        ctx.moveTo(tx(pts[0][0]) * w, ty(pts[0][1]) * h);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(tx(pts[i][0]) * w, ty(pts[i][1]) * h);
        }
        ctx.stroke();
      });
      if (startPt) {
        const sx = (startFlip ? (1 - startPt[0]) : startPt[0]) * w;
        const sy = (startFlip ? (1 - startPt[1]) : startPt[1]) * h;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 11px ui-monospace, monospace';
        const label = String(team);
        const tw = ctx.measureText(label).width;
        const bx = Math.min(w - tw - 12, Math.max(4, sx + 7));
        const by = Math.min(h - 18, Math.max(4, sy - 8));
        ctx.fillStyle = 'rgba(10, 10, 10, 0.84)';
        ctx.fillRect(bx, by, tw + 8, 15);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by, tw + 8, 15);
        ctx.fillStyle = color;
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + 4, by + 8);
      }
      ctx.restore();
    });
  }

  const matchOverlayHiddenTeams = new Set();
  function selectMatchForOverlay(matchKey) {
    const sel = document.getElementById('match-overlay-select');
    if (sel) sel.value = matchKey;
    matchOverlayHiddenTeams.clear();
    renderMatchAutoOverlay(matchKey);
    const card = document.getElementById('match-overlay-card');
    if (card && typeof card.scrollIntoView === 'function') {
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
  function toggleMatchOverlayTeam(teamNum, checked) {
    const key = String(teamNum);
    if (checked) matchOverlayHiddenTeams.delete(key);
    else matchOverlayHiddenTeams.add(key);
    renderMatchAutoOverlay();
  }
  function renderMatchAutoOverlay(forceMatchKey) {
    const sel = document.getElementById('match-overlay-select');
    const sideSel = document.getElementById('match-overlay-side');
    const legendEl = document.getElementById('match-overlay-legend');
    const canvas = document.getElementById('match-overlay-canvas');
    if (!sel || !canvas || !legendEl) return;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    const rawMatches = ev && Array.isArray(tbaMatchesCache[ev]) ? tbaMatchesCache[ev] : [];
    const order = { qm: 1, ef: 2, qf: 3, sf: 4, f: 5 };
    const sorted = [...rawMatches].sort((a, b) =>(order[a.comp_level] || 9) - (order[b.comp_level] || 9) || ((a.set_number || 0) - (b.set_number || 0)) || ((a.match_number || 0) - (b.match_number || 0)));
    if (!sorted.length) {
      sel.innerHTML = '<option value="">No matches loaded</option>';
      legendEl.innerHTML = '<span class="muted">Select an active event with TBA matches to preview alliance auto paths.</span>';
      drawMultiAutoOverlay(canvas, []);
      return;
    }
    const prevVal = forceMatchKey || sel.value;
    sel.innerHTML = sorted.map(m =>{
      const k = m.key || formatTbaMatchLabel(m);
      const rNums = (m.alliances?.red?.team_keys || []).map(x =>x.replace(/^frc/, ''));
      const bNums = (m.alliances?.blue?.team_keys || []).map(x =>x.replace(/^frc/, ''));
      const has806 = rNums.includes('806') || bNums.includes('806');
      return `<option value="${escHtml(k)}">${escHtml(formatTbaMatchLabel(m))}${has806 ? ' ★ 806' : ''} — ${escHtml(rNums.join('/'))} vs ${escHtml(bNums.join('/'))}</option>`;
    }).join('');
    let chosenKey = prevVal && sorted.some(m =>(m.key || formatTbaMatchLabel(m)) === prevVal) ? prevVal : '';
    if (!chosenKey) {
      const next806 = sorted.find(m =>{
        const r = m.alliances?.red?.team_keys || [];
        const b = m.alliances?.blue?.team_keys || [];
        return (m.alliances?.red?.score ?? -1) < 0 && (r.includes('frc806') || b.includes('frc806'));
      }) || sorted.find(m =>(m.alliances?.red?.team_keys || []).includes('frc806') || (m.alliances?.blue?.team_keys || []).includes('frc806')) || sorted[0];
      chosenKey = next806 ? (next806.key || formatTbaMatchLabel(next806)) : '';
    }
    if (chosenKey) sel.value = chosenKey;
    if (forceMatchKey) matchOverlayHiddenTeams.clear();

    const match = sorted.find(m =>(m.key || formatTbaMatchLabel(m)) === sel.value) || sorted[0];
    const rTeams = (match?.alliances?.red?.team_keys || []).map(x =>x.replace(/^frc/, '')).slice(0, 3);
    const bTeams = (match?.alliances?.blue?.team_keys || []).map(x =>x.replace(/^frc/, '')).slice(0, 3);
    let side = sideSel ? sideSel.value : 'red';
    if (!forceMatchKey && !sel.dataset.sideAutoPicked) {
      if (bTeams.includes('806') && sideSel) { side = 'blue'; sideSel.value = 'blue'; }
      sel.dataset.sideAutoPicked = '1';
    }

    const entries = [];
    const singlePal = ['#f97316', '#22c55e', '#e879f9'];
    const redPal = ['#ef4444', '#f97316', '#facc15'];
    const bluePal = ['#38bdf8', '#22c55e', '#a855f7'];
    if (side === 'red') {
      rTeams.forEach((t, i) =>entries.push({ team: t, alliance: 'Red', color: singlePal[i % 3], enabled: !matchOverlayHiddenTeams.has(String(t)) }));
    } else if (side === 'blue') {
      bTeams.forEach((t, i) =>entries.push({ team: t, alliance: 'Blue', color: singlePal[i % 3], enabled: !matchOverlayHiddenTeams.has(String(t)) }));
    } else {
      rTeams.forEach((t, i) =>entries.push({ team: t, alliance: 'Red', color: redPal[i % 3], enabled: !matchOverlayHiddenTeams.has(String(t)) }));
      bTeams.forEach((t, i) =>entries.push({ team: t, alliance: 'Blue', color: bluePal[i % 3], enabled: !matchOverlayHiddenTeams.has(String(t)) }));
    }

    legendEl.innerHTML = entries.map(en =>{
      const cnt = (teamAutoHistory[String(en.team)] || []).length;
      return `<label style="display:inline-flex; align-items:center; gap:0.35rem; margin:0; cursor:pointer; background:var(--surface-2); border:1px solid var(--border); padding:0.25rem 0.55rem; border-radius:999px; font-size:0.8rem;">
        <input type="checkbox" ${en.enabled ? 'checked' : ''} onchange="toggleMatchOverlayTeam('${escHtml(en.team)}', this.checked)" style="width:auto; margin:0;" />
        <span style="width:10px; height:10px; border-radius:50%; background:${en.color}; display:inline-block;"></span>
        <strong>${escHtml(en.team)}</strong>
        <span class="muted">${cnt ? `${cnt} path${cnt === 1 ? '' : 's'}` : 'no auto path'}</span>
      </label>`;
    }).join('');
    drawMultiAutoOverlay(canvas, entries);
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
    strokes.forEach(item =>{
      const rawPts = Array.isArray(item) ? item : item?.pts;
      const side = Array.isArray(item) ? null : item?.side;
      if (!Array.isArray(rawPts) || !rawPts.length) return;
      const flip180 = side === 'blue';
      const pts = rawPts
        .filter(pt => Array.isArray(pt) && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])))
        .map(pt => flip180 ? [1 - Number(pt[0]), 1 - Number(pt[1])] : [Number(pt[0]), Number(pt[1])]);
      if (!pts.length) return;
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
    msg.style.color = '';
    msg.textContent = '';
    if (!key || !/^\d{4}[a-z0-9]+$/.test(key)) {
      msg.style.color = 'var(--red)';
      msg.textContent = 'Invalid TBA event key (expected e.g. 2026nytr).';
      return;
    }
    try {
      const res = await fetch('/api/tba?event=' + encodeURIComponent(key));
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json().catch(() => null);
      if (!data || data.Error) throw new Error(data?.Error || 'Invalid event');
      const tRes = await fetch('/api/tba?event=' + encodeURIComponent(key) + '&endpoint=teams/simple');
      if (!tRes.ok) throw new Error('Could not load event team list (HTTP ' + tRes.status + ')');
      const tList = await tRes.json().catch(() => null);
      if (!Array.isArray(tList) || !tList.some(t =>Number(t.team_number) === 806)) {
        msg.style.color = 'var(--red)';
        msg.textContent = 'Event "' + key + '" does not include Team 806.';
        return;
      }
      teams.length = 0;
      tList.sort((a, b) =>a.team_number - b.team_number).forEach(t =>{
        teams.push({ num: String(t.team_number), name: t.nickname || t.name || ('Team ' + t.team_number) });
      });
      if (typeof renderTeams === 'function') renderTeams();
      if (typeof renderInsights === 'function') renderInsights();
      const sel = document.getElementById('eventChooser');
      if (![...sel.options].some(o =>o.value === key)) {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = key + (data.name ? ' (' + data.name + ')' : '');
        sel.appendChild(opt);
      }
      sel.value = key;
      input.value = '';
      await onEventChange();
      msg.style.color = 'var(--green)';
      msg.textContent = '✓ Added and activated event "' + key + '".';
    } catch (err) {
      msg.style.color = 'var(--red)';
      msg.textContent = 'TBA inaccessible (no API key configured or invalid event "' + key + '").';
    }
  }
  async function deleteSelectedEvent() {
    const sel = document.getElementById('eventChooser');
    const msg = document.getElementById('addEventMsg');
    const ev = (sel?.value || '').trim();
    if (!ev) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = 'Select an event first to delete.'; }
      return;
    }
    if (!confirm('Permanently delete event "' + ev + '" and ALL of its Match Scouting and Pit Scouting data from D1?')) return;
    try {
      await apiFetch('/api/reset?event=' + encodeURIComponent(ev), { method: 'DELETE' });
      const opt = [...sel.options].find(o =>o.value === ev);
      if (opt) opt.remove();
      sel.value = '';
      const wasLocked = lockedEventsSet.delete(ev);
      if (wasLocked) {
        await apiFetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ locked_events: [...lockedEventsSet] }),
          silent: true
        }).catch(() => {});
      }
      if (typeof tbaStatsCache !== 'undefined') delete tbaStatsCache[ev];
      if (typeof tbaCacheMeta !== 'undefined') delete tbaCacheMeta[ev];
      if (typeof tbaMatchesCache !== 'undefined') delete tbaMatchesCache[ev];
      if (typeof sbMatchesCache !== 'undefined') delete sbMatchesCache[ev];
      if (typeof tbaAlliancesCache !== 'undefined') delete tbaAlliancesCache[ev];
      lsRemove('frc806_cache_scout_' + ev);
      lsRemove('frc806_cache_pit_' + ev);
      lsRemove('frc806_cache_teams_' + ev);
      lsRemove('frc806_cache_picklist_' + ev);
      if (typeof pickedTeamsSet !== 'undefined') pickedTeamsSet.clear();
      if (typeof picklistNotes !== 'undefined') picklistNotes = {};
      if (typeof picklistOverrides !== 'undefined') picklistOverrides = {};
      await onEventChange();
      if (msg) { msg.style.color = 'var(--green)'; msg.textContent = '✓ Deleted event "' + ev + '" and its D1 scouting data.'; }
    } catch (err) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = '' + err.message; }
    }
  }
  async function onEventChange(skipSave) {
    const sel = document.getElementById('eventChooser');
    const ev = (sel?.value || '').trim();
    if (simMode) {
      simMode = false;
      const banner = document.getElementById('sim-mode-banner');
      if (banner) banner.style.display = 'none';
    }
    if (ev) { try { localStorage.setItem('frc806_active_event', ev); } catch (_) {} }
    else lsRemove('frc806_active_event');

    if (typeof matchOverlayHiddenTeams !== 'undefined') matchOverlayHiddenTeams.clear();
    const overlaySel = document.getElementById('match-overlay-select');
    if (overlaySel) { delete overlaySel.dataset.sideAutoPicked; overlaySel.value = ''; }
    if (renderLeaderboard._attemptedEv) delete renderLeaderboard._attemptedEv[ev];
    if (renderPicklist._attemptedEv) delete renderPicklist._attemptedEv[ev];
    if (refreshPitDisplay._attemptedEv) delete refreshPitDisplay._attemptedEv[ev];

    if (typeof pickedTeamsSet !== 'undefined') pickedTeamsSet.clear();
    if (typeof picklistNotes !== 'undefined') picklistNotes = {};
    if (typeof picklistOverrides !== 'undefined') picklistOverrides = {};

    if (!skipSave && sel) {
      const events = [...sel.options].filter(o =>o.value).map(o =>({ key: o.value, label: o.textContent }));
      try {
        await apiFetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active_event: ev, events })
        });
      } catch (_) {}
    }

    if (typeof tbaMatchLookup === 'object') {
      Object.keys(tbaMatchLookup).forEach(k =>delete tbaMatchLookup[k]);
    }
    if (ev) {
      let loadedTeams = false;
      try {
        const tRes = await fetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=teams/simple', { credentials: 'same-origin' });
        if (tRes.ok) {
          const tList = await tRes.json().catch(() => null);
          if (Array.isArray(tList)) {
            teams.length = 0;
            tList.sort((a, b) =>a.team_number - b.team_number).forEach(t =>{
              teams.push({ num: String(t.team_number), name: t.nickname || t.name || ('Team ' + t.team_number) });
            });
            lsSetJson('frc806_cache_teams_' + ev, teams);
            loadedTeams = true;
            if (typeof renderTeams === 'function') renderTeams();
          }
        }
      } catch (_) {}
      if (!loadedTeams) {
        const cachedTeams = lsGetJson('frc806_cache_teams_' + ev, null);
        if (Array.isArray(cachedTeams) && cachedTeams.length) {
          teams.length = 0;
          teams.push(...cachedTeams);
          if (typeof renderTeams === 'function') renderTeams();
        }
      }
    } else {
      teams.length = 0;
      if (typeof renderTeams === 'function') renderTeams();
    }

    if (typeof loadD1ScoutingData === 'function') await loadD1ScoutingData(ev);
    if (!skipSave && typeof logAudit === 'function') logAudit('Switched active TBA event to ' + (ev || 'none'));
    if (typeof refreshPitDisplay === 'function') refreshPitDisplay();
    if (typeof updateLockEventBtn === 'function') updateLockEventBtn(ev);
    if (isViewActive('picklist') && typeof loadPicklist === 'function') loadPicklist();
  }

  function downloadBackupJSON() {
    const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
    const msgEl = document.getElementById('backup-msg');
    const inc = id =>document.getElementById(id)?.checked !== false;
    const data = { activeEvent, exportedAt: new Date().toISOString() };
    const included = [];
    if (inc('bk-teams')) { data.teams = teams; included.push('Teams'); }
    if (inc('bk-match')) { data.matchEntries = matchEntries; included.push('Match Entries'); }
    if (inc('bk-pit')) { data.pitEntries = pitEntries; included.push('Pit Reports'); }
    if (inc('bk-forms')) { data.scoutingMetrics = scoutingMetrics; included.push('Scouting Forms'); }
    if (inc('bk-lb')) { data.leaderboardColOrder = leaderboardColOrder; included.push('Leaderboard Order'); }
    if (inc('bk-sched')) { data.publishedAssignments = publishedAssignments; included.push('Schedule'); }
    if (inc('bk-picklist')) { data.picklist = { picked: [...pickedTeamsSet], notes: picklistNotes, overrides: picklistOverrides }; included.push('Picklist'); }
    if (!included.length) {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'Select at least one item to back up.'; }
      return;
    }
    downloadBlob(JSON.stringify(data, null, 2), `frc806_${activeEvent || 'backup'}_${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    if (msgEl) { msgEl.style.color = 'var(--green)'; msgEl.textContent = `✓ Downloaded backup (${included.join(', ')}).`; }
  }

  function restoreBackupJSON(input) {
    if (!input.files || !input.files[0]) return;
    const msgEl = document.getElementById('backup-msg');
    if (simMode) {
      const msg = 'Exit Simulation Mode before restoring a JSON backup to D1.';
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = msg; }
      if (typeof showGlobalError === 'function') showGlobalError(msg);
      input.value = '';
      return;
    }
    const r = new FileReader();
    r.onload = async e =>{
      try {
        const d = JSON.parse(e.target.result);
        const ev = (d.activeEvent || document.getElementById('eventChooser')?.value || '').trim();
        const found = [];
        if (Array.isArray(d.teams) && d.teams.length) found.push(`Teams (${d.teams.length})`);
        if (Array.isArray(d.matchEntries)) found.push(`Match Entries (${d.matchEntries.length})`);
        if (Array.isArray(d.pitEntries)) found.push(`Pit Reports (${d.pitEntries.length})`);
        if (Array.isArray(d.scoutingMetrics) && d.scoutingMetrics.length) found.push('Scouting Forms');
        if (Array.isArray(d.leaderboardColOrder) && d.leaderboardColOrder.length) found.push('Leaderboard Order');
        if (Array.isArray(d.publishedAssignments) && d.publishedAssignments.length) found.push('Schedule');
        if (d.picklist && (Array.isArray(d.picklist.picked) || (d.picklist.notes && typeof d.picklist.notes === 'object') || (d.picklist.overrides && typeof d.picklist.overrides === 'object'))) found.push('Picklist');
        if (!found.length) {
          if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'No recognizable backup sections found in this file.'; }
          return;
        }
        if (!confirm(`Restore [${found.join(', ')}]${ev ? ' for event ' + ev : ''} into D1?`)) return;
        if (msgEl) { msgEl.style.color = 'var(--muted)'; msgEl.textContent = 'Restoring to D1...'; }
        const sectionErrors = [];
        if (Array.isArray(d.teams) && d.teams.length) { teams.length = 0; teams.push(...d.teams); renderTeams(); }
        if (Array.isArray(d.scoutingMetrics) && d.scoutingMetrics.length) {
          scoutingMetrics.length = 0;
          scoutingMetrics.push(...d.scoutingMetrics);
          renderScoutingMetrics();
          await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scouting_metrics: scoutingMetrics }), silent: true }).catch(err => sectionErrors.push('Forms: ' + err.message));
        }
        if (Array.isArray(d.leaderboardColOrder) && d.leaderboardColOrder.length) {
          applyLeaderboardColOrder(d.leaderboardColOrder);
          if (typeof renderCustomizeLeaderboard === 'function') renderCustomizeLeaderboard();
          await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ leaderboard_cols: leaderboardColOrder }), silent: true }).catch(err => sectionErrors.push('Leaderboard cols: ' + err.message));
        }
        if (Array.isArray(d.publishedAssignments) && d.publishedAssignments.length) {
          await apiFetch('/api/schedule', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rows: d.publishedAssignments.map(row =>({ time_slot: row.time, red1: row.slots?.[0] || '', red2: row.slots?.[1] || '', red3: row.slots?.[2] || '', blue1: row.slots?.[3] || '', blue2: row.slots?.[4] || '', blue3: row.slots?.[5] || '' })) }),
            silent: true
          }).catch(err => sectionErrors.push('Schedule: ' + err.message));
          if (typeof loadPublishedSchedule === 'function') await loadPublishedSchedule();
        }
        if (ev && d.picklist && (Array.isArray(d.picklist.picked) || (d.picklist.notes && typeof d.picklist.notes === 'object') || (d.picklist.overrides && typeof d.picklist.overrides === 'object'))) {
          const picked = Array.isArray(d.picklist.picked) ? d.picklist.picked.map(String) : [];
          const notes = (d.picklist.notes && typeof d.picklist.notes === 'object' && !Array.isArray(d.picklist.notes)) ? d.picklist.notes : {};
          const overrides = (d.picklist.overrides && typeof d.picklist.overrides === 'object' && !Array.isArray(d.picklist.overrides)) ? d.picklist.overrides : {};
          pickedTeamsSet.clear();
          picked.forEach(p =>pickedTeamsSet.add(p));
          picklistNotes = { ...notes };
          picklistOverrides = { ...overrides };
          await apiFetch('/api/picklist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event_key: ev, picked, notes, overrides }), silent: true }).catch(err => sectionErrors.push('Picklist: ' + err.message));
          if (typeof renderPicklist === 'function') renderPicklist();
        }
        let mOk = 0, pOk = 0, mFail = 0, pFail = 0, lockedHit = false;
        if (ev && Array.isArray(d.matchEntries)) {
          for (const m of [...d.matchEntries].reverse()) {
            try {
              const res = await fetch('/api/scout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event_key: ev, match_num: m.match, team_num: m.team, position: m.pos || '', data_json: JSON.stringify(m.details || {}) }) });
              if (res.ok) mOk++;
              else { mFail++; if (res.status === 423) lockedHit = true; }
            } catch (_) { mFail++; }
          }
        }
        if (ev && Array.isArray(d.pitEntries)) {
          for (const p of [...d.pitEntries].reverse()) {
            try {
              const res = await fetch('/api/pit', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event_key: ev, team_num: p.team, data_json: JSON.stringify(p.details || {}) }) });
              if (res.ok) pOk++;
              else { pFail++; if (res.status === 423) lockedHit = true; }
            } catch (_) { pFail++; }
          }
        }
        if (typeof loadD1ScoutingData === 'function') await loadD1ScoutingData(ev);
        const failParts = [];
        if (mFail) failParts.push(`${mFail} match failed/skipped`);
        if (pFail) failParts.push(`${pFail} pit failed/skipped`);
        if (lockedHit) failParts.push('event is locked (423)');
        if (sectionErrors.length) failParts.push(...sectionErrors);
        if (msgEl) {
          msgEl.style.color = failParts.length ? 'var(--yellow)' : 'var(--green)';
          msgEl.textContent = `Backup restore finished: ${mOk} match, ${pOk} pit uploaded` + (failParts.length ? ` (${failParts.join('; ')}).` : '.');
        }
      } catch (_) {
        if (msgEl) msgEl.textContent = 'Invalid JSON file.';
      } finally {
        input.value = '';
      }
    };
    r.readAsText(input.files[0]);
  }


  async function undoLastMatch() {
    if (matchEntries.length >0) {
      const entry = matchEntries.shift();
      if (entry && entry.id) {
        try { await apiFetch('/api/scout?id=' + encodeURIComponent(entry.id), { method: 'DELETE' }); } catch (_) {
          matchEntries.unshift(entry);
          return;
        }
      } else if (entry) {
        removeQueuedEntry('/api/scout', entry);
      }
      saveScoutingEventCache((entry?.eventKey || document.getElementById('eventChooser')?.value || '').trim());
    }
    rebuildTeamAutoHistory();
    refreshDependentViews();
    showFormMsg('match-msg', 'Last match submission undone.', true);
  }
  async function undoLastPit() {
    if (pitEntries.length >0) {
      const entry = pitEntries.shift();
      if (entry && entry.id) {
        try { await apiFetch('/api/pit?id=' + encodeURIComponent(entry.id), { method: 'DELETE' }); } catch (_) {
          pitEntries.unshift(entry);
          return;
        }
      } else if (entry) {
        removeQueuedEntry('/api/pit', entry);
      }
      saveScoutingEventCache((entry?.eventKey || document.getElementById('eventChooser')?.value || '').trim());
    }
    refreshDependentViews();
    showFormMsg('pit-msg', 'Last pit submission undone.', true);
  }
  const tbaMatchLookup = {};
  function populateTbaMatchLookup(matches) {
    if (!Array.isArray(matches)) return;
    matches.forEach(m =>{
      const r = (m.alliances?.red?.team_keys || []).map(k =>k.replace(/^frc/, ''));
      const b = (m.alliances?.blue?.team_keys || []).map(k =>k.replace(/^frc/, ''));
      const row = {
        'Red 1': r[0] || '', 'Red 2': r[1] || '', 'Red 3': r[2] || '',
        'Blue 1': b[0] || '', 'Blue 2': b[1] || '', 'Blue 3': b[2] || ''
      };
      const label = formatTbaMatchLabel(m);
      if (label) tbaMatchLookup[label] = row;
      if (m.comp_level === 'sf' && m.match_number === 1 && m.set_number != null) {
        tbaMatchLookup['P' + m.set_number] = row;
      }
    });
  }
  async function importTBASchedule() {
    const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
    if (!activeEvent) {
      showFormMsg('match-msg', 'No active event configured. Ask an Admin to select an event in Event Manager.', true);
      return;
    }
    const matchInput = document.getElementById('matchNumSelect');
    const pos = document.getElementById('matchPosSelect').value;
    let mKey = matchInput.value.trim().toUpperCase();
    if (!mKey || !pos) {
      showFormMsg('match-msg', 'Please enter both Match Number and Position to import from TBA.', true);
      return;
    }
    if (/^\d+$/.test(mKey)) mKey = 'Q' + mKey;
    matchInput.value = mKey;

    if (!tbaMatchLookup[mKey] && Array.isArray(tbaMatchesCache[activeEvent]) && tbaMatchesCache[activeEvent].length && isTbaCacheFresh(tbaCacheMeta[activeEvent]?.matchesAt)) {
      populateTbaMatchLookup(tbaMatchesCache[activeEvent]);
    }
    let row = tbaMatchLookup[mKey];
    if (!row) {
      try {
        const res = await fetch('/api/tba?event=' + encodeURIComponent(activeEvent) + '&endpoint=matches', { credentials: 'same-origin' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const matches = await res.json().catch(() => null);
        if (Array.isArray(matches)) {
          tbaMatchesCache[activeEvent] = matches;
          tbaCacheMeta[activeEvent] = { ...(tbaCacheMeta[activeEvent] || {}), matchesAt: Date.now(), hasVideos: true };
          populateTbaMatchLookup(matches);
        }
        row = tbaMatchLookup[mKey];
      } catch (err) {
        showFormMsg('match-msg', 'Failed to load TBA matches for ' + activeEvent + ': ' + err.message, true);
        return;
      }
    }
    if (!row || !row[pos]) {
      showFormMsg('match-msg', 'Match ' + mKey + ' (' + pos + ') not found in TBA for ' + activeEvent + '.', true);
      return;
    }
    const teamSel = document.getElementById('matchTeamSelect');
    teamSel.value = row[pos];
    const teamLabel = teamSel.options[teamSel.selectedIndex]?.text || ('Team ' + row[pos]);
    showFormMsg('match-msg', '✓ TBA: ' + mKey + ' (' + pos + ') → ' + teamLabel, false);
  }
  function renderPitProgress() {
    const doneSet = new Set(pitEntries.map(e =>e.team));
    const total = teams.length;
    const doneCount = teams.filter(t =>doneSet.has(t.num)).length;
    const pct = total ? Math.round((doneCount / total) * 100) : 0;
    const txt = document.getElementById('pit-progress-text');
    const bar = document.getElementById('pit-progress-bar');
    const list = document.getElementById('pit-progress-list');
    if (txt) txt.textContent = doneCount + ' / ' + total + ' teams (' + pct + '%)';
    if (bar) bar.style.width = pct + '%';
    if (list) list.innerHTML = teams.map(t =>
      '<span class="badge ' + (doneSet.has(t.num) ? 'badge-ok' : 'badge-warn') + '" style="cursor:pointer;" title="Click to select Team ' + escHtml(t.num) + '" onclick="const s=document.getElementById(\'pitTeamSelect\'); if(s){s.value=\'' + escHtml(t.num) + '\';}">' + (doneSet.has(t.num) ? '✓ ' : '○ ') + 'Team ' + escHtml(t.num) + '</span>'
    ).join('');
  }
  renderPitProgress();

  function runTeamCompare() {
    const a = document.getElementById('cmp-a')?.value || '';
    const b = document.getElementById('cmp-b')?.value || '';
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    const oprs = tbaStatsCache[ev]?.oprs || {};
    const fmt = v =>(typeof v === 'number' && Number.isFinite(v)) ? v.toFixed(2) : '—';
    const cardFor = t =>{
      if (!t) return '<div style="background:var(--surface-2); padding:0.75rem; border-radius:8px; border:1px solid var(--border);">Select a team.</div>';
      const sc = getTeamScoutAvg(t);
      const pitCount = pitEntries.filter(e =>String(e.team) === String(t)).length;
      const tKey = 'frc' + t;
      const oprVal = Number.isFinite(oprs.oprs?.[tKey]) ? oprs.oprs[tKey] : null;
      const derived = getTeamDerivedOpr(t, oprVal, ev);
      const sbEpa = tbaStatsCache[ev]?.statbotics?.[String(t)]?.total;
      return `<div style="background:var(--surface-2); padding:0.75rem; border-radius:8px; border:1px solid var(--border);">
        <strong>Team ${escHtml(t)}</strong>
        <p class="muted" style="font-size:0.85rem; margin-top:0.3rem;">
          Derived OPR: <strong>${derived !== null ? derived.toFixed(2) : '—'}</strong> · SB EPA: <strong>${Number.isFinite(sbEpa) ? sbEpa.toFixed(2) : '—'}</strong><br/>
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
  let wbMatchOverlay = null;

  function setWbColor(c) { wbColor = c; }
  function renderWhiteboard() {
    const c = document.getElementById('wbCanvas');
    if (!c) return;
    drawRebuiltField(c);
    const ctx = c.getContext('2d');
    if (wbMatchOverlay) {
      ctx.save();
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textBaseline = 'top';
      const { label, redTeams, blueTeams } = wbMatchOverlay;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(10, 10, 210, 92);
      ctx.fillRect(c.width - 220, 10, 210, 92);
      ctx.fillStyle = '#f87171';
      ctx.fillText(`RED (${label || 'Next'})`, 20, 18);
      redTeams.slice(0, 3).forEach((t, i) =>{
        ctx.fillStyle = String(t) === '806' ? '#fde047' : '#ffffff';
        ctx.fillText(`R${i + 1}: ${t}`, 20, 40 + i * 20);
      });
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`BLUE (${label || 'Next'})`, c.width - 210, 18);
      blueTeams.slice(0, 3).forEach((t, i) =>{
        ctx.fillStyle = String(t) === '806' ? '#fde047' : '#ffffff';
        ctx.fillText(`B${i + 1}: ${t}`, c.width - 210, 40 + i * 20);
      });
      ctx.restore();
    }
    wbStrokes.forEach(s =>{
      if (!Array.isArray(s.pts) || !s.pts.length) return;
      if (s.pts.length === 1) {
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.pts[0][0], s.pts[0][1], 2.5, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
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
  function clearWhiteboard() { wbStrokes = []; wbMatchOverlay = null; renderWhiteboard(); }
  async function loadNextMatchToWhiteboard() {
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!ev) { showGlobalError('Select an active event in Event Manager first.'); return; }
    let overlay = null;
    try {
      const res = await fetch('/api/nexus?event=' + encodeURIComponent(ev), { credentials: 'same-origin', cache: 'no-store' });
      if (res.ok) {
        const nx = await res.json().catch(() => null);
        const normT = arr => Array.isArray(arr) ? arr.map(String) : [];
        const m = (Array.isArray(nx?.matches) ? nx.matches : []).find(x => x && x.status !== 'On field' && (normT(x.redTeams).includes('806') || normT(x.blueTeams).includes('806')));
        if (m) overlay = { label: m.label || 'Next', redTeams: normT(m.redTeams), blueTeams: normT(m.blueTeams) };
      }
    } catch (_) {}
    if (!overlay && Array.isArray(tbaMatchesCache[ev])) {
      const m = tbaMatchesCache[ev].find(x =>{
        const r = x.alliances?.red?.team_keys || [];
        const b = x.alliances?.blue?.team_keys || [];
        const unplayed = (x.alliances?.red?.score ?? -1) < 0;
        return unplayed && (r.includes('frc806') || b.includes('frc806'));
      });
      if (m) {
        overlay = {
          label: formatTbaMatchLabel(m),
          redTeams: (m.alliances?.red?.team_keys || []).map(k =>k.replace(/^frc/, '')),
          blueTeams: (m.alliances?.blue?.team_keys || []).map(k =>k.replace(/^frc/, ''))
        };
      }
    }
    if (!overlay) {
      showGlobalError('No upcoming Team 806 match found in Nexus or TBA.');
      return;
    }
    wbMatchOverlay = overlay;
    renderWhiteboard();
  }
  (function initWhiteboard() {
    const c = document.getElementById('wbCanvas');
    if (!c) return;
    const getPos = (e) =>{
      const r = c.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return [(e.clientX - r.left) * (c.width / r.width), (e.clientY - r.top) * (c.height / r.height)];
    };
    c.addEventListener('pointerdown', e =>{
      const pos = getPos(e);
      if (!pos) return;
      c.setPointerCapture?.(e.pointerId);
      wbDrawing = true;
      wbCurrent = { color: wbColor, pts: [pos] };
      wbStrokes.push(wbCurrent);
      renderWhiteboard();
    });
    c.addEventListener('pointermove', e =>{
      if (!wbDrawing || !wbCurrent) return;
      const pos = getPos(e);
      if (!pos) return;
      wbCurrent.pts.push(pos);
      renderWhiteboard();
    });
    const endWb = () =>{ wbDrawing = false; wbCurrent = null; };
    window.addEventListener('pointerup', endWb);
    c.addEventListener('pointercancel', endWb);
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
    else if (kind === 'statbotics') url = '/api/statbotics?event=' + encodeURIComponent(ev);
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
            const lines = Object.entries(data.counts).map(([tbl, cnt]) =>`${tbl.padEnd(20)} ${cnt} row(s)`);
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
      } else if (kind === 'statbotics') {
        keyStatus = '✓ Public API (No Key Required)';
        if (res.ok && Array.isArray(data)) {
          queryStatus = `✓ Event "${ev}" loaded (${data.length} teams)`;
        } else if (res.status === 404 || (res.ok && (!data || !data.length))) {
          queryStatus = `○ No data published for "${ev}" yet`;
        } else {
          queryStatus = '✗ ' + ((data && (data.error || data.Error)) || `HTTP ${res.status}`);
        }
      } else if (kind === 'auth') {
        keyStatus = '✓ Cloudflare Access';
        queryStatus = (data && data.authenticated)
          ? `✓ Signed in as ${data.email} (${data.role})`
          : '✗ Not authenticated';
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
    if (!confirm('Permanently delete ALL D1 data for Match Scouting, Pit Scouting, and Scouting Schedule?')) return;
    const statusEl = document.getElementById('api-test-status');
    const outEl = document.getElementById('api-test-output');
    try {
      const data = await apiFetch('/api/reset', { method: 'DELETE' });
      resetLocalScoutingState();
      if (statusEl) { statusEl.textContent = '✓ All D1 data deleted.'; statusEl.style.color = 'var(--green)'; }
      if (outEl) outEl.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      if (statusEl) { statusEl.textContent = '✗ Delete failed'; statusEl.style.color = 'var(--red)'; }
      if (outEl) outEl.textContent = err && err.message ? err.message : 'Unknown error';
    }
  }

  let loadD1Seq = 0;
  function hydrateOfflineQueueIntoEntries(ev) {
    if (!ev || simMode || typeof getOfflineQueue !== 'function') return;
    const q = getOfflineQueue();
    for (let i = 0; i < q.length; i++) {
      const item = q[i];
      if (!item || !item.body || item.body.event_key !== ev) continue;
      let details = {};
      try { details = normalizeDetails(JSON.parse(item.body.data_json || '{}')); } catch (_) { details = normalizeDetails(item.body.data_json); }
      const tsMs = Number.isFinite(item.createdAtMs) ? item.createdAtMs : NaN;
      const timeStr = Number.isFinite(tsMs) ? new Date(tsMs).toLocaleTimeString() + ' (Queued)' : 'Queued';
      if (item.url === '/api/scout') {
        const mUp = String(item.body.match_num || '').toUpperCase();
        const pos = String(item.body.position || '');
        const exists = matchEntries.some(e => (item.clientId && e.queueId === item.clientId) || (String(e.match || '').toUpperCase() === mUp && String(e.pos || '') === pos));
        if (!exists) {
          matchEntries.unshift({
            id: null,
            queueId: item.clientId || null,
            eventKey: ev,
            match: item.body.match_num,
            team: item.body.team_num,
            pos,
            scout: item.scout || currentUserName || 'Scout',
            time: timeStr,
            createdAtMs: tsMs,
            details
          });
        }
      } else if (item.url === '/api/pit') {
        const tn = String(item.body.team_num || '');
        const exists = pitEntries.some(e => (item.clientId && e.queueId === item.clientId) || String(e.team) === tn);
        if (!exists) {
          pitEntries.unshift({
            id: null,
            queueId: item.clientId || null,
            eventKey: ev,
            team: tn,
            scout: item.scout || currentUserName || 'Scout',
            time: timeStr,
            createdAtMs: tsMs,
            details
          });
        }
      }
    }
  }
  async function loadD1ScoutingData(eventKey) {
    const seq = ++loadD1Seq;
    const ev = (eventKey !== undefined ? eventKey : (document.getElementById('eventChooser')?.value || '')).trim();
    if (!ev) {
      matchEntries.length = 0;
      pitEntries.length = 0;
      Object.keys(teamAutoHistory).forEach(k =>delete teamAutoHistory[k]);
      refreshDependentViews();
      return;
    }
    try {
      const [mData, pData] = await Promise.all([
        apiFetch('/api/scout?event=' + encodeURIComponent(ev)),
        apiFetch('/api/pit?event=' + encodeURIComponent(ev))
      ]);
      if (seq !== loadD1Seq) return;
      matchEntries.length = 0;
      pitEntries.length = 0;
      if (mData && Array.isArray(mData.results)) {
        mData.results.forEach(r =>{
          let details = {};
          try { details = normalizeDetails(JSON.parse(r.data_json || '{}')); } catch (_) { details = normalizeDetails(r.data_json); }
          matchEntries.push({
            id: r.id,
            eventKey: ev,
            match: r.match_num,
            team: r.team_num,
            pos: r.position,
            scout: r.scout_name || r.scout_email || 'Scout',
            scoutEmail: r.scout_email || '',
            time: formatD1Time(r.created_at),
            createdAtMs: parseD1UtcMs(r.created_at),
            details
          });
        });
      }
      if (pData && Array.isArray(pData.results)) {
        pData.results.forEach(r =>{
          let details = {};
          try { details = normalizeDetails(JSON.parse(r.data_json || '{}')); } catch (_) { details = normalizeDetails(r.data_json); }
          pitEntries.push({
            id: r.id,
            eventKey: ev,
            team: r.team_num,
            scout: r.scout_name || r.scout_email || 'Scout',
            scoutEmail: r.scout_email || '',
            time: formatD1Time(r.created_at),
            createdAtMs: parseD1UtcMs(r.created_at),
            details
          });
        });
      }
      hydrateOfflineQueueIntoEntries(ev);
      saveScoutingEventCache(ev);
      rebuildTeamAutoHistory();
      refreshDependentViews();
    } catch (_) {
      if (seq !== loadD1Seq) return;
      matchEntries.length = 0;
      pitEntries.length = 0;
      const cachedM = lsGetJson('frc806_cache_scout_' + ev, []);
      const cachedP = lsGetJson('frc806_cache_pit_' + ev, []);
      if (Array.isArray(cachedM)) matchEntries.push(...cachedM);
      if (Array.isArray(cachedP)) pitEntries.push(...cachedP);
      hydrateOfflineQueueIntoEntries(ev);
      rebuildTeamAutoHistory();
      refreshDependentViews();
    }
  }

  async function restoreActiveEvent() {
    const sel = document.getElementById('eventChooser');
    if (!sel) return;
    let activeEv = '';
    let settingsOk = false;
    const applySettingsObj = settings =>{
      if (!settings) return;
      if (settings.theme_color && typeof updateTheme === 'function') updateTheme(settings.theme_color, true);
      if (settings.theme_mode && typeof toggleThemeMode === 'function') toggleThemeMode(settings.theme_mode, true);
      if (Array.isArray(settings.scouting_metrics) && settings.scouting_metrics.length) {
        const d1Time = Date.parse(settings.scouting_metrics_updated_at || '') || 0;
        const codeTime = Date.parse(CODE_FORM_UPDATED_AT) || 0;
        if (d1Time > codeTime) {
          scoutingMetrics.length = 0;
          scoutingMetrics.push(...settings.scouting_metrics);
          formUndoStack.length = 0;
          if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
        }
      }
      if (Array.isArray(settings.leaderboard_cols) && typeof applyLeaderboardColOrder === 'function') {
        applyLeaderboardColOrder(settings.leaderboard_cols);
      }
      if (Array.isArray(settings.locked_events)) {
        lockedEventsSet.clear();
        settings.locked_events.forEach(k =>{ if (k) lockedEventsSet.add(String(k)); });
      }
      if (Array.isArray(settings.events)) {
        settings.events.forEach(evObj =>{
          const k = typeof evObj === 'string' ? evObj : evObj.key;
          const lbl = typeof evObj === 'string' ? evObj : (evObj.label || evObj.key);
          if (k && ![...sel.options].some(o =>o.value === k)) {
            const opt = document.createElement('option');
            opt.value = k;
            opt.textContent = lbl;
            sel.appendChild(opt);
          }
        });
      }
    };
    try {
      const settings = await apiFetch('/api/settings');
      settingsOk = true;
      lsSetJson('frc806_cache_settings', settings);
      applySettingsObj(settings);
      if (settings && settings.active_event) activeEv = String(settings.active_event).trim();
    } catch (_) {
      const cached = lsGetJson('frc806_cache_settings', null);
      if (cached) applySettingsObj(cached);
    }

    if (!settingsOk && !activeEv) activeEv = (localStorage.getItem('frc806_active_event') || '').trim();
    if (!activeEv) return;

    if (![...sel.options].some(o =>o.value === activeEv)) {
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
      adminUsersSnapshot = users.map(u =>({ email: u.email, name: (u.name || '').trim(), role: u.role || 'scout' }));
      if (msgEl) msgEl.textContent = users.length + ' user(s) in D1.';
      if (!users.length) {
        listEl.innerHTML = '<p class="muted" style="font-size:0.85rem;">No users yet. Add an email above or wait for team members to sign in.</p>';
        return;
      }
      listEl.innerHTML = users.map((u, idx) =>`
        <div style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center; background:var(--surface-2); padding:0.55rem 0.75rem; border-radius:8px; border:1px solid var(--border);">
          <strong style="min-width:200px; font-size:0.85rem;">${escHtml(u.email)}</strong>
          <input type="text" id="usr-name-${idx}" value="${(u.name || '').replace(/"/g, '&quot;')}" style="width:150px; margin:0; padding:0.3rem 0.5rem; font-size:0.85rem;" />
          <select id="usr-role-${idx}" style="width:auto; margin:0; padding:0.3rem 0.5rem; font-size:0.85rem;">
            <option value="scout" ${u.role === 'scout' ? 'selected' : ''}>Scout</option>
            <option value="scouting_lead" ${u.role === 'scouting_lead' ? 'selected' : ''}>Scouting Lead</option>
            <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
          </select>
          <button class="btn btn-secondary btn-sm" data-email="${escHtml(u.email)}" onclick="deleteAdminUser(this.dataset.email)">Remove</button>
        </div>
      `).join('');
    } catch (err) {
      if (msgEl) msgEl.textContent = '' + (err && err.message ? err.message : 'Failed to load users.');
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
    const updatedLabels = changed.map(u =>u.name ? u.name + ' (' + u.email + ')' : u.email);
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ users: changed })
      });
      showFormMsg('admin-users-banner', '✓ Updated ' + updatedLabels.length + ' user(s): <strong>' + updatedLabels.map(escHtml).join(', ') + '</strong>', false);
      loadAdminUsers();
    } catch (err) {
      showFormMsg('admin-users-banner', 'Failed while saving: ' + err.message, true);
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
      if (msgEl) msgEl.textContent = 'Enter a valid email address.';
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
      if (msgEl) msgEl.textContent = '' + err.message;
    }
  }

  async function importUsersCSV(inputEl) {
    const file = inputEl?.files?.[0];
    const msgEl = document.getElementById('admin-users-msg');
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map(l =>l.trim()).filter(Boolean);
      const batchUsers = [];
      let skipped = 0;
      for (let i = 0; i < lines.length; i++) {
        const parts = (lines[i].match(/("([^"]|"")*"|[^,]*)/g) || []).filter((_, idx) =>idx % 2 === 0).map(s =>s.trim().replace(/^["']|["']$/g, '').replace(/""/g, '"'));
        const email = (parts[0] || '').toLowerCase();
        const name = (parts[1] || '').trim();
        const rawRole = (parts[2] || '').trim().toLowerCase().replace(/\s+/g, '_');
        if (i === 0 && email === 'email') continue;
        if (!email || !email.includes('@')) { skipped++; continue; }
        const existing = adminUsersSnapshot.find(u =>u.email.toLowerCase() === email);
        const validRoles = ['scout', 'scouting_lead', 'admin'];
        const role = validRoles.includes(rawRole) ? rawRole : (existing ? existing.role : 'scout');
        batchUsers.push({ email, name, role });
      }
      if (batchUsers.length) {
        await apiFetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ users: batchUsers })
        });
      }
      if (msgEl) msgEl.textContent = '✓ Imported ' + batchUsers.length + ' user(s)' + (skipped ? ' (' + skipped + ' skipped)' : '') + '.';
      loadAdminUsers();
    } catch (err) {
      if (msgEl) msgEl.textContent = 'CSV import failed: ' + err.message;
    } finally {
      inputEl.value = '';
    }
  }

  function exportUsersCSV() {
    if (!adminUsersSnapshot.length) {
      showGlobalError('No users loaded to export.');
      return;
    }
    const escCsv = v =>`"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = ['Email,Name,Role'];
    adminUsersSnapshot.forEach(u =>{
      lines.push([u.email, u.name, u.role].map(escCsv).join(','));
    });
    downloadBlob(lines.join('\n'), 'frc806_users.csv', 'text/csv;charset=utf-8;');
  }

  async function deleteAdminUser(email) {
    if (!confirm('Remove ' + email + ' from D1 team_users?')) return;
    const msgEl = document.getElementById('admin-users-msg');
    try {
      await apiFetch('/api/users?email=' + encodeURIComponent(email), { method: 'DELETE' });
      if (msgEl) msgEl.textContent = '✓ Removed ' + email;
      loadAdminUsers();
    } catch (err) {
      if (msgEl) msgEl.textContent = '' + err.message;
    }
  }

  async function prefillSchedulerScouts(force = false) {
    const el = document.getElementById('sched-scouts');
    const msg = document.getElementById('sched-save-msg');
    if (!el || (!force && el.value.trim())) return;
    try {
      const data = await apiFetch('/api/users');
      const names = Array.from(new Set(
        (Array.isArray(data?.users) ? data.users : [])
          .filter(u => u.role === 'scout')
          .map(u => (u.name || (u.email ? u.email.split('@')[0] : '')).trim())
          .filter(Boolean)
      ));
      if (names.length) {
        el.value = names.join(', ');
        if (force && msg) { msg.style.color = 'var(--green)'; msg.textContent = `Filled ${names.length} scout(s).`; }
      } else if (force && msg) {
        msg.style.color = 'var(--yellow)';
        msg.textContent = 'No users with role "scout" found in D1.';
      }
    } catch (_) {}
  }

  function getRecentActiveScouts(mins = 20) {
    const active = new Set();
    const cutoff = Date.now() - mins * 60 * 1000;
    [...matchEntries, ...pitEntries].forEach(e =>{
      const name = String(e.scout || '').trim().toLowerCase();
      if (!name) return;
      if (e.time === 'Just now') { active.add(name); return; }
      const ts = Number.isFinite(e.createdAtMs) ? e.createdAtMs : Date.parse(e.time || '');
      if (Number.isFinite(ts) && ts >= cutoff) active.add(name);
    });
    return active;
  }

  async function loadPublishedSchedule() {
    const container = document.getElementById('published-schedule-container');
    if (!container) return;
    const renderRows = rows =>{
      if (!rows.length) {
        publishedAssignments = [];
        container.innerHTML = '<p class="muted">No schedule published yet. An Admin or Scouting Lead can generate and publish one in Scouting Scheduler.</p>';
        if (typeof updateScoutAssignment === 'function') updateScoutAssignment();
        return;
      }
      publishedAssignments = rows
        .filter(r => r.red1 !== '__LUNCH_BREAK__')
        .map(r =>({
          time: r.time_slot,
          slots: [r.red1, r.red2, r.red3, r.blue1, r.blue2, r.blue3]
        }));
      const activeScouts = getRecentActiveScouts(20);
      const fmtSlot = name =>{
        const clean = String(name || '').trim();
        if (!clean) return '<strong>—</strong>';
        const isOnline = activeScouts.has(clean.toLowerCase());
        const dot = isOnline ? ' <span style="color:var(--green);" title="Active (submitted within 20m)">●</span>' : '';
        return `<strong>${escHtml(clean)}</strong>${dot}`;
      };
      container.innerHTML = `<div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse; font-size:0.85rem;">
        <thead><tr style="border-bottom:1px solid var(--border); text-align:left;">
          <th style="padding:0.45rem;">Time</th>
          <th style="padding:0.45rem; color:var(--red);">Red 1</th>
          <th style="padding:0.45rem; color:var(--red);">Red 2</th>
          <th style="padding:0.45rem; color:var(--red);">Red 3</th>
          <th style="padding:0.45rem; color:var(--cyan);">Blue 1</th>
          <th style="padding:0.45rem; color:var(--cyan);">Blue 2</th>
          <th style="padding:0.45rem; color:var(--cyan);">Blue 3</th>
        </tr></thead>
        <tbody>${rows.map(r => r.red1 === '__LUNCH_BREAK__'
          ? `<tr style="border-bottom:1px solid var(--border);"><td style="padding:0.45rem;">${escHtml(r.time_slot)}</td><td colspan="6" style="padding:0.45rem; text-align:center;"><strong>Lunch Break</strong></td></tr>`
          : `<tr style="border-bottom:1px solid var(--border);">
          <td style="padding:0.45rem;">${escHtml(r.time_slot)}</td>
          <td style="padding:0.45rem;">${fmtSlot(r.red1)}</td>
          <td style="padding:0.45rem;">${fmtSlot(r.red2)}</td>
          <td style="padding:0.45rem;">${fmtSlot(r.red3)}</td>
          <td style="padding:0.45rem;">${fmtSlot(r.blue1)}</td>
          <td style="padding:0.45rem;">${fmtSlot(r.blue2)}</td>
          <td style="padding:0.45rem;">${fmtSlot(r.blue3)}</td>
        </tr>`).join('')}</tbody>
      </table></div>`;
      if (typeof updateScoutAssignment === 'function') updateScoutAssignment();
    };
    try {
      const data = await apiFetch('/api/schedule');
      const rows = Array.isArray(data?.results) ? data.results : [];
      if (rows.length) lsSetJson('frc806_cache_schedule', rows);
      else lsRemove('frc806_cache_schedule');
      renderRows(rows);
    } catch (_) {
      const cached = lsGetJson('frc806_cache_schedule', null);
      if (Array.isArray(cached) && cached.length) renderRows(cached);
    }
  }

// --- Persistent Offline Queue & Auto-Sync ---
  let isSyncingOfflineQueue = false;
  function getOfflineQueue() {
    try { return JSON.parse(localStorage.getItem('frc806_offline_queue') || '[]'); } catch (_) { return []; }
  }
  function saveOfflineQueue(q) {
    try { localStorage.setItem('frc806_offline_queue', JSON.stringify(q)); } catch (_) {}
    updateNetworkStatus(isOffline);
  }
  function enqueueOfflineItem(url, body) {
    const q = getOfflineQueue();
    const clientId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    q.push({ clientId, url, body, scout: currentUserName || 'Scout', createdAtMs: Date.now() });
    saveOfflineQueue(q);
    return clientId;
  }
  async function syncOfflineQueue() {
    if (simMode || isSyncingOfflineQueue) return;
    const q = getOfflineQueue();
    if (!q.length) return;
    isSyncingOfflineQueue = true;
    updateNetworkStatus(!navigator.onLine);
    const remaining = [];
    let syncedMatches = 0;
    let syncedPits = 0;
    let dropped = 0;
    let lockedDropped = 0;
    const syncedTeams = [];
    try {
      for (const item of q) {
        try {
          await apiFetch(item.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(item.body),
            silent: true
          });
          if (item.url === '/api/scout') syncedMatches++;
          else if (item.url === '/api/pit') syncedPits++;
          if (item.body && item.body.team_num) syncedTeams.push('Team ' + item.body.team_num);
        } catch (err) {
          if (err?.isNetworkError || err?.status === 401 || (err?.status >= 500)) {
            remaining.push(item);
          } else {
            dropped++;
            if (err?.status === 423) lockedDropped++;
          }
        }
      }
      saveOfflineQueue(remaining);
      const totalSynced = syncedMatches + syncedPits;
      if (totalSynced >0) {
        const parts = [];
        if (syncedMatches) parts.push(`${syncedMatches} match report(s)`);
        if (syncedPits) parts.push(`${syncedPits} pit report(s)`);
        const teamSummary = syncedTeams.length ? ` (${[...new Set(syncedTeams)].join(', ')})` : '';
        const msg = `✓ Back online! Auto-synced ${parts.join(' & ')} to D1${teamSummary}.`;
        showSyncNotification(msg);
        if (typeof loadD1ScoutingData === 'function') await loadD1ScoutingData();
      }
      if (dropped >0 && typeof showGlobalError === 'function') {
        const lockNote = lockedDropped ? ` (${lockedDropped} because event is locked/read-only)` : '';
        showGlobalError(`Dropped ${dropped} queued submission(s) rejected by the server${lockNote}.`);
      }
    } finally {
      isSyncingOfflineQueue = false;
      updateNetworkStatus(!navigator.onLine);
    }
  }

  function setQueueBadges(label, cls) {
    ['queue-badge', 'pit-queue-badge'].forEach(id =>{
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
      ? (qLen >0 ? `Offline (Queued: ${qLen})` : 'Offline')
      : (qLen >0 ? (isSyncingOfflineQueue ? `Syncing ${qLen}...` : `${qLen} Queued (Auto-sync)`) : 'Online');
    setQueueBadges(label, (isOffline || qLen >0) ? 'badge badge-warn' : 'badge badge-ok');
    const hdrBadge = document.getElementById('header-queue-badge');
    if (hdrBadge) {
      if (isOffline || qLen >0) {
        hdrBadge.textContent = isOffline
          ? (qLen >0 ? `Offline · ${qLen} Queued` : 'Offline')
          : (isSyncingOfflineQueue ? `Syncing ${qLen}...` : `${qLen} Queued (Auto-sync)`);
        hdrBadge.className = 'badge badge-warn';
        hdrBadge.style.display = '';
      } else {
        hdrBadge.style.display = 'none';
      }
    }
  }

  window.addEventListener('offline', () =>{
    updateNetworkStatus(true);
  });
  window.addEventListener('online', () =>{
    updateNetworkStatus(false);
    if (isLoggedIn) syncOfflineQueue();
  });
  document.addEventListener('visibilitychange', () =>{
    if (!document.hidden && isLoggedIn && navigator.onLine && !simMode && getOfflineQueue().length >0) {
      syncOfflineQueue();
    }
  });
  setInterval(() =>{
    if (!document.hidden && isLoggedIn && navigator.onLine && !simMode && !isSyncingOfflineQueue && getOfflineQueue().length >0) {
      syncOfflineQueue();
    }
  }, 15000);
  document.addEventListener('DOMContentLoaded', () =>{
    updateNetworkStatus(!navigator.onLine);
  });

// --- Cached TBA OPR / DPR / CCWM / COPRs for Team Insights (5-minute cache) ---

  function getMatchVideoUrl(m, ev) {
    const vids = Array.isArray(m?.videos) ? m.videos : [];
    const yt = vids.find(v =>v && v.type === 'youtube' && v.key);
    if (yt) return `https://www.youtube.com/watch?v=${encodeURIComponent(yt.key)}`;
    if (m?.key) return `https://www.thebluealliance.com/match/${encodeURIComponent(m.key)}`;
    return ev ? `https://www.thebluealliance.com/event/${encodeURIComponent(ev)}#results` : '';
  }

  async function loadTBAInsightsForTeam(forceRefresh) {
    const box = document.getElementById('insights-tba-box');
    const team = (document.getElementById('insightsTeamSelect')?.value || '').trim();
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!ev) {
      const msg = 'No active event configured. Select an event in Event Manager first.';
      if (box) box.innerHTML = forceRefresh ? `<span style="color:var(--red); font-weight:600;">${msg}</span>` : msg;
      if (forceRefresh) showGlobalError(msg);
      return;
    }

    const cached = tbaStatsCache[ev];
    const isFresh = isStatsCacheFresh(cached);
    if (!isFresh || forceRefresh) {
      if (box) box.textContent = 'Loading TBA stats...';
      const qsFresh = forceRefresh ? '&fresh=1' : '';
      const fOpts = forceRefresh ? { credentials: 'same-origin', cache: 'no-store' } : { credentials: 'same-origin' };
      const meta = tbaCacheMeta[ev] || {};
      const needMatches = !tbaMatchesCache[ev] || !meta.hasVideos || !isTbaCacheFresh(meta.matchesAt) || forceRefresh;
      try {
        const [oprsRes, coprsRes, rankRes, sbRes, matchesRes] = await Promise.all([
          fetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=oprs' + qsFresh, fOpts).catch(() => null),
          fetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=coprs' + qsFresh, fOpts).catch(() => null),
          fetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=rankings' + qsFresh, fOpts).catch(() => null),
          fetch('/api/statbotics?event=' + encodeURIComponent(ev) + qsFresh, fOpts).catch(() => null),
          needMatches
            ? fetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=matches' + qsFresh, fOpts).catch(() => null)
            : Promise.resolve(null)
        ]);
        if (matchesRes && matchesRes.ok) {
          const mList = await matchesRes.json().catch(() => null);
          if (Array.isArray(mList)) {
            tbaMatchesCache[ev] = mList;
            tbaCacheMeta[ev] = { ...(tbaCacheMeta[ev] || {}), matchesAt: Date.now(), hasVideos: true };
          }
        }
        const oprs = (oprsRes && oprsRes.ok) ? await oprsRes.json().catch(() => null) : null;
        const coprs = (coprsRes && coprsRes.ok) ? await coprsRes.json().catch(() => null) : null;
        const rankRaw = (rankRes && rankRes.ok) ? await rankRes.json().catch(() => null) : null;
        const rankings = {};
        if (Array.isArray(rankRaw?.rankings)) {
          rankRaw.rankings.forEach(r =>{
            if (!r?.team_key) return;
            const val = Number.isFinite(r.extra_stats?.[0]) ? r.extra_stats[0] : (Number.isFinite(r.sort_orders?.[0]) ? r.sort_orders[0] : null);
            if (val !== null) rankings[r.team_key] = val;
          });
        }
        const sbRaw = (sbRes && sbRes.ok) ? await sbRes.json().catch(() => null) : null;
        const statbotics = {};
        if (Array.isArray(sbRaw)) {
          sbRaw.forEach(item =>{
            const tn = String(item?.team || '');
            const ep = item?.epa?.breakdown || {};
            if (tn) {
              statbotics[tn] = {
                total: Number.isFinite(ep.total_points) ? ep.total_points : null,
                auto: Number.isFinite(ep.auto_points) ? ep.auto_points : null,
                teleop: Number.isFinite(ep.teleop_points) ? ep.teleop_points : null,
                endgame: Number.isFinite(ep.endgame_points) ? ep.endgame_points : null,
                unitless: Number.isFinite(item?.epa?.unitless) ? item.epa.unitless : null
              };
            }
          });
        }
        const hasAnyData = Boolean(oprs || coprs || Object.keys(rankings).length || Object.keys(statbotics).length);
        if (hasAnyData) {
          tbaStatsCache[ev] = { oprs, coprs, rankings, statbotics, fetchedAt: Date.now() };
        } else if (cached && !cached.retryAt) {
          tbaStatsCache[ev] = { ...cached, retryAt: Date.now() + 30000 };
        } else {
          tbaStatsCache[ev] = { oprs: null, coprs: null, rankings: {}, statbotics: {}, fetchedAt: Date.now(), retryAt: Date.now() + 30000 };
        }
      } catch (err) {
        if (!cached || cached.retryAt) {
          tbaStatsCache[ev] = { oprs: null, coprs: null, rankings: {}, statbotics: {}, fetchedAt: Date.now(), retryAt: Date.now() + 30000 };
        }
        if (box) box.textContent = 'Unable to load TBA stats: ' + (err && err.message ? err.message : 'Network error');
        return;
      }
    }

    if (!box) return;
    if (!team) {
      const msg = 'Select a team to view TBA official stats.';
      box.innerHTML = forceRefresh ? `<span style="color:var(--red); font-weight:600;">${msg}</span>` : msg;
      return;
    }

    const entry = tbaStatsCache[ev];
    const tKey = 'frc' + team;
    const opr = entry?.oprs?.oprs?.[tKey];
    const dpr = entry?.oprs?.dprs?.[tKey];
    const ccwm = entry?.oprs?.ccwms?.[tKey];
    const sb = entry?.statbotics?.[String(team)] || null;
    const coprs = entry?.coprs || {};
    const fmt = v =>(typeof v === 'number' && Number.isFinite(v)) ? v.toFixed(2) : '—';
    const coprKeys = ['Hub Auto Fuel Count', 'Hub Teleop Fuel Count', 'Hub Endgame Fuel Count', 'totalTowerPoints', 'rp'];
    const coprItems = coprKeys
      .filter(k =>coprs[k] && Number.isFinite(coprs[k][tKey]))
      .map(k =>`<span class="badge">${k}: ${fmt(coprs[k][tKey])}</span>`)
      .join(' ');

    if (opr === undefined && dpr === undefined && !coprItems && !sb) {
      box.textContent = `No TBA OPR/COPR or Statbotics EPA data published yet for Team ${team} at ${ev}.`;
      return;
    }
    const syncedAt = new Date(entry.fetchedAt).toLocaleTimeString();
    const sbHtml = sb
      ? `<div style="display:flex; gap:0.6rem; flex-wrap:wrap; margin-bottom:0.45rem; font-size:0.84rem;">
          <span><strong>SB EPA:</strong> ${fmt(sb.total)}</span>
          <span><strong>Auto:</strong> ${fmt(sb.auto)}</span>
          <span><strong>Teleop:</strong> ${fmt(sb.teleop)}</span>
          <span><strong>Endgame:</strong> ${fmt(sb.endgame)}</span>
          ${sb.unitless !== null ? `<span><strong>Norm:</strong> ${Math.round(sb.unitless)}</span>` : ''}
        </div>`
      : '';
    const defScore = getTeamDefenseScore(team, ev);
    box.innerHTML = `<div style="display:flex; gap:0.75rem; flex-wrap:wrap; margin-bottom:0.45rem;">
      <span><strong>OPR:</strong> ${fmt(opr)}</span>
      <span><strong>DPR:</strong> ${fmt(dpr)}</span>
      <span><strong>Def Score:</strong> ${fmt(defScore)}</span>
      <span><strong>CCWM:</strong> ${fmt(ccwm)}</span>
    </div>
    ${sbHtml}
    ${coprItems ? `<div style="display:flex; gap:0.35rem; flex-wrap:wrap; margin-bottom:0.35rem;">${coprItems}</div>` : ''}
    <div class="muted" style="font-size:0.76rem;">Cached for 5 mins • Last synced: ${syncedAt}</div>`;
  }

// --- Register Service Worker for Offline App Shell ---
  if ('serviceWorker' in navigator) {
    let swRefreshing = false;
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () =>{
      if (hadController && !swRefreshing) {
        swRefreshing = true;
        const banner = document.getElementById('global-error-banner');
        const text = document.getElementById('global-error-text');
        if (banner && text) {
          banner.style.borderColor = 'var(--cyan)';
          banner.style.background = 'rgba(56,189,248,0.14)';
          text.style.color = 'var(--cyan)';
          text.innerHTML = 'A new version of the app is ready. <button class="btn btn-sm" style="margin-left:0.5rem;" onclick="window.location.reload()">Refresh Now</button>';
          banner.style.display = 'block';
        }
      }
    });
    const registerSw = () =>{
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg =>{
        if (reg && typeof reg.update === 'function') reg.update().catch(() =>{});
        document.addEventListener('visibilitychange', () =>{
          if (!document.hidden && reg && typeof reg.update === 'function') reg.update().catch(() =>{});
        });
      }).catch(() =>{});
    };
    if (document.readyState === 'complete') registerSw();
    else window.addEventListener('load', registerSw);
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
    const normRows = rows.map(r =>({ row: r, details: normalizeDetails(r.details) }));
    const keys = Array.from(new Set(normRows.flatMap(x =>Object.keys(x.details).filter(k =>k !== '_autoStrokes'))));
    const headers = isPit ? ['Team', 'Scout', 'Time', ...keys] : ['Match', 'Team', 'Position', 'Scout', 'Time', ...keys];
    const escCsv = v =>`"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [headers.map(escCsv).join(',')];
    normRows.forEach(({ row: r, details }) =>{
      const base = isPit ? [r.team, r.scout, r.time] : [r.match, r.team, r.pos, r.scout, r.time];
      const vals = keys.map(k =>{
        const v = details[k] ?? '';
        return Array.isArray(v) ? v.join('; ') : v;
      });
      lines.push([...base, ...vals].map(escCsv).join(','));
    });
    downloadBlob(lines.join('\n'), `frc806_${ev}_${isPit ? 'pit' : 'match'}.csv`, 'text/csv;charset=utf-8;');
  }

// --- Simulation Mode (Local-only synthetic scouting data) ---
  async function enterSimMode() {
    const msgEl = document.getElementById('addEventMsg');
    if (!teams.length) {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'Select or add an event with teams first.'; }
      return;
    }
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (ev && !tbaStatsCache[ev] && typeof loadTBAInsightsForTeam === 'function') {
      if (msgEl) { msgEl.style.color = 'var(--muted)'; msgEl.textContent = 'Loading TBA stats for simulation...'; }
      await loadTBAInsightsForTeam(false);
    }
    simMode = true;
    const banner = document.getElementById('sim-mode-banner');
    if (banner) banner.style.display = 'block';

    matchEntries.length = 0;
    pitEntries.length = 0;
    Object.keys(teamAutoHistory).forEach(k =>delete teamAutoHistory[k]);

    const oprMap = tbaStatsCache[ev]?.oprs?.oprs || {};
    const dprMap = tbaStatsCache[ev]?.oprs?.dprs || {};
    const coprAutoMap = tbaStatsCache[ev]?.coprs?.['Hub Auto Fuel Count'] || {};
    const autoClimbs = ['None', 'Level 1'];
    const endgameClimbs = ['None', 'Level 1', 'Level 2', 'Level 3'];
    const shooters = ['Single turret', 'Double turret', 'Drum', 'No shooter'];
    const problemOpts = ["Couldn't drive at all from the start", 'Broke during the match for no clear reason', 'Broke during the match after a collision', 'Stuttered (kept moving and stopping)'];
    const drives = ['Swerve', 'Tank', 'Mecanum'];
    const positions = ['Red 1', 'Red 2', 'Red 3', 'Blue 1', 'Blue 2', 'Blue 3'];

    const rankedNums = [...teams]
      .sort((a, b) =>{
        const vb = Number.isFinite(oprMap['frc' + b.num]) ? oprMap['frc' + b.num] : -Infinity;
        const va = Number.isFinite(oprMap['frc' + a.num]) ? oprMap['frc' + a.num] : -Infinity;
        return vb === va ? (Number(a.num) - Number(b.num)) : (vb - va);
      })
      .map(t =>String(t.num));
    const top16SimSet = new Set(rankedNums.slice(0, 16));
    const teamClimbCap = {};
    rankedNums.forEach((num, idx) =>{
      if (idx === 0) teamClimbCap[num] = 'Level 3';
      else if (idx === 1) teamClimbCap[num] = 'Level 2';
      else if (idx >= 2 && idx <= 7) teamClimbCap[num] = 'Level 1';
      else teamClimbCap[num] = 'None';
    });

    const teamIdxMap = Object.fromEntries(teams.map((t, i) =>[String(t.num), i]));
    const simProbCounts = {};
    const makeSimMatch = (teamNum, matchLabel, posLabel, mSeed) =>{
      const tIdx = teamIdxMap[String(teamNum)] ?? 0;
      const tk = 'frc' + teamNum;
      const opr = Number.isFinite(oprMap[tk]) ? oprMap[tk] : null;
      const dpr = Number.isFinite(dprMap[tk]) ? dprMap[tk] : null;
      const coprAuto = Number.isFinite(coprAutoMap[tk]) ? coprAutoMap[tk] : null;
      const isDef = (opr !== null && dpr !== null)
        ? (opr < 15 || (dpr >opr * 1.15 && opr < 25))
        : (tIdx % 4 === 3);
      const basePts = opr !== null ? Math.max(4, opr) : (isDef ? 10 : 28);
      const maxClimb = teamClimbCap[String(teamNum)] || 'None';
      const variance = (Math.random() - 0.5) * 0.45 * basePts;
      const total = Math.max(0, Math.round(basePts + variance));
      const hasAuton = isDef ? false : ((coprAuto !== null && coprAuto >= 10) ? true : (Math.random() < 0.9));
      const autoBalls = hasAuton
        ? (coprAuto !== null && coprAuto >= 10
          ? Math.max(1, Math.round(coprAuto + (Math.random() - 0.5) * 0.35 * coprAuto))
          : Math.max(0, Math.round((total * 0.25) / 2)))
        : '';
      const teleBalls = isDef ? 0 : Math.max(0, Math.round(total * 0.7));
      const pCount = simProbCounts[String(teamNum)] || 0;
      const hadProb = top16SimSet.has(String(teamNum))
        ? (pCount < 1 && Math.random() < 0.02)
        : ((opr !== null && opr < 0) ? (Math.random() < 0.45) : (Math.random() < 0.12));
      if (hadProb) simProbCounts[String(teamNum)] = pCount + 1;
      const endgameClimb = (maxClimb !== 'None' && Math.random() < 0.75) ? maxClimb : 'None';
      const matchObj = {
        'Drivetrain Type': drives[tIdx % drives.length],
        'Shooter type': isDef ? shooters[3] : shooters[tIdx % 3],
        'Has an auton?': hasAuton ? 'Yes' : 'No',
        'Auto Climb': (maxClimb !== 'None' && hasAuton && Math.random() < 0.25) ? autoClimbs[1] : autoClimbs[0],
        'Main Role': isDef ? 'Defense/Ferry' : 'Shooting',
        'Balls in teleop': teleBalls,
        'Endgame Climb': endgameClimb,
        'Speed': Math.min(5, Math.max(1, Math.round(2 + Math.random() * 3))),
        'Driver effectiveness': Math.min(5, Math.max(1, Math.round(isDef ? 3 + Math.random() * 2 : 2 + Math.random() * 3))),
        'Had problems?': hadProb ? 'Yes' : 'No'
      };
      if (hasAuton) {
        const laneY = 0.2 + (tIdx % 4) * 0.2;
        const midY = Math.min(0.88, Math.max(0.12, laneY + ((tIdx % 2 === 0 ? 1 : -1) * 0.08)));
        const basePts = [[0.14, laneY], [0.28, midY], [0.42 + (tIdx % 3) * 0.04, laneY]];
        const isBluePos = /^blue/i.test(String(posLabel || ''));
        matchObj['Autonomous Path Drawing'] = 'marked';
        matchObj['Balls in auton'] = autoBalls;
        matchObj._autoStrokes = [isBluePos ? basePts.map(([x, y]) =>[1 - x, 1 - y]) : basePts];
      }
      if (hadProb) {
        matchObj['Problems'] = [problemOpts[(tIdx + mSeed) % problemOpts.length]];
      }
      matchEntries.push({
        id: null,
        match: matchLabel,
        team: String(teamNum),
        pos: posLabel,
        scout: 'SimBot',
        time: 'Sim',
        details: normalizeDetails(matchObj)
      });
    };

    const tbaMatches = ev && Array.isArray(tbaMatchesCache[ev]) ? tbaMatchesCache[ev] : [];
    if (tbaMatches.length) {
      const order = { qm: 1, ef: 2, qf: 3, sf: 4, f: 5 };
      const sorted = [...tbaMatches].sort((a, b) =>(order[a.comp_level] || 9) - (order[b.comp_level] || 9) || ((a.set_number || 0) - (b.set_number || 0)) || ((a.match_number || 0) - (b.match_number || 0)));
      sorted.forEach((m, mIdx) =>{
        const lbl = formatTbaMatchLabel(m);
        const rKeys = (m.alliances?.red?.team_keys || []).map(k =>k.replace(/^frc/, ''));
        const bKeys = (m.alliances?.blue?.team_keys || []).map(k =>k.replace(/^frc/, ''));
        rKeys.slice(0, 3).forEach((tn, i) =>{ if (tn) makeSimMatch(tn, lbl, `Red ${i + 1}`, mIdx); });
        bKeys.slice(0, 3).forEach((tn, i) =>{ if (tn) makeSimMatch(tn, lbl, `Blue ${i + 1}`, mIdx); });
      });
    } else {
      teams.forEach((t, tIdx) =>{
        const matchCount = 4 + (tIdx % 3);
        for (let m = 1; m <= matchCount; m++) {
          makeSimMatch(t.num, 'Q' + (m * 3 + (tIdx % 3)), positions[(tIdx + m) % positions.length], m);
        }
      });
    }

    teams.forEach((t, tIdx) =>{
      const tk = 'frc' + t.num;
      const opr = Number.isFinite(oprMap[tk]) ? oprMap[tk] : null;
      const dpr = Number.isFinite(dprMap[tk]) ? dprMap[tk] : null;
      const isDef = (opr !== null && dpr !== null)
        ? (opr < 15 || (dpr >opr * 1.15 && opr < 25))
        : (tIdx % 4 === 3);
      const maxClimb = teamClimbCap[String(t.num)] || 'None';

      const pitCaps = isDef ? (maxClimb !== 'None' ? ['Climb'] : []) : (maxClimb !== 'None' ? ['Shooting', 'Climb'] : ['Shooting']);
      const canScore = pitCaps.length > 0;
      const pitObj = {
        'Drivetrain Type': drives[tIdx % drives.length],
        'Can Score?': canScore ? 'Yes' : 'No'
      };
      if (canScore) pitObj['Scoring Capabilities'] = pitCaps;
      if (maxClimb !== 'None') pitObj['Max Climb Level'] = maxClimb;
      if (pitCaps.includes('Shooting')) {
        const baseOpr = opr !== null ? Math.max(4, opr) : 28;
        pitObj['Est. Balls Per Second (BPS)'] = Math.max(1, Math.min(5, Math.round(baseOpr / 14)));
      }
      pitEntries.push({
        id: null,
        team: String(t.num),
        scout: 'SimBot',
        time: 'Sim',
        details: normalizeDetails(pitObj)
      });
    });

    rebuildTeamAutoHistory();
    refreshDependentViews();
    if (msgEl) { msgEl.style.color = 'var(--yellow)'; msgEl.textContent = `Simulation Mode active: generated ${matchEntries.length} match & ${pitEntries.length} pit test entries (local only).`; }
  }

  async function exitSimMode() {
    simMode = false;
    const banner = document.getElementById('sim-mode-banner');
    if (banner) banner.style.display = 'none';
    const msgEl = document.getElementById('addEventMsg');
    if (msgEl) { msgEl.style.color = ''; msgEl.textContent = ''; }
    matchEntries.length = 0;
    pitEntries.length = 0;
    Object.keys(teamAutoHistory).forEach(k =>delete teamAutoHistory[k]);
    await loadD1ScoutingData();
  }

// --- Event Lock & Archive Snapshot (#19) ---
  const lockedEventsSet = new Set();
  function updateLockEventBtn(ev) {
    const btn = document.getElementById('toggle-lock-event-btn');
    if (!btn) return;
    const key = (ev !== undefined ? ev : (document.getElementById('eventChooser')?.value || '')).trim();
    const isLocked = Boolean(key && lockedEventsSet.has(key));
    btn.textContent = isLocked ? 'Unlock Event' : 'Lock Event';
    btn.style.borderColor = isLocked ? 'var(--yellow)' : '';
    btn.style.color = isLocked ? 'var(--yellow)' : '';
  }
  async function toggleLockCurrentEvent() {
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    const msg = document.getElementById('addEventMsg');
    if (!ev) { if (msg) { msg.style.color = 'var(--red)'; msg.textContent = 'Select an event first.'; } return; }
    const nextLocked = !lockedEventsSet.has(ev);
    if (nextLocked) lockedEventsSet.add(ev);
    else lockedEventsSet.delete(ev);
    try {
      await apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locked_events: [...lockedEventsSet] })
      });
      updateLockEventBtn(ev);
      if (msg) { msg.style.color = 'var(--green)'; msg.textContent = nextLocked ? `Event "${ev}" locked (read-only).` : `Event "${ev}" unlocked.`; }
      if (typeof logAudit === 'function') logAudit(`${nextLocked ? 'Locked' : 'Unlocked'} event ${ev}`);
    } catch (err) {
      if (nextLocked) lockedEventsSet.delete(ev); else lockedEventsSet.add(ev);
      updateLockEventBtn(ev);
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = '' + (err?.message || 'Failed to update lock'); }
    }
  }

// --- Bulk CSV / JSON Scouting Import (#18) ---
  async function importScoutingFile(inputEl) {
    const file = inputEl?.files?.[0];
    if (!file) return;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!ev) { showGlobalError('Select an active event in Event Manager before importing.'); inputEl.value = ''; return; }
    if (simMode) { showGlobalError('Exit Simulation Mode before importing into D1.'); inputEl.value = ''; return; }
    try {
      const text = await file.text();
      let mOk = 0, pOk = 0, skipped = 0, lockedHit = false;
      const lines = text.split(/\r?\n/).filter(l =>l.trim());
      if (lines.length < 2) throw new Error('CSV file must have a header row and at least one data row.');
      const splitCsv = line =>(line.match(/("([^"]|"")*"|[^,]*)/g) || []).filter((_, i) =>i % 2 === 0).map(s =>s.trim().replace(/^["']|["']$/g, '').replace(/""/g, '"'));
      const headers = splitCsv(lines[0]);
      const idxMatch = headers.findIndex(h =>/^match/i.test(h));
      const idxTeam = headers.findIndex(h =>/^team/i.test(h));
      const idxPos = headers.findIndex(h =>/^pos/i.test(h));
      if (idxTeam === -1) throw new Error('CSV must include a Team column.');
      const skipIdx = new Set([idxMatch, idxTeam, idxPos, headers.findIndex(h =>/^scout$/i.test(h)), headers.findIndex(h =>/^time$/i.test(h))].filter(i =>i >= 0));
      for (let r = 1; r < lines.length; r++) {
        const cols = splitCsv(lines[r]);
        const teamNum = (cols[idxTeam] || '').replace(/^frc/i, '').trim();
        if (!teamNum) { skipped++; continue; }
        const details = {};
        headers.forEach((h, i) =>{
          if (!skipIdx.has(i) && cols[i] !== undefined && cols[i] !== '') {
            details[h] = cols[i].includes('; ') ? cols[i].split('; ').map(s =>s.trim()) : cols[i];
          }
        });
        if (idxMatch >= 0 && cols[idxMatch]) {
          const matchNumClean = cols[idxMatch].trim().toUpperCase();
          const res = await fetch('/api/scout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event_key: ev, match_num: matchNumClean, team_num: teamNum, position: idxPos >= 0 ? (cols[idxPos] || '').trim() : '', data_json: JSON.stringify(details) }) });
          if (res.ok) mOk++;
          else { skipped++; if (res.status === 423) lockedHit = true; }
        } else {
          const res = await fetch('/api/pit', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event_key: ev, team_num: teamNum, data_json: JSON.stringify(details) }) });
          if (res.ok) pOk++;
          else { skipped++; if (res.status === 423) lockedHit = true; }
        }
      }
      await loadD1ScoutingData(ev);
      const skipNote = skipped ? ` (${skipped} skipped/duplicates${lockedHit ? '; event is locked/read-only' : ''})` : '';
      showBanner(`✓ Imported ${mOk} match & ${pOk} pit entries${skipNote}.`, lockedHit && mOk === 0 && pOk === 0);
    } catch (err) {
      showGlobalError('Import failed: ' + (err?.message || 'Invalid file'));
    } finally {
      inputEl.value = '';
    }
  }

// --- Keyboard Shortcuts & Mobile Swipe Navigation (#20) ---
  function stepInsightsTeam(delta) {
    const sel = document.getElementById('insightsTeamSelect');
    if (!sel || sel.options.length < 2) return;
    const nextIdx = sel.selectedIndex + delta;
    if (nextIdx >= 0 && nextIdx < sel.options.length) {
      sel.selectedIndex = nextIdx;
      renderInsights();
    }
  }
  document.addEventListener('keydown', e =>{
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (isViewActive('match')) saveScoutEntry();
      else if (isViewActive('pit')) savePitReport();
      else if (isViewActive('admin-builder')) saveScoutingForm();
      else if (isViewActive('admin-scheduler')) saveSchedule();
      else if (isViewActive('customize-leaderboard')) saveLeaderboardColOrder();
      return;
    }
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag)) return;
    if (isViewActive('insights')) {
      if (e.key === 'ArrowRight') stepInsightsTeam(1);
      else if (e.key === 'ArrowLeft') stepInsightsTeam(-1);
    }
  });
  (function initInsightsSwipe() {
    const el = document.getElementById('view-insights');
    if (!el) return;
    let sx = 0, sy = 0, swiping = false;
    el.addEventListener('touchstart', e =>{
      const t = e.target;
      if (t && t.closest && t.closest('table, canvas, input, select, textarea, button, a, [style*="overflow-x"]')) {
        swiping = false;
        return;
      }
      if (e.touches && e.touches[0]) {
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
        swiping = true;
      }
    }, { passive: true });
    el.addEventListener('touchend', e =>{
      if (!swiping) return;
      swiping = false;
      if (!e.changedTouches || !e.changedTouches[0]) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) >65 && Math.abs(dx) >Math.abs(dy) * 1.5) {
        stepInsightsTeam(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
  })();
