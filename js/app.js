// FRC 806 Scouting PWA — Core helpers, storage, auth/routing, scouting forms, field map, offline queue, QR relay & SW registration
// --- Global Error Handling & Safe API Helper ---
  let _bannerHideTimer = null;
  function showBanner(message, isError = true) {
    const banner = document.getElementById('global-error-banner');
    const text = document.getElementById('global-error-text');
    if (!banner || !text) return;
    banner.style.borderColor = isError ? 'var(--red)' : 'var(--green)';
    banner.style.background = isError ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.14)';
    text.style.color = isError ? 'var(--red)' : 'var(--green)';
    text.textContent = message;
    banner.style.display = 'block';
    if (_bannerHideTimer) clearTimeout(_bannerHideTimer);
    _bannerHideTimer = setTimeout(() => { clearGlobalError(); }, 5000);
  }
  function showGlobalError(message) {
    showBanner('Error: ' + String(message || 'An unexpected error occurred.'), true);
  }
  function clearGlobalError() {
    if (_bannerHideTimer) { clearTimeout(_bannerHideTimer); _bannerHideTimer = null; }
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
    let s;
    if (str === null || str === undefined) s = '';
    else if (typeof str === 'symbol') s = str.toString();
    else {
      try { s = String(str); } catch (_) { s = ''; }
    }
    return s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function escJsAttr(str) {
    const s = String(str ?? '')
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/"/g, '\\"')
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    return escHtml(s);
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
  function escCsv(v) {
    let s = String(v ?? '');
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(?:\.\d+)?$/.test(s)) {
      s = "'" + s;
    }
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function downloadCsv(headers, rows, filename) {
    const lines = [
      (Array.isArray(headers) ? headers : []).map(escCsv).join(','),
      ...(Array.isArray(rows) ? rows : []).map(r => (Array.isArray(r) ? r : []).map(escCsv).join(','))
    ];
    downloadBlob(lines.join('\n'), filename, 'text/csv;charset=utf-8;');
  }
  function parseCsvText(text) {
    const src = String(text ?? '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    let fieldStarted = false;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQuotes) {
        if (ch === '"') {
          if (src[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"' && !fieldStarted) {
        inQuotes = true;
        fieldStarted = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
        fieldStarted = false;
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && src[i + 1] === '\n') i++;
        row.push(field);
        field = '';
        fieldStarted = false;
        if (!(row.length === 1 && row[0].trim() === '')) rows.push(row);
        row = [];
      } else {
        field += ch;
        fieldStarted = true;
      }
    }
    row.push(field);
    if (!(row.length === 1 && row[0].trim() === '')) rows.push(row);
    return rows;
  }
  const STRICT_DECIMAL_RE = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
  function toStrictFiniteNumber(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    if (typeof v === 'string') {
      const s = v.trim();
      if (!s || !STRICT_DECIMAL_RE.test(s)) return NaN;
      const n = Number(s);
      return Number.isFinite(n) ? n : NaN;
    }
    return NaN;
  }
  function toFiniteNonNeg(v) {
    const n = toStrictFiniteNumber(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  function stripFrc(k) {
    if (k === null || k === undefined) return '';
    return String(k).trim().replace(/^frc/i, '');
  }
  function sanitizeStrokePts(pts) {
    if (!Array.isArray(pts)) return [];
    const isValidCoord = c => Number.isFinite(toStrictFiniteNumber(c));
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      if (Array.isArray(pt) && pt.length >= 2 && isValidCoord(pt[0]) && isValidCoord(pt[1])) {
        out.push([Number(pt[0]), Number(pt[1])]);
      }
    }
    return out;
  }
  function drawStrokeList(ctx, strokes, w, h, opts = {}) {
    if (!ctx || !Array.isArray(strokes) || !strokes.length) return;
    const { flip180 = false, color = '#f97316', lineWidth = 4, dotRadius = 2 } = opts;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let s = 0; s < strokes.length; s++) {
      const valid = sanitizeStrokePts(strokes[s]);
      if (!valid.length) continue;
      const toPx = pt => flip180 ? [(1 - pt[0]) * w, (1 - pt[1]) * h] : [pt[0] * w, pt[1] * h];
      const p0 = toPx(valid[0]);
      if (valid.length === 1) {
        ctx.beginPath();
        ctx.arc(p0[0], p0[1], dotRadius, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      for (let k = 1; k < valid.length; k++) {
        const pk = toPx(valid[k]);
        ctx.lineTo(pk[0], pk[1]);
      }
      ctx.stroke();
    }
  }
  function normalizeMatchLabel(m) {
    if (m && typeof m === 'object') {
      const lbl = typeof formatTbaMatchLabel === 'function' ? formatTbaMatchLabel(m) : '';
      return String(lbl || '').trim().toUpperCase();
    }
    const s = String(m || '').trim().toUpperCase();
    if (!s) return '';
    const qm = s.match(/^(?:QM|Q)0*(\d+)$/);
    if (qm) return 'Q' + String(parseInt(qm[1], 10));
    const pr = s.match(/^PR0*(\d+)$/);
    if (pr) return 'PR' + String(parseInt(pr[1], 10));
    const pMatch = s.match(/^P0*(\d+)$/);
    if (pMatch) return 'SF' + String(parseInt(pMatch[1], 10)) + '-1';
    const finalAlias = s.match(/^F0*1-0*(\d+)$/);
    if (finalAlias) return 'F' + String(parseInt(finalAlias[1], 10));
    const finalSimple = s.match(/^F0*(\d+)$/);
    if (finalSimple) return 'F' + String(parseInt(finalSimple[1], 10));
    const elim = s.match(/^(EF|QF|SF|F)0*(\d+)-0*(\d+)$/);
    if (elim) return elim[1] + String(parseInt(elim[2], 10)) + '-' + String(parseInt(elim[3], 10));
    return s;
  }
  function compareTbaMatches(a, b) {
    const order = { qm: 1, ef: 2, qf: 3, sf: 4, f: 5 };
    const rank = lvl => (typeof lvl === 'string' && Object.hasOwn(order, lvl)) ? order[lvl] : 99;
    return (rank(a?.comp_level) - rank(b?.comp_level))
      || ((a?.set_number || 0) - (b?.set_number || 0))
      || ((a?.match_number || 0) - (b?.match_number || 0));
  }
  function canDeleteEntry(entry) {
    if (!entry) return false;
    const role = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
    if (role === 'admin' || role === 'scouting_lead') return true;
    const hasId = entry.id !== undefined && entry.id !== null && entry.id !== '';
    if (!hasId && !simMode) return true;
    return typeof currentUserEmail === 'string' && Boolean(currentUserEmail)
      && typeof entry.scoutEmail === 'string' && Boolean(entry.scoutEmail)
      && entry.scoutEmail.toLowerCase() === currentUserEmail.toLowerCase();
  }
  function removeMatchingQueueItem(item, url, ev, entry) {
    if (!item || !entry) return false;
    if (entry.queueId && item.clientId) return item.clientId === entry.queueId;
    if (item.url !== url) return false;
    const itemEv = String(item.body?.event_key || '').trim().toLowerCase();
    const targetEv = String(ev || '').trim().toLowerCase();
    if (targetEv && itemEv && itemEv !== targetEv) return false;
    if (url === '/api/scout') {
      const itemMatch = String(item.body?.match_num || '').trim().toUpperCase();
      const entryMatch = String(entry.match || '').trim().toUpperCase();
      const itemPos = String(item.body?.position || '').trim().toUpperCase();
      const entryPos = String(entry.pos || '').trim().toUpperCase();
      return Boolean(itemMatch) && Boolean(entryMatch) && Boolean(itemPos) && Boolean(entryPos)
        && itemMatch === entryMatch && itemPos === entryPos;
    }
    const itemTeam = String(item.body?.team_num ?? '').trim();
    const entryTeam = String(entry.team ?? '').trim();
    return Boolean(itemTeam) && Boolean(entryTeam) && itemTeam === entryTeam;
  }
  function togglePitDisplayFullscreen() {
    const el = document.getElementById('view-pitdisplay');
    if (!el) return;
    const handleErr = err => showGlobalError('Fullscreen error: ' + (err?.message || 'Unable to toggle fullscreen.'));
    if (document.fullscreenElement) {
      if (typeof document.exitFullscreen === 'function') {
        Promise.resolve(document.exitFullscreen()).catch(handleErr);
      }
    } else if (typeof el.requestFullscreen === 'function') {
      Promise.resolve(el.requestFullscreen()).catch(handleErr);
    }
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
      !k.startsWith('_') && v !== '' && v !== null && v !== undefined && !(Array.isArray(v) && !v.length)
    );
    if (!entries.length) return 'No details';
    return entries.map(([k, v]) =>
      `<strong>${escHtml(k)}:</strong> ${escHtml(Array.isArray(v) ? v.join(', ') : String(v))}`
    ).join(' &nbsp;|&nbsp; ');
  }
  function rebuildTeamAutoHistory() {
    Object.keys(teamAutoHistory).forEach(k =>delete teamAutoHistory[k]);
    matchEntries.forEach(e =>{
      if (isPracticeMatch(e.match)) return;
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
  const tbaStatsCache = {};
  const tbaCacheMeta = {};
  let tbaInsightsSeq = 0;
  let publishedAssignments = [];
  let rawScheduleRows = [];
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
  let _scoutingDataMutationSeq = 0;
  let authSessionExpired = false;
  let isCachedOfflineSession = false;
  function clearAllScoutingEventCaches() {
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('frc806_cache_scout_') || k.startsWith('frc806_cache_pit_') || k.startsWith('frc806_cache_picklist_') || k.startsWith('frc806_cache_teams_') || k.startsWith('frc806_cache_matches_') || k === 'frc806_cache_schedule')) {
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
      res = await fetch(url, { credentials: 'same-origin', redirect: 'manual', ...cacheOpt, ...fetchOpts, ...(ctrl ? { signal: ctrl.signal } : {}) });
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
    if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
      const msg = 'Your Cloudflare Access session has expired. Please reload to sign in.';
      if (!silent && !authSessionExpired) showGlobalError(msg);
      const authErr = new Error(msg);
      authErr.status = res.status || 401;
      authErr.isAuthExpired = true;
      throw authErr;
    }
    const text = await res.text();
    const trimmed = text.trim();
    const looksHtml = /^<!doctype html|^<html[\s>]|^<!--/i.test(trimmed);
    let data = null;
    try {
      data = trimmed ? JSON.parse(trimmed) : null;
    } catch (_) {
      data = null;
    }
    const fmtApiErr = raw => {
      if (raw === null || raw === undefined || raw === '') return '';
      if (typeof raw === 'string') return raw;
      if (typeof raw === 'object') {
        try { return JSON.stringify(raw); } catch (_) { return String(raw); }
      }
      return String(raw);
    };
    if (!res.ok) {
      let msg = data ? fmtApiErr(data.error ?? data.Error ?? data.message) : '';
      if (!msg && trimmed && !looksHtml) {
        msg = trimmed.length > 200 ? trimmed.slice(0, 200) + '...' : trimmed;
      }
      if (!msg) msg = 'Request failed (HTTP ' + res.status + ')';
      if (!silent) showGlobalError(msg);
      const httpErr = new Error(msg);
      httpErr.status = res.status;
      if (res.status === 401) httpErr.isAuthExpired = true;
      if (data && typeof data === 'object') httpErr.isApiJsonError = true;
      else if (looksHtml) httpErr.isNonJsonResponse = true;
      throw httpErr;
    }
    if (trimmed && data === null) {
      const msg = 'Unexpected non-JSON response from ' + url;
      if (!silent) showGlobalError(msg);
      const parseErr = new Error(msg);
      parseErr.status = res.status;
      parseErr.isNonJsonResponse = true;
      throw parseErr;
    }
    if (data && data.ok === false) {
      const msg = fmtApiErr(data.error ?? data.Error) || 'API returned an error.';
      if (!silent) showGlobalError(msg);
      const apiErr = new Error(msg);
      apiErr.status = res.status;
      apiErr.isApiJsonError = true;
      throw apiErr;
    }
    if (authSessionExpired) {
      authSessionExpired = false;
      updateNetworkStatus(!navigator.onLine);
    }
    return data;
  }

// --- Navigation & Cloudflare Access Auth ---
  let isLoggedIn = false;
  let currentUserName = '';
  let currentUserEmail = '';
  let currentUserRole = 'guest';

  function clampNavMenuToViewport(grp) {
    const menu = grp?.querySelector?.('.nav-menu');
    if (!menu) return;
    menu.style.left = '';
    menu.style.right = '';
    menu.style.maxWidth = '';
    const vw = Number(window.innerWidth) || 0;
    if (!vw) return;
    const pad = 8;
    menu.style.maxWidth = Math.max(0, vw - pad * 2) + 'px';
    const rect = menu.getBoundingClientRect?.();
    if (!rect) return;
    let shift = 0;
    if (rect.right > vw - pad) shift -= (rect.right - (vw - pad));
    if (rect.left + shift < pad) shift += (pad - (rect.left + shift));
    if (shift !== 0) {
      menu.style.left = shift + 'px';
      menu.style.right = 'auto';
    }
  }
  function closeAllNavGroups() {
    document.querySelectorAll('.nav-group.open').forEach(g => {
      g.classList.remove('open');
      const t = g.querySelector('.nav-toggle');
      if (t) t.setAttribute('aria-expanded', 'false');
    });
  }
  function toggleNavGroup(btn, e) {
    if (e) e.stopPropagation();
    const grp = btn?.closest('.nav-group');
    if (!grp) return;
    const wasOpen = grp.classList.contains('open');
    closeAllNavGroups();
    if (!wasOpen) {
      grp.classList.add('open');
      if (btn) btn.setAttribute('aria-expanded', 'true');
      clampNavMenuToViewport(grp);
    }
  }
  window.addEventListener('resize', () => {
    document.querySelectorAll('.nav-group.open').forEach(clampNavMenuToViewport);
  });
  document.addEventListener('click', e => {
    if (!e.target?.closest?.('.nav-group')) {
      closeAllNavGroups();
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
    closeAllNavGroups();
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
    if (id === 'admin-season' && typeof renderSeasonConfig === 'function') renderSeasonConfig();
    if (id === 'admin-global' && typeof renderGlobalConfig === 'function') renderGlobalConfig();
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
    if (isViewActive('scoutdata') && typeof renderScoutingData === 'function') renderScoutingData();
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

  async function applyAuthenticatedSession(user) {
    isLoggedIn = true;
    currentUserEmail = user.email || '';
    currentUserName = user.name || (user.email ? user.email.split('@')[0] : 'Member');
    currentUserRole = user.role || 'scout';
    isCachedOfflineSession = Boolean(user._fromCache);
    authSessionExpired = Boolean(user._authExpired);
    if (!user._fromCache) {
      authSessionExpired = false;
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
    if (badge) badge.style.display = '';
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.style.display = '';

    const hashView = (location.hash || '').replace(/^#/, '');
    const role = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
    const initialView = (hashView && document.getElementById('view-' + hashView) && isViewAllowedForRole(hashView, role)) ? hashView : 'match';
    const isOfflineOrCached = Boolean(user._fromCache) || (typeof isOffline !== 'undefined' && isOffline) || (typeof navigator !== 'undefined' && navigator.onLine === false);

    if (typeof renderAdmin === 'function') renderAdmin();
    if (typeof updateScoutAssignment === 'function') updateScoutAssignment();
    if (typeof updateNetworkStatus === 'function') updateNetworkStatus(isOffline);
    if (isOfflineOrCached) {
      const sel = document.getElementById('eventChooser');
      const cachedSettings = lsGetJson('frc806_cache_settings', null);
      if (cachedSettings && typeof cachedSettings === 'object') {
        if (sel && Array.isArray(cachedSettings.events)) {
          cachedSettings.events.forEach(evObj => {
            const k = typeof evObj === 'string' ? evObj : evObj?.key;
            const lbl = typeof evObj === 'string' ? evObj : (evObj?.label || evObj?.key);
            if (k && ![...sel.options].some(o => o.value === k)) {
              const opt = document.createElement('option');
              opt.value = k;
              opt.textContent = lbl;
              sel.appendChild(opt);
            }
          });
        }
      }
      let cachedEv = '';
      try { cachedEv = (localStorage.getItem('frc806_active_event') || cachedSettings?.active_event || '').trim(); } catch (_) {}
      if (sel && cachedEv) {
        if (![...sel.options].some(o => o.value === cachedEv)) {
          const opt = document.createElement('option');
          opt.value = cachedEv;
          opt.textContent = cachedEv;
          sel.appendChild(opt);
        }
        sel.value = cachedEv;
        const cachedTeams = lsGetJson('frc806_cache_teams_' + cachedEv, null);
        if (Array.isArray(cachedTeams) && cachedTeams.length) {
          teams.length = 0;
          teams.push(...cachedTeams);
          if (typeof renderTeams === 'function') renderTeams();
        }
        const cachedMatches = lsGetJson('frc806_cache_scout_' + cachedEv, null);
        if (Array.isArray(cachedMatches)) {
          matchEntries.length = 0;
          matchEntries.push(...cachedMatches);
        }
        const cachedPits = lsGetJson('frc806_cache_pit_' + cachedEv, null);
        if (Array.isArray(cachedPits)) {
          pitEntries.length = 0;
          pitEntries.push(...cachedPits);
        }
        if (typeof hydrateOfflineQueueIntoEntries === 'function') hydrateOfflineQueueIntoEntries(cachedEv);
        rebuildTeamAutoHistory();
      }
      switchView(initialView);
      const cachedOpts = authSessionExpired ? { cachedOnly: true } : undefined;
      if (typeof restoreActiveEvent === 'function') restoreActiveEvent(cachedOpts).catch(() => {});
      if (typeof loadPublishedSchedule === 'function') loadPublishedSchedule(cachedOpts);
    } else {
      if (typeof restoreActiveEvent === 'function') await restoreActiveEvent();
      if (typeof loadPublishedSchedule === 'function') loadPublishedSchedule();
      if (!isOffline && !user._fromCache && typeof getOfflineQueue === 'function' && getOfflineQueue().length > 0 && typeof syncOfflineQueue === 'function') {
        syncOfflineQueue();
      }
      switchView(initialView);
    }
  }

  function continueOfflineWithCachedUser(isAuthExpired = false) {
    const cachedUser = lsGetJson('frc806_cached_user', null);
    if (cachedUser && cachedUser.email) {
      applyAuthenticatedSession({ ...cachedUser, _fromCache: true, _authExpired: Boolean(isAuthExpired) });
    }
  }

  async function checkCloudflareAccess(isManualRetry) {
    const statusEl = document.getElementById('auth-status-msg');
    const errEl = document.getElementById('auth-error-msg');
    const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;

    if (lsGetJson('frc806_pending_cf_logout', false)) {
      if (!offlineNow) {
        lsRemove('frc806_pending_cf_logout');
        window.location.replace('/cdn-cgi/access/logout');
        return;
      }
      if (statusEl) {
        statusEl.textContent = 'Signed out locally while offline. Reconnect to the internet and reload to sign out of Cloudflare Access completely.';
      }
      if (errEl) {
        errEl.style.display = 'none';
        errEl.textContent = '';
      }
      return;
    }

    if (offlineNow && isManualRetry) {
      if (statusEl) statusEl.textContent = 'Unable to verify Cloudflare Access session while offline.';
      if (errEl) {
        errEl.innerHTML = 'You appear to be offline. Reconnect to the internet, then click <strong>Retry Session Check</strong> or reload.';
        errEl.style.display = 'block';
      }
      return;
    }

    if (errEl && !isManualRetry) { errEl.style.display = 'none'; errEl.textContent = ''; }
    if (statusEl) statusEl.textContent = 'Checking Cloudflare Access session...';

    const cachedUser = lsGetJson('frc806_cached_user', null);
    if (offlineNow && cachedUser && cachedUser.email && !isManualRetry) {
      applyAuthenticatedSession({ ...cachedUser, _fromCache: true });
      return;
    }

    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
    try {
      const fetchOpts = { credentials: 'same-origin', redirect: 'manual', cache: 'no-store' };
      if (ctrl) fetchOpts.signal = ctrl.signal;
      const res = await fetch('/api/auth', fetchOpts);
      if (timer) clearTimeout(timer);
      if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
        const authErr = new Error('Your Cloudflare Access session has expired.');
        authErr.status = res.status || 401;
        authErr.isAuthExpired = true;
        throw authErr;
      }
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch (_) {}

      if (!res.ok) {
        const httpErr = new Error((data && (data.error || data.Error)) || ('Auth endpoint returned HTTP ' + res.status));
        httpErr.status = res.status;
        if (res.status === 401) httpErr.isAuthExpired = true;
        throw httpErr;
      }
      if (data && data.authenticated) {
        applyAuthenticatedSession(data);
        return;
      }
      if (statusEl) {
        statusEl.innerHTML = 'Sign in with your team email through Cloudflare Access to open the scouting platform.<br/>' +
          '<button type="button" class="btn btn-sm" style="margin-top:0.6rem;" onclick="reloadToSignIn()">Reload to Sign In with Cloudflare Access</button>';
      }
      if (isManualRetry && errEl) {
        errEl.textContent = 'No active Cloudflare Access session detected. Click "Reload to Sign In with Cloudflare Access" or "Retry Session Check".';
        errEl.style.display = 'block';
      }
    } catch (err) {
      if (timer) clearTimeout(timer);
      const isAuthExpired = Boolean(err?.isAuthExpired);
      const isHttpStatus = Boolean(err?.status);
      if (cachedUser && cachedUser.email && !isHttpStatus && !isAuthExpired) {
        applyAuthenticatedSession({ ...cachedUser, _fromCache: true });
        return;
      }
      if (statusEl) statusEl.textContent = isAuthExpired ? 'Cloudflare Access sign-in required.' : 'Unable to verify Cloudflare Access session.';
      if (errEl) {
        const rawMsg = err && err.message ? err.message : 'Unknown error';
        const isNetOrRedirect = isAuthExpired || (!isHttpStatus && /load failed|failed to fetch|networkerror|abort/i.test(rawMsg));
        if (isNetOrRedirect) {
          const offlineBtn = (cachedUser && cachedUser.email)
            ? ` <button type="button" class="btn btn-secondary btn-sm" style="margin-top:0.5rem;" onclick="continueOfflineWithCachedUser(${isAuthExpired ? 'true' : 'false'})">Continue Offline (Cached)</button>`
            : '';
          errEl.innerHTML = `${escHtml(rawMsg)} — Your Cloudflare Access session may have expired (or you are offline).<br/>` +
            '<button type="button" class="btn btn-sm" style="margin-top:0.5rem;" onclick="reloadToSignIn()">Reload to Sign In with Cloudflare Access</button>' +
            offlineBtn;
        } else {
          errEl.textContent = 'Auth check error: ' + rawMsg;
        }
        errEl.style.display = 'block';
      }
    }
  }

  function reloadToSignIn() {
    window.location.replace('/');
  }

  async function logout() {
    const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (offlineNow) {
      if (!confirm('You appear to be offline. Logging out now will clear local caches and you will need internet to sign back in. Continue?')) {
        return;
      }
    }
    const qLen = (typeof getOfflineQueue === 'function') ? getOfflineQueue().length : 0;
    if (qLen > 0 && !confirm(`You have ${qLen} unsynced offline report(s) on this device. Logging out will delete them and clear local caches. Continue?`)) {
      return;
    }
    if (typeof saveOfflineQueue === 'function') saveOfflineQueue([]);
    else {
      lsRemove('frc806_offline_queue');
      lsRemove('frc806_offline_queue_rev');
    }
    if (typeof idbSet === 'function' && typeof IDB_QUEUE_KEY !== 'undefined') {
      const clearRev = Date.now();
      await Promise.race([
        Promise.all([
          idbSet(IDB_QUEUE_KEY, []).catch(() => {}),
          (typeof IDB_QUEUE_REV_KEY !== 'undefined') ? idbSet(IDB_QUEUE_REV_KEY, clearRev).catch(() => {}) : Promise.resolve()
        ]),
        new Promise(r => setTimeout(r, 500))
      ]);
    }
    clearAllScoutingEventCaches();
    ['frc806_cache_settings', 'frc806_active_event', 'frc806_season_configs', 'frc806_active_season', 'frc806_global_tuning', 'frc806_cached_user'].forEach(lsRemove);
    isLoggedIn = false;
    isCachedOfflineSession = false;
    authSessionExpired = false;
    if (offlineNow) {
      lsSetJson('frc806_pending_cf_logout', true);
      const mainNav = document.getElementById('mainNav');
      if (mainNav) mainNav.style.display = 'none';
      document.querySelectorAll('.auth-only').forEach(el => { el.style.display = 'none'; });
      ['userBadge', 'logoutBtn', 'roleSelect', 'confirmRoleBtn'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
      });
      switchView('login');
      const statusEl = document.getElementById('auth-status-msg');
      if (statusEl) statusEl.textContent = 'Signed out locally while offline. Reconnect to the internet and reload to sign out of Cloudflare Access completely.';
      const errEl = document.getElementById('auth-error-msg');
      if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
      return;
    }
    lsRemove('frc806_pending_cf_logout');
    window.location.href = '/cdn-cgi/access/logout';
  }

  const _formMsgTimers = {};
  function showFormMsg(msgId, text, isError, isHtml = false) {
    const el = document.getElementById(msgId);
    if (!el) return;
    el.style.display = 'block';
    el.style.background = isError ? 'rgba(239,68,68,0.15)' : 'rgba(16,185,129,0.15)';
    el.style.border = `1px solid ${isError ? 'var(--red)' : 'var(--green)'}`;
    el.style.color = isError ? 'var(--red)' : 'var(--green)';
    if (isHtml) el.innerHTML = text;
    else el.textContent = String(text ?? '');
    if (_formMsgTimers[msgId]) clearTimeout(_formMsgTimers[msgId]);
    _formMsgTimers[msgId] = setTimeout(() => {
      el.style.display = 'none';
      delete _formMsgTimers[msgId];
    }, 5000);
    if (typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function validateScoutingForm(containerId, msgId) {
    const missing = [];
    document.querySelectorAll(`#${containerId} .scout-field`).forEach(el =>{
      if (el.style.display === 'none') return;
      const type = el.dataset.type;
      const name = el.dataset.name;
      if (type === 'range') {
        const inputs = el.querySelectorAll('input[type="number"]');
        const raw0 = (inputs[0]?.value || '').trim();
        const raw1 = (inputs[1]?.value || '').trim();
        if (el.dataset.required === 'false' && !raw0 && !raw1) return;
        const v0 = toStrictFiniteNumber(raw0);
        const v1 = toStrictFiniteNumber(raw1);
        const rawMin = el.dataset?.min ?? inputs[0]?.getAttribute?.('min') ?? inputs[0]?.min;
        const rawMax = el.dataset?.max ?? inputs[1]?.getAttribute?.('max') ?? inputs[1]?.max;
        const minBound = toStrictFiniteNumber(rawMin);
        const maxBound = toStrictFiniteNumber(rawMax);
        if (!raw0 || !raw1 || !Number.isFinite(v0) || !Number.isFinite(v1)) {
          missing.push(name);
        } else if (v0 > v1) {
          missing.push(`${name} (Min > Max)`);
        } else if ((Number.isFinite(minBound) && (v0 < minBound || v1 < minBound)) || (Number.isFinite(maxBound) && (v0 > maxBound || v1 > maxBound))) {
          missing.push(`${name} (out of range)`);
        }
        return;
      }
      if (el.dataset.required === 'false') {
        if (type === 'pos_int') {
          const val = (el.querySelector('input[type="number"]')?.value || '').trim();
          if (val !== '' && !/^\d+$/.test(val)) missing.push(name + ' (must be a non-negative whole number)');
        } else if (type === 'pos_dec') {
          const val = (el.querySelector('input[type="number"]')?.value || '').trim();
          const n = toStrictFiniteNumber(val);
          if (val !== '' && (!Number.isFinite(n) || n < 0)) missing.push(name + ' (must be a non-negative number)');
        } else if (type === 'multi' || type === 'single') {
          const ot = el.querySelector('.other-text-input');
          if (ot && ot.style.display !== 'none' && !ot.value.trim()) missing.push(name + ' (specify Other)');
        }
        return;
      }
      if (type === 'multi') {
        if (!el.querySelector('input[type="checkbox"]:checked')) missing.push(name);
        else { const ot = el.querySelector('.other-text-input'); if (ot && ot.style.display !== 'none' && !ot.value.trim()) missing.push(name + ' (specify Other)'); }
      } else if (type === 'single') {
        if (!el.querySelector('input[type="radio"]:checked')) missing.push(name);
        else { const ot = el.querySelector('.other-text-input'); if (ot && ot.style.display !== 'none' && !ot.value.trim()) missing.push(name + ' (specify Other)'); }
      } else if (type === 'pos_int') {
        const val = (el.querySelector('input[type="number"]')?.value || '').trim();
        if (!/^\d+$/.test(val)) missing.push(name + ' (must be a non-negative whole number)');
      } else if (type === 'pos_dec') {
        const val = (el.querySelector('input[type="number"]')?.value || '').trim();
        const n = toStrictFiniteNumber(val);
        if (!val || !Number.isFinite(n) || n < 0) missing.push(name + ' (must be a non-negative number)');
      } else if (type === 'text') {
        const inp = el.querySelector('input[type="text"]');
        if (!inp || !inp.value.trim()) missing.push(name);
      } else if (type === 'field') {
        const c = el.querySelector('canvas');
        if (!c || c.dataset.marked !== 'true') missing.push(name);
      }
    });
    if (missing.length > 0) {
      showFormMsg(msgId, `<strong>Please fill out all required fields:</strong> ${missing.map(escHtml).join(', ')}`, true, true);
      return false;
    }
    return true;
  }

  let isOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false;
  const teamAutoHistory = {};
  let _savingMatch = false;
  let _savingPit = false;

  async function fetchTbaMatchesCached(ev, opts = {}) {
    const cleanEv = String(ev || '').trim();
    if (!cleanEv) return { matches: [], fromCache: false, error: 'No active event specified.' };
    const { forceRefresh = false, requireVideos = false } = opts;
    const meta = tbaCacheMeta[cleanEv] || {};
    if (
      !forceRefresh
      && Array.isArray(tbaMatchesCache[cleanEv])
      && tbaMatchesCache[cleanEv].length
      && isTbaCacheFresh(meta.matchesAt)
      && (!requireVideos || meta.hasVideos)
    ) {
      if (typeof populateTbaMatchLookup === 'function') populateTbaMatchLookup(tbaMatchesCache[cleanEv], cleanEv);
      return { matches: tbaMatchesCache[cleanEv], fromCache: true, error: null };
    }
    try {
      const matches = await apiFetch('/api/tba?event=' + encodeURIComponent(cleanEv) + '&endpoint=matches', { silent: true });
      if (!Array.isArray(matches)) {
        throw new Error('Unexpected response format from TBA matches.');
      }
      tbaMatchesCache[cleanEv] = matches;
      tbaCacheMeta[cleanEv] = { ...(tbaCacheMeta[cleanEv] || {}), matchesAt: Date.now(), hasVideos: true };
      lsSetJson('frc806_cache_matches_' + cleanEv, matches);
      if (typeof populateTbaMatchLookup === 'function') populateTbaMatchLookup(matches, cleanEv);
      return { matches, fromCache: false, error: null };
    } catch (err) {
      const errMsg = err?.message || 'Failed to load TBA matches.';
      if (Array.isArray(tbaMatchesCache[cleanEv]) && tbaMatchesCache[cleanEv].length) {
        if (typeof populateTbaMatchLookup === 'function') populateTbaMatchLookup(tbaMatchesCache[cleanEv], cleanEv);
        return { matches: tbaMatchesCache[cleanEv], fromCache: true, error: errMsg };
      }
      const cached = lsGetJson('frc806_cache_matches_' + cleanEv, null);
      if (Array.isArray(cached) && cached.length) {
        tbaMatchesCache[cleanEv] = cached;
        if (typeof populateTbaMatchLookup === 'function') populateTbaMatchLookup(cached, cleanEv);
        return { matches: cached, fromCache: true, error: errMsg };
      }
      return { matches: [], fromCache: false, error: errMsg };
    }
  }

  async function saveScoutingSubmission(kindOrOpts, maybeOpts) {
    const opts = maybeOpts || kindOrOpts;
    const { team, url, msgId, label, payload } = opts;
    const safeTeam = escHtml(team);
    if (isOffline) {
      const queueId = enqueueOfflineItem(url, payload);
      showFormMsg(msgId, `✓ Offline: ${label} for Team ${safeTeam} queued locally for sync!`, false, true);
      return { ok: true, savedId: null, queueId, queued: true };
    }
    try {
      const res = await apiFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        silent: true
      });
      const savedId = res && res.id !== undefined && res.id !== null ? res.id : null;
      authSessionExpired = false;
      updateNetworkStatus(false);
      showFormMsg(msgId, `✓ ${label} for Team ${safeTeam} saved to D1!`, false, true);
      return { ok: true, savedId, queueId: null, queued: false };
    } catch (err) {
      const isTransient = Boolean(
        err?.isNetworkError
        || err?.isAuthExpired
        || err?.isNonJsonResponse
        || err?.status === 401
        || err?.status === 502
        || err?.status === 503
        || err?.status === 504
      );
      if (!isTransient) {
        showFormMsg(msgId, String(err?.message || ('Failed to save ' + label.toLowerCase() + '.')), true, false);
        return { ok: false, savedId: null, queueId: null, queued: false };
      }
      if (err?.isAuthExpired || err?.status === 401) {
        authSessionExpired = true;
      }
      const queueId = enqueueOfflineItem(url, payload);
      updateNetworkStatus(isOffline);
      const reasonNote = (err?.isAuthExpired || err?.status === 401) ? 'Session expired' : 'Network unavailable';
      showFormMsg(msgId, `${reasonNote} — ${label} for Team ${safeTeam} saved to offline queue!`, false, true);
      return { ok: true, savedId: null, queueId, queued: true };
    }
  }

  function collectCanvasStrokes(container) {
    const autoStrokes = [];
    const autoStrokesByField = {};
    if (!container) return { autoStrokes, autoStrokesByField };
    const canvases = Array.from(container.querySelectorAll('canvas.field-draw-canvas'));
    const totalCanvases = canvases.length;
    canvases.forEach((c, idx) => {
      const fieldEl = c.closest('.scout-field');
      if (fieldEl?.style.display === 'none') return;
      if (!Array.isArray(c._strokes) || !c._strokes.length) return;
      const cloned = c._strokes.map(s => Array.isArray(s) ? s.map(pt => Array.isArray(pt) ? pt.slice() : pt) : s);
      if (totalCanvases === 1) {
        autoStrokes.push(...cloned);
      } else {
        const fname = fieldEl?.dataset?.name || ('field_' + idx);
        autoStrokesByField[fname] = cloned;
        if (idx === 0) autoStrokes.push(...cloned);
      }
    });
    return { autoStrokes, autoStrokesByField };
  }

  let currentFormVersion = 1;
  function generateSubmissionId() {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
    } catch (_) {}
    return 'sub-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }

  async function saveScoutEntry() {
    if (_savingMatch) return;
    if (simMode) { showFormMsg('match-msg', 'Simulation Mode is active — exit Sim Mode before submitting real scouting data.', true); return; }
    _savingMatch = true;
    try {
      const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
      if (!activeEvent) { showFormMsg('match-msg', 'No active event configured. Ask an Admin to select an event in Event Manager.', true); return; }
      if (!validateScoutingForm('custom-scouting-metrics', 'match-msg')) return;
      const rawMatchVal = document.getElementById('matchNumSelect').value.trim().toUpperCase();
      const matchVal = /^\d+$/.test(rawMatchVal)
        ? ('Q' + String(parseInt(rawMatchVal, 10)))
        : (typeof normalizeMatchLabel === 'function' ? normalizeMatchLabel(rawMatchVal) : rawMatchVal);
      const posVal = document.getElementById('matchPosSelect').value;
      const teamSel = document.getElementById('matchTeamSelect');
      let team = teamSel.value;
      if (!matchVal || !posVal) { showFormMsg('match-msg', 'Please fill out Match Number, Position, and Team before submitting.', true); return; }
      if (!matchVal.startsWith('PR')) {
        if (!isOffline) {
          if (!Object.keys(tbaMatchLookup).length) {
            const tbaRes = await fetchTbaMatchesCached(activeEvent);
            if (tbaRes.error) {
              console.warn('Skipping TBA match validation for ' + activeEvent + ': ' + tbaRes.error);
            }
          }
          if (Object.keys(tbaMatchLookup).length && !tbaMatchLookup[matchVal]) {
            showFormMsg('match-msg', `Match "${matchVal}" does not exist in the TBA schedule for ${activeEvent}.`, true);
            return;
          }
        } else {
          if (!Object.keys(tbaMatchLookup).length && typeof hydrateTbaMatchLookupFromCache === 'function') {
            hydrateTbaMatchLookupFromCache(activeEvent);
          }
          const lookupKeys = Object.keys(tbaMatchLookup);
          const hasCachedQuals = lookupKeys.some(k => /^Q\d+$/.test(k));
          if (/^Q\d+$/.test(matchVal) && hasCachedQuals && !tbaMatchLookup[matchVal]) {
            showFormMsg('match-msg', `Match "${matchVal}" does not exist in the cached TBA schedule for ${activeEvent}.`, true);
            return;
          }
        }
      }
      if (!matchVal.startsWith('PR') && !Object.keys(tbaMatchLookup).length && typeof hydrateTbaMatchLookupFromCache === 'function') {
        hydrateTbaMatchLookupFromCache(activeEvent);
      }
      if (!matchVal.startsWith('PR') && tbaMatchLookup[matchVal]?.[posVal]) {
        const tbaTeam = tbaMatchLookup[matchVal][posVal];
        if ([...teamSel.options].some(o => o.value === tbaTeam)) {
          team = tbaTeam;
          teamSel.value = tbaTeam;
        }
      }
      if (!team) { showFormMsg('match-msg', 'Please fill out Match Number, Position, and Team before submitting.', true); return; }
      const normMatchVal = typeof normalizeMatchLabel === 'function' ? normalizeMatchLabel(matchVal) : matchVal;
      const isDup = matchEntries.some(e => {
        const em = String(e.match || '').toUpperCase();
        return (em === matchVal || (normMatchVal && typeof normalizeMatchLabel === 'function' && normalizeMatchLabel(e.match) === normMatchVal)) && e.pos === posVal;
      });
      if (isDup) {
        showFormMsg('match-msg', 'Duplicate blocked: ' + matchVal + ' (' + posVal + ') has already been scouted!', true);
        return;
      }
      const { autoStrokes, autoStrokesByField } = collectCanvasStrokes(document.getElementById('custom-scouting-metrics'));
      const details = collectFormDetails('custom-scouting-metrics');
      if (autoStrokes.length) details._autoStrokes = autoStrokes;
      if (Object.keys(autoStrokesByField).length) details._autoStrokesByField = autoStrokesByField;
      details._formVersion = currentFormVersion;
      const submissionId = generateSubmissionId();
      const payload = { event_key: activeEvent, match_num: matchVal, team_num: team, position: posVal, submission_id: submissionId, data_json: JSON.stringify(details) };
      const nowMs = Date.now();
      const sub = await saveScoutingSubmission({
        team, url: '/api/scout', msgId: 'match-msg', label: 'Match report', payload
      });
      if (!sub.ok) return;
      _scoutingDataMutationSeq++;
      if (!simMode && (document.getElementById('eventChooser')?.value || '').trim() === activeEvent) {
        matchEntries.unshift({ id: sub.savedId, submissionId, queueId: sub.queueId, eventKey: activeEvent, match: matchVal, team, pos: posVal, scout: currentUserName || 'Scout', scoutEmail: currentUserEmail || '', time: new Date(nowMs).toLocaleTimeString(), createdAtMs: nowMs, details });
        saveScoutingEventCache(activeEvent);
        rebuildTeamAutoHistory();
        refreshDependentViews();
      }
      resetFormFields('custom-scouting-metrics');
      let nextMatch = '';
      const simpleM = matchVal.match(/^([A-Z]+)(\d+)$/);
      const elimM = matchVal.match(/^(SF|QF|EF)(\d+)-(\d+)$/);
      const finalM = matchVal.match(/^(F)(\d+)-(\d+)$/);
      if (simpleM) {
        nextMatch = simpleM[1] + (parseInt(simpleM[2], 10) + 1);
      } else if (elimM) {
        nextMatch = elimM[1] + (parseInt(elimM[2], 10) + 1) + '-' + elimM[3];
      } else if (finalM) {
        nextMatch = finalM[1] + finalM[2] + '-' + (parseInt(finalM[3], 10) + 1);
      }
      if (nextMatch) {
        const mInput = document.getElementById('matchNumSelect');
        if (mInput) mInput.value = nextMatch;
        if (typeof syncMatchTeamFromTBA === 'function') {
          if (!syncMatchTeamFromTBA()) {
            const tSel = document.getElementById('matchTeamSelect');
            if (tSel) tSel.value = '';
          }
        }
      }
    } catch (err) { showFormMsg('match-msg', 'Error: ' + err.message, true); }
    finally { _savingMatch = false; }
  }

  async function savePitReport() {
    if (_savingPit) return;
    if (simMode) { showFormMsg('pit-msg', 'Simulation Mode is active — exit Sim Mode before submitting real pit data.', true); return; }
    _savingPit = true;
    try {
      const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
      if (!activeEvent) { showFormMsg('pit-msg', 'No active event configured. Ask an Admin to select an event in Event Manager.', true); return; }
      if (!validateScoutingForm('custom-pit-metrics', 'pit-msg')) return;
      const team = document.getElementById('pitTeamSelect').value;
      if (!team) { showFormMsg('pit-msg', 'Please select a Team before submitting.', true); return; }
      if (pitEntries.some(e => String(e.team) === String(team))) {
        showFormMsg('pit-msg', `Duplicate blocked: Team ${team} already has a pit report!`, true);
        return;
      }
      const { autoStrokes, autoStrokesByField } = collectCanvasStrokes(document.getElementById('custom-pit-metrics'));
      const details = collectFormDetails('custom-pit-metrics');
      if (autoStrokes.length) details._autoStrokes = autoStrokes;
      if (Object.keys(autoStrokesByField).length) details._autoStrokesByField = autoStrokesByField;
      details._formVersion = currentFormVersion;
      const submissionId = generateSubmissionId();
      const payload = { event_key: activeEvent, team_num: team, submission_id: submissionId, data_json: JSON.stringify(details) };
      const nowMs = Date.now();
      const sub = await saveScoutingSubmission({
        team, url: '/api/pit', msgId: 'pit-msg', label: 'Pit report', payload
      });
      if (!sub.ok) return;
      _scoutingDataMutationSeq++;
      if (!simMode && (document.getElementById('eventChooser')?.value || '').trim() === activeEvent) {
        pitEntries.unshift({ id: sub.savedId, submissionId, queueId: sub.queueId, eventKey: activeEvent, team, scout: currentUserName || 'Scout', scoutEmail: currentUserEmail || '', time: new Date(nowMs).toLocaleTimeString(), createdAtMs: nowMs, details });
        saveScoutingEventCache(activeEvent);
        refreshDependentViews();
      }
      resetFormFields('custom-pit-metrics');
    } catch (err) { showFormMsg('pit-msg', 'Error: ' + err.message, true); }
    finally { _savingPit = false; }
  }

  // --- Shared Team List ---
  const teams = [];
  function renderTeams() {
    const validNums = new Set(teams.map(t => String(t.num)));
    const opts = teams.map(t => `<option value="${escHtml(t.num)}">Team ${escHtml(t.num)} — ${escHtml(t.name)}</option>`).join('');
    const emptyOpt = '<option value="">-- No Teams Loaded --</option>';
    const updateSel = (id, prefix) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const prev = sel.value;
      sel.innerHTML = teams.length ? (prefix + opts) : emptyOpt;
      if (prev && validNums.has(String(prev))) sel.value = prev;
    };
    updateSel('matchTeamSelect', '<option value="">Team...</option>');
    updateSel('pitTeamSelect', '');
    updateSel('insightsTeamSelect', '');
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
      const v0 = (i[0]?.value || '').trim();
      const v1 = (i[1]?.value || '').trim();
      obj[name] = (v0 !== '' && v1 !== '') ? (v0 + '-' + v1) : '';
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
      obj[name] = el.querySelector('canvas')?.dataset.marked === 'true' ? 'Field marked ✓' : '';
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
  const q = getOfflineQueue().filter(item => !removeMatchingQueueItem(item, url, ev, entry));
  saveOfflineQueue(q);
}
async function deleteMatchEntry(i) {
  const entry = matchEntries[i];
  if (entry && entry.id) {
    try { await apiFetch('/api/scout?id=' + encodeURIComponent(entry.id), { method: 'DELETE' }); } catch (_) { return; }
  } else if (entry) {
    removeQueuedEntry('/api/scout', entry);
  }
  _scoutingDataMutationSeq++;
  const curIdx = matchEntries.indexOf(entry);
  if (curIdx !== -1) matchEntries.splice(curIdx, 1);
  if (entry && entry.id && typeof logAudit === 'function') {
    logAudit(`Deleted match entry ${entry.match || '?'} (Team ${entry.team || '?'})`);
  }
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
  _scoutingDataMutationSeq++;
  const curIdx = pitEntries.indexOf(entry);
  if (curIdx !== -1) pitEntries.splice(curIdx, 1);
  if (entry && entry.id && typeof logAudit === 'function') {
    logAudit(`Deleted pit report (Team ${entry.team || '?'})`);
  }
  saveScoutingEventCache((document.getElementById('eventChooser')?.value || '').trim());
  refreshDependentViews();
}
function openDeleteAllModal() {
  document.getElementById('delete-all-modal').style.display = 'flex';
}
function resetLocalScoutingState() {
  _scoutingDataMutationSeq++;
  matchEntries.length = 0;
  pitEntries.length = 0;
  publishedAssignments = [];
  rawScheduleRows = [];
  if (typeof resetPicklistState === 'function') resetPicklistState();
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
  if (typeof saveOfflineQueue === 'function') saveOfflineQueue([]);
  else lsRemove('frc806_offline_queue');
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
  const colSpan = rowId.startsWith('ins-')
    ? (8 + (typeof getActiveRankedTasks === 'function' ? getActiveRankedTasks().length : 1))
    : (kind === 'pit' ? 4 : 6);
  const scopeKey = rowId.startsWith('ins-') ? `ins-${kind}-${idx}` : `${kind}-${idx}`;
  const containerId = `edit-form-${scopeKey}`;
  const targetMetrics = scoutingMetrics.map((m, i) =>({ m, i })).filter(x =>x.m.target === kind);
  const metricNames = new Set(targetMetrics.map(x =>x.m.name));
  const extraFields = Object.entries(d).filter(([k]) => !k.startsWith('_') && !metricNames.has(k));

  const errId = `edit-err-${scopeKey}`;
  const innerHtml = `
    <div id="${errId}" style="display:none; padding:0.55rem 0.75rem; border-radius:6px; margin-bottom:0.5rem; font-size:0.84rem;"></div>
    <div id="${containerId}" data-entry-id="${escHtml(entry.id ?? '')}" data-queue-id="${escHtml(entry.queueId ?? '')}" data-submission-id="${escHtml(entry.submissionId ?? '')}" style="background:var(--surface); border:1px solid var(--border); border-radius:8px; padding:0.85rem; margin-bottom:0.65rem;">
      ${targetMetrics.map(({ m, i }) => renderFieldHTML({ ...m, target: kind }, `edit-${scopeKey}-${i}`, containerId)).join('')}
      ${extraFields.length ? `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(190px, 1fr)); gap:0.5rem; margin-top:0.5rem;">
        ${extraFields.map(([k, v], fi) => `<div><label class="muted" style="font-size:0.75rem; display:block;">${escHtml(k)}</label><input type="text" data-edit-key="${escHtml(k)}" data-edit-is-array="${Array.isArray(v) ? '1' : '0'}" id="edit-${scopeKey}-extra-${fi}" value="${escHtml(Array.isArray(v) ? v.join(', ') : String(v ?? ''))}" style="margin:0; padding:0.3rem 0.5rem; font-size:0.84rem;" /></div>`).join('')}
      </div>` : ''}
    </div>
    <div style="display:flex; gap:0.4rem;">
      <button class="btn btn-sm" onclick="saveEditedEntry('${kind}', ${idx}, '${escJsAttr(rowId)}')">Save Changes</button>
      <button class="btn btn-secondary btn-sm" onclick="${rowId.startsWith('ins-') ? 'renderInsights()' : 'renderScoutingData()'}">Cancel</button>
    </div>`;
  row.innerHTML = isTr ? `<td colspan="${colSpan}" style="padding:0.85rem;">${innerHtml}</td>` : innerHtml;

  const container = document.getElementById(containerId);
  if (container) {
    let fieldCanvasIdx = 0;
    container.querySelectorAll('.scout-field').forEach(el => {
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
      } else if (type === 'range' && typeof val === 'string') {
        const rMatch = val.trim().match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/);
        if (rMatch) {
          const inputs = el.querySelectorAll('input[type="number"]');
          if (inputs[0]) inputs[0].value = rMatch[1];
          if (inputs[1]) inputs[1].value = rMatch[2];
        }
      } else if (type === 'multi') {
        const arr = Array.isArray(val) ? val : (val ? [String(val)] : []);
        el.querySelectorAll('input[type="checkbox"]').forEach(cb => {
          const lbl = cb.parentElement.textContent.trim();
          const otherMatch = arr.find(v => String(v).startsWith('Other: '));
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
        el.querySelectorAll('input[type="radio"]').forEach(rb => {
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
          const isPrimary = fieldCanvasIdx === 0;
          fieldCanvasIdx++;
          const hasByField = d._autoStrokesByField && typeof d._autoStrokesByField === 'object' && Object.hasOwn(d._autoStrokesByField, name);
          const storedStrokes = hasByField
            ? d._autoStrokesByField[name]
            : (isPrimary ? d._autoStrokes : null);
          if (Array.isArray(storedStrokes) && storedStrokes.length) {
            const cleanStrokes = storedStrokes
              .map(s => sanitizeStrokePts(s))
              .filter(s => s.length > 0);
            if (cleanStrokes.length) {
              c._strokes = cleanStrokes;
              c.dataset.marked = 'true';
              drawStrokeList(c.getContext('2d'), c._strokes, c.width, c.height, { color: '#f97316', lineWidth: 4, dotRadius: 2 });
            } else {
              c._strokes = [];
              c.dataset.marked = 'false';
            }
          } else if (!Array.isArray(storedStrokes) && val) {
            c.dataset.marked = 'true';
          }
          bindFieldDrawCanvas(c, () => updateConditionalFields(containerId));
        }
      }
    });
    // Wire conditional updates to this edit container
    container.querySelectorAll('input').forEach(inp => {
      inp.addEventListener('change', () => updateConditionalFields(containerId));
      inp.addEventListener('input', () => updateConditionalFields(containerId));
    });
    updateConditionalFields(containerId);
  }
}
async function saveEditedEntry(kind, idx, rowId) {
  const list = kind === 'pit' ? pitEntries : matchEntries;
  const scopeKey = rowId && rowId.startsWith('ins-') ? `ins-${kind}-${idx}` : `${kind}-${idx}`;
  const containerId = `edit-form-${scopeKey}`;
  const errId = `edit-err-${scopeKey}`;
  const container = document.getElementById(containerId);
  if (!container) return;
  const entryIdAttr = container.dataset.entryId || '';
  const queueIdAttr = container.dataset.queueId || '';
  const submissionIdAttr = container.dataset.submissionId || '';
  const hasIdentityAttr = Boolean(entryIdAttr || queueIdAttr || submissionIdAttr);
  let entry = (entryIdAttr ? list.find(e => e.id !== null && e.id !== undefined && String(e.id) === entryIdAttr) : null)
    || (queueIdAttr ? list.find(e => e.queueId && String(e.queueId) === queueIdAttr) : null)
    || (submissionIdAttr ? list.find(e => e.submissionId && String(e.submissionId) === submissionIdAttr) : null);
  if (!entry) {
    if (hasIdentityAttr) {
      showFormMsg(errId, 'This entry was refreshed or removed in the background. Please click Cancel and reopen Edit.', true);
      return;
    }
    entry = list[idx];
  }
  if (!entry) return;
  if (!validateScoutingForm(containerId, errId)) return;
  const updated = collectFormDetails(containerId);
  const { autoStrokes, autoStrokesByField } = collectCanvasStrokes(container);
  if (autoStrokes.length) updated._autoStrokes = autoStrokes;
  if (Object.keys(autoStrokesByField).length) updated._autoStrokesByField = autoStrokesByField;
  const prevDetails = normalizeDetails(entry.details);
  if (prevDetails._formVersion !== undefined) updated._formVersion = prevDetails._formVersion;
  container.querySelectorAll('input[data-edit-key]').forEach(inp => {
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
        body: JSON.stringify({ id: entry.id, data_json: JSON.stringify(updated) }),
        silent: true
      });
    } else if (!simMode && typeof getOfflineQueue === 'function') {
      const targetUrl = kind === 'pit' ? '/api/pit' : '/api/scout';
      const ev = (entry.eventKey || document.getElementById('eventChooser')?.value || '').trim();
      const q = getOfflineQueue().map(item =>
        removeMatchingQueueItem(item, targetUrl, ev, entry)
          ? { ...item, editRev: (item.editRev || 0) + 1, body: { ...item.body, data_json: JSON.stringify(updated) } }
          : item
      );
      saveOfflineQueue(q);
    }
    _scoutingDataMutationSeq++;
    entry.details = updated;
    if (entry && entry.id && typeof logAudit === 'function') {
      logAudit(kind === 'pit' ? `Edited pit report (Team ${entry.team || '?'})` : `Edited match entry ${entry.match || '?'} (Team ${entry.team || '?'})`);
    }
    saveScoutingEventCache((entry.eventKey || document.getElementById('eventChooser')?.value || '').trim());
    if (kind === 'match') rebuildTeamAutoHistory();
    refreshDependentViews();
  } catch (err) {
    if (err?.isAuthExpired || err?.status === 401) {
      authSessionExpired = true;
      updateNetworkStatus(isOffline);
    }
    showFormMsg(errId, String(err?.message || 'Failed to save changes.'), true);
  }
}
function renderScoutingData() {
  const mt = document.getElementById('data-match-tbody');
  const pt = document.getElementById('data-pit-tbody');
  const role = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
  const canEdit = role === 'admin' || role === 'scouting_lead';
  const qList = typeof getOfflineQueue === 'function' ? getOfflineQueue() : [];
  const queuedIds = new Set();
  qList.forEach(item => {
    if (item?.clientId) queuedIds.add(String(item.clientId));
    if (item?.body?.submission_id) queuedIds.add(String(item.body.submission_id));
  });
  const isEntryQueued = e => Boolean(
    (e?.queueId && queuedIds.has(String(e.queueId))) ||
    (e?.submissionId && queuedIds.has(String(e.submissionId))) ||
    (!simMode && (e?.id === null || e?.id === undefined))
  );
  const queuedBadge = e => isEntryQueued(e) ? ` <span class="badge badge-warn" style="margin-left:0.35rem; font-size:0.7rem;">Queued</span>` : '';
  const hasTbaLookup = typeof tbaMatchLookup === 'object' && tbaMatchLookup && Object.keys(tbaMatchLookup).length > 0;
  const notInTbaBadge = e => {
    if (simMode || !hasTbaLookup) return '';
    const norm = typeof normalizeMatchLabel === 'function' ? normalizeMatchLabel(e?.match) : String(e?.match || '').trim().toUpperCase();
    if (!norm || norm.startsWith('PR')) return '';
    if (Object.hasOwn(tbaMatchLookup, norm)) return '';
    return ` <span class="badge badge-warn" style="margin-left:0.35rem; font-size:0.7rem;" title="Match not found in loaded TBA schedule — check for a typo">Not in TBA</span>`;
  };
  if (mt) mt.innerHTML = matchEntries.map((e, i) =>{
    const editBtn = canDeleteEntry(e) ? `<button class="btn btn-secondary btn-sm" style="margin-right:0.25rem;" onclick="editScoutingEntry('match', ${i})">Edit</button>` : '';
    const delBtn = canDeleteEntry(e) ? `<button class="btn btn-secondary btn-sm" onclick="deleteMatchEntry(${i})">✕</button>` : '';
    return `<tr style="cursor:pointer;" onclick="toggleEntryDetail('m-det-${i}')"><td><strong>${escHtml(e.match)}</strong>${queuedBadge(e)}${notInTbaBadge(e)}</td><td>Team ${escHtml(e.team)}</td><td>${escHtml(e.pos)}</td><td>${escHtml(e.scout)}</td><td class="muted">${escHtml(e.time)}</td><td onclick="event.stopPropagation()">${editBtn}${delBtn}</td></tr>` +
           `<tr id="m-det-${i}" style="display:none; background:var(--surface-2);"><td colspan="6" class="muted" style="font-size:0.85rem; padding:0.6rem 0.75rem;">${formatDetailsSummary(e.details)}</td></tr>`;
  }).join('') || '<tr><td colspan="6" class="muted">No match entries yet.</td></tr>';
  if (pt) pt.innerHTML = pitEntries.map((e, i) =>{
    const editBtn = canDeleteEntry(e) ? `<button class="btn btn-secondary btn-sm" style="margin-right:0.25rem;" onclick="editScoutingEntry('pit', ${i})">Edit</button>` : '';
    const delBtn = canDeleteEntry(e) ? `<button class="btn btn-secondary btn-sm" onclick="deletePitEntry(${i})">✕</button>` : '';
    return `<tr style="cursor:pointer;" onclick="toggleEntryDetail('p-det-${i}')"><td><strong>Team ${escHtml(e.team)}</strong>${queuedBadge(e)}</td><td>${escHtml(e.scout)}</td><td class="muted">${escHtml(e.time)}</td><td onclick="event.stopPropagation()">${editBtn}${delBtn}</td></tr>` +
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


// --- Field Map Helper (R2 primary via /assets/field.png, Pages asset fallback) ---
  const rebuiltFieldImg = new Image();
  let rebuiltFieldImgError = false;
  rebuiltFieldImg.src = '/assets/field.png';

  function fitFieldCanvasToImage(c) {
    if (!c || !rebuiltFieldImg.complete || !(rebuiltFieldImg.naturalWidth > 0) || !(rebuiltFieldImg.naturalHeight > 0)) return;
    if (!c.dataset.goalW) c.dataset.goalW = String(c.width || 770);
    if (!c.dataset.goalH) c.dataset.goalH = String(c.height || 370);
    if (!c.dataset.goalMaxW && c.style.maxWidth && /^\d+(\.\d+)?px$/i.test(c.style.maxWidth.trim())) {
      c.dataset.goalMaxW = String(parseFloat(c.style.maxWidth));
    }
    const goalW = Number(c.dataset.goalW) || 770;
    const goalH = Number(c.dataset.goalH) || 370;
    const natW = rebuiltFieldImg.naturalWidth;
    const natH = rebuiltFieldImg.naturalHeight;
    // Scale up or down proportionally to fit inside the goal box.
    const scale = Math.min(goalW / natW, goalH / natH);
    const fitW = Math.max(1, Math.round(natW * scale));
    const fitH = Math.max(1, Math.round(natH * scale));
    if (c.width !== fitW || c.height !== fitH) {
      c.width = fitW;
      c.height = fitH;
    }
    const desiredRatio = `${natW} / ${natH}`;
    if (c.style.aspectRatio !== desiredRatio) {
      c.style.aspectRatio = desiredRatio;
    }
    if (c.dataset.goalMaxW) {
      const baseMaxW = Number(c.dataset.goalMaxW);
      if (Number.isFinite(baseMaxW) && baseMaxW > 0) {
        const nextMaxW = fitW < goalW ? Math.max(120, Math.round(baseMaxW * (fitW / goalW))) : baseMaxW;
        if (c.style.maxWidth !== `${nextMaxW}px`) c.style.maxWidth = `${nextMaxW}px`;
      }
    }
    if (c.style.height && c.style.height !== 'auto') {
      c.style.height = 'auto';
    }
  }

  function redrawAllFieldCanvases() {
    document.querySelectorAll('canvas.field-draw-canvas').forEach(c => {
      drawRebuiltField(c);
      if (Array.isArray(c._strokes) && c._strokes.length && typeof drawStrokeList === 'function') {
        drawStrokeList(c.getContext('2d'), c._strokes, c.width, c.height, { color: '#f97316', lineWidth: 4, dotRadius: 2 });
      }
    });
    const sel = document.getElementById('insightsTeamSelect');
    if (sel && typeof drawHeatmap === 'function') drawHeatmap(sel.value);
    if (typeof renderMatchAutoOverlay === 'function') renderMatchAutoOverlay();
    if (typeof redrawPitOverlay === 'function') redrawPitOverlay();
  }

  rebuiltFieldImg.onload = () => {
    rebuiltFieldImgError = false;
    redrawAllFieldCanvases();
  };
  rebuiltFieldImg.onerror = () => {
    rebuiltFieldImgError = true;
    redrawAllFieldCanvases();
  };

  function drawRebuiltField(c) {
    fitFieldCanvasToImage(c);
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
      const label = (typeof getActiveSeasonConfig === 'function' ? getActiveSeasonConfig().label : '') || 'Field';
      ctx.fillText(rebuiltFieldImgError ? `${label} image unavailable offline.` : `Loading ${label} Image...`, 14, h / 2);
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
          const target = containerId === 'custom-pit-metrics' ? 'pit' : 'match';
          const metricName = el.dataset.name;
          const metric = typeof scoutingMetrics !== 'undefined' ? scoutingMetrics.find(x => x.target === target && x.name === metricName) : null;
          const defVal = (metric && metric.val !== undefined && metric.val !== '') ? String(metric.val) : (el.dataset.defaultVal || '3');
          inp.value = defVal;
          const strong = el.querySelector('strong');
          if (strong) strong.textContent = defVal;
        }
      } else if (type === 'multi' || type === 'single') {
        el.querySelectorAll('input[type="checkbox"], input[type="radio"]').forEach(inp =>{ inp.checked = false; });
        const ot = el.querySelector('.other-text-input');
        if (ot) { ot.value = ''; ot.style.display = 'none'; }
      } else if (type === 'pos_int' || type === 'pos_dec') {
        el.querySelectorAll('input').forEach(inp =>{ inp.value = '0'; });
      } else if (type === 'text' || type === 'range') {
        el.querySelectorAll('input').forEach(inp =>{ inp.value = ''; });
      } else if (type === 'field') {
        const c = el.querySelector('canvas');
        if (c) { c._strokes = []; c.dataset.marked = 'false'; drawRebuiltField(c); }
      }
    });
    updateConditionalFields(containerId);
  }
  function clearMatchForm() {
    resetFormFields('custom-scouting-metrics');
    const msgEl = document.getElementById('match-msg');
    if (msgEl) msgEl.style.display = 'none';
    if (typeof syncMatchTeamFromTBA === 'function') syncMatchTeamFromTBA();
  }
  function clearPitForm() {
    resetFormFields('custom-pit-metrics');
    const msgEl = document.getElementById('pit-msg');
    if (msgEl) msgEl.style.display = 'none';
  }


// --- Persistent Offline Queue (IndexedDB-backed with localStorage migration) & Auto-Sync ---
  const IDB_NAME = 'frc806_offline_db';
  const IDB_STORE = 'kv';
  const IDB_QUEUE_KEY = 'offline_queue';
  const IDB_QUEUE_REV_KEY = 'offline_queue_rev';
  let isSyncingOfflineQueue = false;
  let _idbPromise = null;
  var _offlineQueueCache = null;

  let _offlineQueueRev = 0;

  function _unwrapQueueEnvelope(raw, companionRev) {
    const cRev = Number(companionRev);
    const hasCompanion = companionRev !== undefined && companionRev !== null && Number.isFinite(cRev) && cRev >= 0;
    if (Array.isArray(raw)) return { rev: hasCompanion ? cRev : 0, items: raw };
    if (raw && typeof raw === 'object' && Array.isArray(raw.items)) {
      const r = Number.isFinite(Number(raw.rev)) ? Number(raw.rev) : 0;
      return { rev: hasCompanion ? Math.max(r, cRev) : r, items: raw.items };
    }
    return { rev: -1, items: [] };
  }

  function openOfflineDb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (_idbPromise) return _idbPromise;
    _idbPromise = new Promise(resolve => {
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => { _idbPromise = null; resolve(null); };
        req.onblocked = () => { _idbPromise = null; resolve(null); };
      } catch (_) {
        _idbPromise = null;
        resolve(null);
      }
    });
    return _idbPromise;
  }

  async function idbGet(key) {
    const db = await openOfflineDb();
    if (!db) return undefined;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(undefined);
      } catch (_) {
        resolve(undefined);
      }
    });
  }

  async function idbSet(key, val) {
    const db = await openOfflineDb();
    if (!db) return false;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(val, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  async function hydrateOfflineQueueFromIdb() {
    try {
      let legacyRaw = null;
      let lsRevRaw = null;
      let lsParsed = null;
      try {
        legacyRaw = localStorage.getItem('frc806_offline_queue');
        lsRevRaw = localStorage.getItem('frc806_offline_queue_rev');
        if (legacyRaw) lsParsed = JSON.parse(legacyRaw);
      } catch (_) {
        lsParsed = null;
      }
      const lsEnv = lsParsed !== null ? _unwrapQueueEnvelope(lsParsed, lsRevRaw) : { rev: -1, items: [] };
      const [idbRaw, idbRevRaw] = await Promise.all([
        idbGet(IDB_QUEUE_KEY),
        idbGet(IDB_QUEUE_REV_KEY)
      ]);
      const idbEnv = _unwrapQueueEnvelope(idbRaw, idbRevRaw);

      let chosen;
      if (idbEnv.rev > lsEnv.rev && idbEnv.rev >= 0) {
        chosen = idbEnv;
      } else if (lsEnv.rev > idbEnv.rev && lsEnv.rev >= 0) {
        chosen = lsEnv;
      } else if (idbEnv.rev === 0 && lsEnv.rev === 0) {
        // Legacy unversioned migration: merge once and promote to timestamp revision
        const base = idbEnv.items.slice();
        const seen = new Set(base.map(i => i?.body?.submission_id || i?.clientId));
        for (const item of lsEnv.items) {
          const k = item?.body?.submission_id || item?.clientId;
          if (!seen.has(k)) { base.push(item); seen.add(k); }
        }
        chosen = { rev: Date.now(), items: base };
      } else {
        chosen = idbEnv.rev >= 0 ? idbEnv : lsEnv;
      }

      const memRev = _offlineQueueRev;
      if (Array.isArray(_offlineQueueCache) && memRev > chosen.rev) {
        chosen = { rev: memRev, items: _offlineQueueCache.slice() };
      }

      const finalItems = Array.isArray(chosen.items) ? chosen.items.slice() : [];
      const finalRev = Math.max(0, chosen.rev || 0);
      _offlineQueueCache = finalItems;
      _offlineQueueRev = finalRev;

      if (finalRev > idbEnv.rev || !Array.isArray(idbRaw)) {
        await idbSet(IDB_QUEUE_KEY, finalItems);
        await idbSet(IDB_QUEUE_REV_KEY, finalRev);
      }
      if (finalRev > lsEnv.rev || (legacyRaw && !Array.isArray(lsParsed))) {
        try {
          localStorage.setItem('frc806_offline_queue', JSON.stringify(finalItems));
          localStorage.setItem('frc806_offline_queue_rev', String(finalRev));
        } catch (_) {}
      }
      updateNetworkStatus(!navigator.onLine);
    } catch (_) {}
  }

  function getOfflineQueue() {
    if (Array.isArray(_offlineQueueCache)) return _offlineQueueCache;
    try {
      const env = _unwrapQueueEnvelope(
        JSON.parse(localStorage.getItem('frc806_offline_queue') || '[]'),
        localStorage.getItem('frc806_offline_queue_rev')
      );
      _offlineQueueCache = Array.isArray(env.items) ? env.items : [];
      if (env.rev > _offlineQueueRev) _offlineQueueRev = env.rev;
    } catch (_) {
      _offlineQueueCache = [];
    }
    return _offlineQueueCache;
  }

  function saveOfflineQueue(q) {
    const clean = Array.isArray(q) ? q : [];
    const nextRev = Math.max(Date.now(), _offlineQueueRev + 1);
    _offlineQueueCache = clean;
    _offlineQueueRev = nextRev;
    const serialized = JSON.stringify(clean);
    let lsSaved = false;
    try {
      localStorage.setItem('frc806_offline_queue', serialized);
      localStorage.setItem('frc806_offline_queue_rev', String(nextRev));
      lsSaved = true;
    } catch (_) {
      // Attempt to free disposable event caches if localStorage quota is full
      clearAllScoutingEventCaches();
      try {
        localStorage.setItem('frc806_offline_queue', serialized);
        localStorage.setItem('frc806_offline_queue_rev', String(nextRev));
        lsSaved = true;
      } catch (_) {
        lsSaved = false;
      }
    }
    if (!lsSaved && clean.length > 0 && typeof showGlobalError === 'function') {
      showGlobalError('Browser storage is full — offline queue kept in IndexedDB only. Sync or export via QR soon.');
    }
    idbSet(IDB_QUEUE_KEY, clean).catch(() => {});
    idbSet(IDB_QUEUE_REV_KEY, nextRev).catch(() => {});
    updateNetworkStatus(isOffline);
  }

  function enqueueOfflineItem(url, body) {
    const q = getOfflineQueue().slice();
    if (body && typeof body === 'object' && !body.submission_id && typeof generateSubmissionId === 'function') {
      body.submission_id = generateSubmissionId();
    }
    const subId = body && body.submission_id ? String(body.submission_id) : '';
    if (subId) {
      const existing = q.find(item => item?.body?.submission_id === subId);
      if (existing) return existing.clientId;
    }
    const clientId = subId || (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8));
    q.push({ clientId, url, body, scout: currentUserName || 'Scout', createdAtMs: Date.now() });
    saveOfflineQueue(q);
    return clientId;
  }

  async function syncOfflineQueue() {
    if (simMode || isSyncingOfflineQueue) return { synced: 0, dropped: 0, reasons: [] };
    const q = getOfflineQueue().slice();
    if (!q.length) return { synced: 0, dropped: 0, reasons: [] };
    isSyncingOfflineQueue = true;
    updateNetworkStatus(!navigator.onLine);
    const completedIds = new Set();
    let syncedMatches = 0;
    let syncedPits = 0;
    let dropped = 0;
    let alreadySyncedCount = 0;
    let lockedDropped = 0;
    const dropReasons = [];
    const syncedTeams = [];
    try {
      for (const item of q) {
        // Re-check item still exists in live queue (may have been deleted/edited mid-sync)
        const liveItem = getOfflineQueue().find(x => x?.clientId === item?.clientId);
        if (!liveItem) continue;
        const sentEditRev = liveItem.editRev || 0;
        const sentDataJson = liveItem.body?.data_json;
        try {
          let syncedId = liveItem._syncedId !== undefined && liveItem._syncedId !== null ? liveItem._syncedId : null;
          if (syncedId !== null) {
            await apiFetch(liveItem.url, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: syncedId, data_json: sentDataJson }),
              silent: true
            });
          } else {
            const resData = await apiFetch(liveItem.url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(liveItem.body),
              silent: true
            });
            if (resData && resData.id !== undefined && resData.id !== null) syncedId = resData.id;
          }
          authSessionExpired = false;
          // Check whether the scout edited this queued entry while the request was in flight
          const afterItem = getOfflineQueue().find(x => x?.clientId === liveItem.clientId);
          const editedInFlight = Boolean(
            afterItem && ((afterItem.editRev || 0) !== sentEditRev || afterItem.body?.data_json !== sentDataJson)
          );
          if (editedInFlight && syncedId !== null) {
            const putRev = afterItem.editRev || 0;
            const putDataJson = afterItem.body?.data_json;
            try {
              await apiFetch(liveItem.url, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: syncedId, data_json: putDataJson }),
                silent: true
              });
              const afterPut = getOfflineQueue().find(x => x?.clientId === liveItem.clientId);
              if (afterPut && ((afterPut.editRev || 0) !== putRev || afterPut.body?.data_json !== putDataJson)) {
                saveOfflineQueue(getOfflineQueue().map(x => x?.clientId === liveItem.clientId ? { ...x, _syncedId: syncedId } : x));
              } else {
                completedIds.add(liveItem.clientId);
              }
            } catch (putErr) {
              if (putErr?.isAuthExpired || putErr?.status === 401) authSessionExpired = true;
              // Persist server row id so the next sync retries via PUT instead of duplicating/losing edits
              saveOfflineQueue(getOfflineQueue().map(x => x?.clientId === liveItem.clientId ? { ...x, _syncedId: syncedId } : x));
            }
          } else {
            completedIds.add(liveItem.clientId);
          }
          if (completedIds.has(liveItem.clientId)) {
            if (liveItem.url === '/api/scout') syncedMatches++;
            else if (liveItem.url === '/api/pit') syncedPits++;
            if (liveItem.body && liveItem.body.team_num) syncedTeams.push('Team ' + liveItem.body.team_num);
          }
        } catch (err) {
          const isAuthOrNet = Boolean(
            err?.isNetworkError
            || err?.isAuthExpired
            || err?.isNonJsonResponse
            || err?.status === 401
          );
          if (isAuthOrNet) {
            if (err?.isAuthExpired || err?.status === 401) {
              authSessionExpired = true;
            }
            // Stop loop immediately — session expired, captive portal, or offline
            break;
          }
          const isConfirmedPermanent = Boolean(
            err?.isApiJsonError && [400, 409, 422, 423].includes(Number(err?.status))
          );
          if (!isConfirmedPermanent) {
            // Retain on 403, 408, 429, 5xx, or unrecognized errors
            continue;
          }
          const errMsg = String(err?.message || '');
          if (Number(err?.status) === 409 && /submission_id already used/i.test(errMsg)) {
            // Cross-device QR relay already synced this exact submission
            completedIds.add(liveItem.clientId);
            alreadySyncedCount++;
            continue;
          }
          completedIds.add(liveItem.clientId);
          dropped++;
          if (Number(err?.status) === 423) lockedDropped++;
          if (errMsg) dropReasons.push(errMsg);
        }
      }
      if (completedIds.size > 0) {
        saveOfflineQueue(getOfflineQueue().filter(item => !completedIds.has(item?.clientId)));
      }
      const totalSynced = syncedMatches + syncedPits;
      if (totalSynced > 0 || alreadySyncedCount > 0) {
        const parts = [];
        if (syncedMatches) parts.push(`${syncedMatches} match report(s)`);
        if (syncedPits) parts.push(`${syncedPits} pit report(s)`);
        if (alreadySyncedCount) parts.push(`${alreadySyncedCount} already synced`);
        const teamSummary = syncedTeams.length ? ` (${[...new Set(syncedTeams)].join(', ')})` : '';
        const msg = totalSynced > 0
          ? `✓ Back online! Auto-synced ${parts.join(' & ')} to D1${teamSummary}.`
          : `✓ Cleared ${alreadySyncedCount} QR-relayed report(s) already synced by another device.`;
        showSyncNotification(msg);
      }
      let reloadErr = '';
      if ((totalSynced > 0 || dropped > 0 || alreadySyncedCount > 0) && typeof loadD1ScoutingData === 'function') {
        const banner = document.getElementById('global-error-banner');
        const textEl = document.getElementById('global-error-text');
        if (banner && dropped > 0 && banner.style.display !== 'none' && textEl?.style.color === 'var(--red)') {
          banner.style.display = 'none';
        }
        await loadD1ScoutingData();
        if (banner && banner.style.display !== 'none' && textEl?.style.color === 'var(--red)' && textEl.textContent) {
          reloadErr = textEl.textContent;
        }
      }
      if (dropped > 0 && typeof showGlobalError === 'function') {
        const lockNote = lockedDropped ? ` (${lockedDropped} because event is locked/read-only)` : '';
        const uniqueReasons = [...new Set(dropReasons)].slice(0, 3);
        const reasonText = uniqueReasons.length ? `: ${uniqueReasons.join('; ')}` : '.';
        const dropMsg = `Dropped ${dropped} queued submission(s) rejected by the server${lockNote}${reasonText}`;
        if (reloadErr) {
          const cleanReload = reloadErr.replace(/^Error:\s*/i, '');
          showGlobalError(`${dropMsg} Also: ${cleanReload}`);
        } else {
          showGlobalError(dropMsg);
        }
      }
      return { synced: totalSynced, dropped, alreadySynced: alreadySyncedCount, reasons: dropReasons };
    } finally {
      isSyncingOfflineQueue = false;
      updateNetworkStatus(!navigator.onLine);
    }
  }

  // --- Lightweight ETag & Incremental Live Polling (60s interval when visible, online, and on a live data view) ---
  const _scoutingEtags = { scout: {}, pit: {} };
  const _scoutingPollMeta = { scout: {}, pit: {} };
  let isPollingScoutingData = false;
  let _pollAuthFailCount = 0;
  const LIVE_POLL_VIEWS = ['scoutdata', 'leaderboard', 'insights', 'picklist', 'comparison', 'pitdisplay'];
  async function pollD1ScoutingData() {
    if (document.hidden || !isLoggedIn || !navigator.onLine || simMode || authSessionExpired || isSyncingOfflineQueue || isPollingScoutingData) return;
    if (!LIVE_POLL_VIEWS.some(v => isViewActive(v))) return;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!ev) return;
    const startSeq = _scoutingDataMutationSeq;
    isPollingScoutingData = true;
    let cycleAuthFailed = false;
    try {
      const fetchWithEtag = async (kind, path) => {
        const headers = {};
        const prev = _scoutingEtags[kind][ev];
        if (prev) headers['If-None-Match'] = prev;
        const meta = _scoutingPollMeta[kind][ev];
        let qs = '?event=' + encodeURIComponent(ev);
        if (meta && meta.maxId > 0 && meta.mut) {
          qs += `&since_id=${encodeURIComponent(meta.maxId)}&since_mut=${encodeURIComponent(meta.mut)}`;
        }
        const res = await fetch(path + qs, { headers, credentials: 'same-origin', redirect: 'manual', cache: 'no-store' });
        if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400 && res.status !== 304) || res.status === 401) {
          cycleAuthFailed = true;
          return null;
        }
        const nextEtag = res.headers.get('ETag');
        if (res.status === 304 || !res.ok) return null;
        const json = await res.json().catch(() => null);
        if (!json || !Array.isArray(json.results)) return null;
        if (nextEtag) _scoutingEtags[kind][ev] = nextEtag;
        const nextMut = typeof json.mut === 'string' ? json.mut : (res.headers.get('X-Data-Mut') || '');
        const maxNew = json.results.reduce((m, r) => Math.max(m, Number(r?.id) || 0), 0);
        const maxId = json.incremental ? Math.max(meta?.maxId || 0, maxNew) : maxNew;
        _scoutingPollMeta[kind][ev] = { mut: nextMut, maxId };
        return json;
      };
      const [mData, pData] = await Promise.all([
        fetchWithEtag('scout', '/api/scout').catch(() => null),
        fetchWithEtag('pit', '/api/pit').catch(() => null)
      ]);
      if (cycleAuthFailed) {
        _pollAuthFailCount++;
        if (_pollAuthFailCount >= 2) {
          authSessionExpired = true;
          updateNetworkStatus(isOffline);
        }
        return;
      }
      _pollAuthFailCount = 0;
      if (simMode || _scoutingDataMutationSeq !== startSeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
      const mapMatch = r => {
        let details = {};
        try { details = normalizeDetails(JSON.parse(r.data_json || '{}')); } catch (_) { details = normalizeDetails(r.data_json); }
        return {
          id: r.id,
          submissionId: r.submission_id || null,
          eventKey: ev,
          match: r.match_num,
          team: r.team_num,
          pos: r.position,
          scout: r.scout_name || r.scout_email || 'Scout',
          scoutEmail: r.scout_email || '',
          time: formatD1Time(r.created_at),
          createdAtMs: parseD1UtcMs(r.created_at),
          details
        };
      };
      const mapPit = r => {
        let details = {};
        try { details = normalizeDetails(JSON.parse(r.data_json || '{}')); } catch (_) { details = normalizeDetails(r.data_json); }
        return {
          id: r.id,
          submissionId: r.submission_id || null,
          eventKey: ev,
          team: r.team_num,
          scout: r.scout_name || r.scout_email || 'Scout',
          scoutEmail: r.scout_email || '',
          time: formatD1Time(r.created_at),
          createdAtMs: parseD1UtcMs(r.created_at),
          details
        };
      };
      const applyRows = (target, rows, mapper, incremental) => {
        if (incremental) {
          const seen = new Set(target.map(x => Number(x?.id) || 0));
          rows.forEach(r => {
            const id = Number(r?.id) || 0;
            if (id && !seen.has(id)) {
              seen.add(id);
              target.push(mapper(r));
            }
          });
          target.sort((a, b) => (Number(b?.id) || 0) - (Number(a?.id) || 0));
        } else {
          target.length = 0;
          rows.forEach(r => target.push(mapper(r)));
        }
      };
      if (mData) {
        applyRows(matchEntries, mData.results, mapMatch, Boolean(mData.incremental));
        if (!simMode) lsSetJson('frc806_cache_scout_' + ev, matchEntries);
      }
      if (pData) {
        applyRows(pitEntries, pData.results, mapPit, Boolean(pData.incremental));
        if (!simMode) lsSetJson('frc806_cache_pit_' + ev, pitEntries);
      }
      if (mData || pData) {
        hydrateOfflineQueueIntoEntries(ev);
        rebuildTeamAutoHistory();
        if (!document.querySelector('[id^="edit-form-"]')) {
          refreshDependentViews();
        }
      }
    } finally {
      isPollingScoutingData = false;
    }
  }

  // --- Offline QR Backup & Relay (Zero-dependency) ---
  function fnv1aHex(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  let _activeQrPayloadStr = '';
  let _qrStream = null;
  let _qrScanTimer = null;

  function compactAutoStrokesForQr(strokes, maxStrokes = 5, maxPtsPerStroke = 12) {
    if (!Array.isArray(strokes) || !strokes.length) return '';
    const out = [];
    for (let sIdx = 0; sIdx < strokes.length && out.length < maxStrokes; sIdx++) {
      const s = strokes[sIdx];
      if (!Array.isArray(s) || !s.length) continue;
      const pts = [];
      if (s.length <= maxPtsPerStroke) {
        for (let i = 0; i < s.length; i++) pts.push(s[i]);
      } else {
        for (let i = 0; i < maxPtsPerStroke; i++) {
          const idx = Math.round((i * (s.length - 1)) / (maxPtsPerStroke - 1));
          pts.push(s[idx]);
        }
      }
      const enc = [];
      for (const pt of pts) {
        if (!Array.isArray(pt) || pt.length < 2) continue;
        const x = Number(pt[0]);
        const y = Number(pt[1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        enc.push(`${Math.max(0, Math.min(999, Math.round(x * 999)))},${Math.max(0, Math.min(999, Math.round(y * 999)))}`);
      }
      if (enc.length) out.push(enc.join(';'));
    }
    return out.join('|');
  }

  function expandAutoStrokesFromQr(str) {
    if (typeof str !== 'string' || !str.trim()) return [];
    return str.split('|').map(seg => {
      return seg.split(';').map(pair => {
        const parts = pair.split(',');
        if (parts.length < 2) return null;
        const x = parseInt(parts[0], 10);
        const y = parseInt(parts[1], 10);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        return [Math.round((x / 999) * 1000) / 1000, Math.round((y / 999) * 1000) / 1000];
      }).filter(Boolean);
    }).filter(s => s.length > 0);
  }

  function buildQrPayloadForItem(item) {
    const rawBody = (item && item.body && typeof item.body === 'object') ? item.body : {};
    const qrBody = { ...rawBody };
    if (typeof qrBody.data_json === 'string') {
      try {
        const parsed = JSON.parse(qrBody.data_json);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const compact = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (k === '_autoStrokesByField') continue;
            if (v === '' || v === null || v === undefined) continue;
            if (k === '_autoStrokes' && Array.isArray(v) && v.length) {
              const pStr = compactAutoStrokesForQr(v);
              if (pStr) compact._p = pStr;
              continue;
            }
            compact[k] = v;
          }
          qrBody.data = compact;
          delete qrBody.data_json;
        }
      } catch (_) {}
    }
    const core = {
      v: 1,
      submission_id: qrBody.submission_id || item?.clientId || generateSubmissionId(),
      url: item?.url === '/api/pit' ? '/api/pit' : '/api/scout',
      body: qrBody
    };
    const sig = fnv1aHex(JSON.stringify(core));
    return JSON.stringify({ ...core, checksum: sig });
  }

  function showQrModalMsg(text, isErr) {
    const el = document.getElementById('qr-modal-msg');
    if (!el) return;
    el.style.display = 'block';
    el.style.color = isErr ? 'var(--red)' : 'var(--green)';
    el.textContent = text;
  }

  function openQrBackupModal() {
    const modal = document.getElementById('qr-backup-modal');
    if (!modal) return;
    modal.style.display = 'flex';
    const msgEl = document.getElementById('qr-modal-msg');
    if (msgEl) msgEl.style.display = 'none';
    switchQrTab('export');
    renderQrQueueList();
  }

  function closeQrBackupModal() {
    stopQrScanner();
    const modal = document.getElementById('qr-backup-modal');
    if (modal) modal.style.display = 'none';
  }

  function switchQrTab(tab) {
    const expBtn = document.getElementById('qr-tab-export');
    const impBtn = document.getElementById('qr-tab-import');
    const expP = document.getElementById('qr-panel-export');
    const impP = document.getElementById('qr-panel-import');
    const isExp = tab === 'export';
    if (expP) expP.style.display = isExp ? '' : 'none';
    if (impP) impP.style.display = isExp ? 'none' : '';
    if (expBtn) expBtn.className = isExp ? 'btn btn-sm' : 'btn btn-secondary btn-sm';
    if (impBtn) impBtn.className = isExp ? 'btn btn-secondary btn-sm' : 'btn btn-sm';
    if (isExp) {
      stopQrScanner();
      renderQrQueueList();
    }
  }

  function renderQrQueueList() {
    const list = document.getElementById('qr-queue-list');
    const stage = document.getElementById('qr-code-stage');
    const svgBox = document.getElementById('qr-code-svg');
    const caption = document.getElementById('qr-code-caption');
    _activeQrPayloadStr = '';
    if (stage) stage.style.display = 'none';
    if (svgBox) svgBox.innerHTML = '';
    if (caption) caption.textContent = '';
    if (!list) return;
    const q = getOfflineQueue();
    if (!q.length) {
      list.innerHTML = '<p class="muted" style="font-size:0.85rem;">No queued offline submissions right now. When offline, saved entries appear here for QR relay.</p>';
      if (stage) stage.style.display = 'none';
      return;
    }
    list.innerHTML = q.map((item, idx) => {
      const kind = item.url === '/api/pit' ? 'Pit' : 'Match';
      const label = kind === 'Match'
        ? `${item.body?.match_num || '?'} · Team ${item.body?.team_num || '?'} (${item.body?.position || '?'})`
        : `Pit · Team ${item.body?.team_num || '?'}`;
      return `<div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; padding:0.45rem 0.6rem; border:1px solid var(--border); border-radius:8px; background:var(--surface-2);">
        <span style="font-size:0.85rem;">${escHtml(label)}</span>
        <button class="btn btn-secondary btn-sm" onclick="showQueueItemQr(${idx})">Show QR</button>
      </div>`;
    }).join('');
  }

  function showQueueItemQr(idx) {
    const q = getOfflineQueue();
    const item = q[idx];
    if (!item) return;
    const payloadStr = buildQrPayloadForItem(item);
    _activeQrPayloadStr = payloadStr;
    const stage = document.getElementById('qr-code-stage');
    const svgBox = document.getElementById('qr-code-svg');
    const caption = document.getElementById('qr-code-caption');
    if (!stage || !svgBox) return;
    stage.style.display = 'block';
    const byteLen = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(payloadStr).length : payloadStr.length;
    try {
      if (window.FRC806QR && typeof window.FRC806QR.encodeToSvg === 'function') {
        svgBox.innerHTML = window.FRC806QR.encodeToSvg(payloadStr, { pixelSize: 220, margin: 2 });
        if (caption) caption.textContent = `Ready to scan (${byteLen} bytes) · ID: ${item?.body?.submission_id || item.clientId}`;
      } else {
        svgBox.innerHTML = '<span class="muted">QR encoder unavailable — use Copy JSON Payload.</span>';
      }
    } catch (err) {
      svgBox.innerHTML = `<span style="color:var(--red); font-size:0.82rem;">${escHtml(err.message)}</span>`;
      if (caption) caption.textContent = `ID: ${item?.body?.submission_id || item.clientId}`;
    }
  }

  async function copyQrPayloadJson() {
    if (!_activeQrPayloadStr) return;
    try {
      await navigator.clipboard.writeText(_activeQrPayloadStr);
      showQrModalMsg('Copied QR JSON payload to clipboard.', false);
    } catch (_) {
      showQrModalMsg('Clipboard unavailable — select and copy manually.', true);
    }
  }

  function parseAndQueueQrPayload(rawText) {
    let obj;
    try {
      obj = JSON.parse(String(rawText || '').trim());
    } catch (_) {
      showQrModalMsg('Invalid JSON payload.', true);
      return false;
    }
    if (!obj || typeof obj !== 'object' || (obj.url !== '/api/scout' && obj.url !== '/api/pit') || !obj.body || typeof obj.body !== 'object') {
      showQrModalMsg('Unsupported QR payload structure.', true);
      return false;
    }
    if (!obj.checksum || typeof obj.checksum !== 'string') {
      showQrModalMsg('Missing checksum — QR payload may be corrupted.', true);
      return false;
    }
    const core = { v: obj.v, submission_id: obj.submission_id, url: obj.url, body: obj.body };
    if (fnv1aHex(JSON.stringify(core)) !== obj.checksum) {
      showQrModalMsg('Checksum mismatch — QR payload may be corrupted.', true);
      return false;
    }
    const body = { ...obj.body };
    if (body.data && typeof body.data === 'object' && !Array.isArray(body.data) && !body.data_json) {
      const d = { ...body.data };
      if (typeof d._p === 'string') {
        const expanded = expandAutoStrokesFromQr(d._p);
        if (expanded.length) d._autoStrokes = expanded;
        delete d._p;
      }
      body.data_json = JSON.stringify(d);
      delete body.data;
    }
    if (obj.submission_id && !body.submission_id) body.submission_id = String(obj.submission_id);
    const id = enqueueOfflineItem(obj.url, body);
    if (navigator.onLine && isLoggedIn && !simMode) {
      showQrModalMsg('QR scanned — syncing to D1...', false);
      syncOfflineQueue().then(res => {
        if (res && res.dropped > 0) {
          const reason = res.reasons && res.reasons.length ? ': ' + [...new Set(res.reasons)].slice(0, 3).join('; ') : '.';
          showQrModalMsg(`Server rejected submission${reason}`, true);
        } else if (res && res.synced > 0) {
          showQrModalMsg('✓ QR submission synced to D1!', false);
        } else {
          showQrModalMsg('Queued locally — will auto-sync shortly.', false);
        }
      }).catch(() => {});
    } else {
      const ev = (document.getElementById('eventChooser')?.value || '').trim();
      if (ev && String(body?.event_key || '').trim().toLowerCase() === ev.toLowerCase()) {
        if (typeof hydrateOfflineQueueIntoEntries === 'function') hydrateOfflineQueueIntoEntries(ev);
        if (typeof rebuildTeamAutoHistory === 'function') rebuildTeamAutoHistory();
        if (typeof refreshDependentViews === 'function') refreshDependentViews();
      }
      showQrModalMsg(`Queued submission (${id}). Will auto-sync when online.`, false);
    }
    return true;
  }

  function importQrPayloadFromText() {
    const el = document.getElementById('qr-import-text');
    if (!el) return;
    if (parseAndQueueQrPayload(el.value)) el.value = '';
  }

  function setQrScanProgress(label, pct, visible, color) {
    const wrap = document.getElementById('qr-scan-progress-wrap');
    const lbl = document.getElementById('qr-scan-progress-label');
    const bar = document.getElementById('qr-scan-progress-bar');
    if (wrap) wrap.style.display = visible ? 'block' : 'none';
    if (lbl && label !== undefined) lbl.textContent = label;
    if (bar && typeof pct === 'number') bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
    if (bar) bar.style.background = color || 'var(--accent)';
  }

  async function scanQrFromPhoto(inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    setQrScanProgress('Reading photo...', 35, true, 'var(--accent)');
    showQrModalMsg('Analyzing photo for QR code...', false);
    try {
      const img = await new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const im = new Image();
        im.onload = () => { URL.revokeObjectURL(url); resolve(im); };
        im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not load image.')); };
        im.src = url;
      });
      const maxSide = 1200;
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      if (typeof BarcodeDetector !== 'undefined') {
        try {
          const detector = new BarcodeDetector({ formats: ['qr_code'] });
          const codes = await detector.detect(canvas);
          if (codes && codes.length && codes[0].rawValue) {
            setQrScanProgress('QR code detected!', 100, true, 'var(--green)');
            parseAndQueueQrPayload(codes[0].rawValue);
            return;
          }
        } catch (_) {}
      }
      if (window.FRC806QRDecode && typeof window.FRC806QRDecode.decodeImageDataDetailed === 'function') {
        setQrScanProgress('Decoding QR code...', 75, true, 'var(--accent)');
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const detail = window.FRC806QRDecode.decodeImageDataDetailed(imgData);
        if (detail && detail.text) {
          setQrScanProgress('QR code detected!', 100, true, 'var(--green)');
          parseAndQueueQrPayload(detail.text);
          return;
        }
        setQrScanProgress('Could not decode QR from photo.', 25, true, 'var(--yellow, #f59e0b)');
        showQrModalMsg(
          detail && detail.finders >= 3
            ? 'QR corners found in photo, but code was too blurry or tilted to decode. Try a flatter, brighter photo.'
            : 'No QR code found in photo. Make sure all 3 corner squares are clearly visible.',
          true
        );
        return;
      }
      setQrScanProgress('', 0, false);
      showQrModalMsg('QR decoder unavailable. Paste the JSON payload below.', true);
    } catch (err) {
      setQrScanProgress('', 0, false);
      showQrModalMsg('Photo scan failed: ' + (err?.message || 'Error'), true);
    } finally {
      if (inputEl) inputEl.value = '';
    }
  }

  let _qrScanSessionId = 0;

  async function startQrScanner() {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      showQrModalMsg('Camera API unavailable in this browser. Try "Scan from Photo" or paste the JSON payload below.', true);
      return;
    }
    stopQrScanner();
    const sessionId = ++_qrScanSessionId;
    const video = document.getElementById('qr-scan-video');
    const startBtn = document.getElementById('qr-cam-start-btn');
    const stopBtn = document.getElementById('qr-cam-stop-btn');
    if (startBtn) startBtn.disabled = true;
    setQrScanProgress('Starting scan — requesting camera access...', 15, true);
    showQrModalMsg('Starting scan...', false);
    let localStream = null;
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      if (sessionId !== _qrScanSessionId) {
        try { localStream.getTracks().forEach(t => t.stop()); } catch (_) {}
        return;
      }
      _qrStream = localStream;
      setQrScanProgress('Starting camera preview...', 35, true);
      if (video) {
        video.srcObject = _qrStream;
        video.style.display = 'block';
        await video.play();
      }
      if (sessionId !== _qrScanSessionId) {
        try { localStream.getTracks().forEach(t => t.stop()); } catch (_) {}
        if (_qrStream === localStream) _qrStream = null;
        if (video && video.srcObject === localStream) { video.srcObject = null; video.style.display = 'none'; }
        return;
      }
      if (startBtn) { startBtn.style.display = 'none'; startBtn.disabled = false; }
      if (stopBtn) stopBtn.style.display = '';
      let searchPulse = false;
      let missedTicks = 0;
      let hadLock = false;
      const updateSearchProgress = (finderCount) => {
        if (sessionId !== _qrScanSessionId) return;
        if (finderCount >= 3) {
          hadLock = true;
          missedTicks = 0;
          setQrScanProgress('QR locked — decoding...', 85, true, 'var(--accent)');
        } else if (finderCount === 2) {
          missedTicks = 0;
          setQrScanProgress('Aligning QR code (2/3 corners)...', 65, true, 'var(--accent)');
        } else if (finderCount === 1) {
          missedTicks = 0;
          setQrScanProgress('Aligning QR code (1/3 corners)...', 45, true, 'var(--accent)');
        } else {
          missedTicks++;
          if (hadLock && missedTicks >= 3) {
            setQrScanProgress('Lost QR code — point camera at QR', 25, true, 'var(--yellow, #f59e0b)');
          } else {
            searchPulse = !searchPulse;
            setQrScanProgress('Searching for QR code...', searchPulse ? 30 : 20, true, 'var(--accent)');
          }
        }
      };
      const startBuiltInCanvasScanner = () => {
        if (sessionId !== _qrScanSessionId) return false;
        if (!(window.FRC806QRDecode && typeof window.FRC806QRDecode.decodeImageData === 'function')) return false;
        if (_qrScanTimer) { clearInterval(_qrScanTimer); _qrScanTimer = null; }
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        setQrScanProgress('Searching for QR code...', 25, true);
        showQrModalMsg('Scanning with built-in QR decoder (with error correction). Hold steady or use "Scan from Photo".', false);
        _qrScanTimer = setInterval(() => {
          if (sessionId !== _qrScanSessionId || !video || video.readyState < 2 || !ctx) return;
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          if (!vw || !vh) return;
          const maxSide = 960;
          const scale = Math.min(1, maxSide / Math.max(vw, vh));
          canvas.width = Math.round(vw * scale);
          canvas.height = Math.round(vh * scale);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          try {
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const detail = typeof window.FRC806QRDecode.decodeImageDataDetailed === 'function'
              ? window.FRC806QRDecode.decodeImageDataDetailed(imgData)
              : { text: window.FRC806QRDecode.decodeImageData(imgData), finders: 0 };
            if (detail && detail.text) {
              missedTicks = 0;
              setQrScanProgress('QR code detected!', 100, true, 'var(--green)');
              stopQrScanner(true);
              parseAndQueueQrPayload(detail.text);
              return;
            }
            updateSearchProgress(detail ? (detail.finders || 0) : 0);
          } catch (_) {
            updateSearchProgress(0);
          }
        }, 350);
        return true;
      };
      if (typeof BarcodeDetector !== 'undefined') {
        let detector = null;
        try {
          detector = new BarcodeDetector({ formats: ['qr_code'] });
        } catch (_) {
          detector = null;
        }
        if (detector) {
          let detectInFlight = false;
          setQrScanProgress('Searching for QR code...', 25, true);
          _qrScanTimer = setInterval(async () => {
            if (detectInFlight || sessionId !== _qrScanSessionId || !video || video.readyState < 2) return;
            detectInFlight = true;
            try {
              const codes = await detector.detect(video);
              if (sessionId !== _qrScanSessionId) return;
              if (codes && codes.length && codes[0].rawValue) {
                missedTicks = 0;
                setQrScanProgress('QR code detected!', 100, true, 'var(--green)');
                stopQrScanner(true);
                parseAndQueueQrPayload(codes[0].rawValue);
                return;
              }
              updateSearchProgress(0);
            } catch (_) {
              if (sessionId !== _qrScanSessionId) return;
              // If native BarcodeDetector fails at runtime, seamlessly fall back to built-in canvas decoder
              if (startBuiltInCanvasScanner()) return;
              updateSearchProgress(0);
            } finally {
              detectInFlight = false;
            }
          }, 350);
          return;
        }
      }
      if (startBuiltInCanvasScanner()) return;
      stopQrScanner();
      showQrModalMsg('Camera opened, but QR decoding is unavailable. Paste the JSON payload below.', true);
    } catch (err) {
      if (localStream) {
        try { localStream.getTracks().forEach(t => t.stop()); } catch (_) {}
      }
      if (_qrStream === localStream) _qrStream = null;
      if (video && video.srcObject === localStream) { video.srcObject = null; video.style.display = 'none'; }
      if (startBtn) { startBtn.style.display = ''; startBtn.disabled = false; }
      if (stopBtn) stopBtn.style.display = 'none';
      setQrScanProgress('', 0, false);
      showQrModalMsg('Camera access failed: ' + err.message, true);
    }
  }

  function stopQrScanner(keepProgress = false) {
    _qrScanSessionId++;
    if (_qrScanTimer) { clearInterval(_qrScanTimer); _qrScanTimer = null; }
    if (_qrStream) {
      try { _qrStream.getTracks().forEach(t => t.stop()); } catch (_) {}
      _qrStream = null;
    }
    const video = document.getElementById('qr-scan-video');
    const startBtn = document.getElementById('qr-cam-start-btn');
    const stopBtn = document.getElementById('qr-cam-stop-btn');
    if (video) { video.srcObject = null; video.style.display = 'none'; }
    if (startBtn) { startBtn.style.display = ''; startBtn.disabled = false; }
    if (stopBtn) stopBtn.style.display = 'none';
    if (!keepProgress) setQrScanProgress('', 0, false);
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
    let label;
    if (isOffline) {
      label = qLen > 0 ? `Offline (Queued: ${qLen})` : 'Offline';
    } else if (authSessionExpired) {
      label = qLen > 0 ? `Session expired · ${qLen} Queued — Reload to sync` : 'Session expired — Reload to sign in';
    } else {
      label = qLen > 0 ? (isSyncingOfflineQueue ? `Syncing ${qLen}...` : `${qLen} Queued (Auto-sync)`) : 'Online';
    }
    const isWarn = isOffline || authSessionExpired || qLen > 0;
    setQueueBadges(label, isWarn ? 'badge badge-warn' : 'badge badge-ok');
    const hdrBadge = document.getElementById('header-queue-badge');
    if (hdrBadge) {
      if (isWarn) {
        if (isOffline) {
          hdrBadge.textContent = qLen > 0 ? `Offline · ${qLen} Queued` : 'Offline';
        } else if (authSessionExpired) {
          hdrBadge.textContent = qLen > 0 ? `Session expired · ${qLen} Queued — Reload to sync` : 'Session expired — Reload to sign in';
        } else {
          hdrBadge.textContent = isSyncingOfflineQueue ? `Syncing ${qLen}...` : `${qLen} Queued (Auto-sync)`;
        }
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
    if (!isLoggedIn && lsGetJson('frc806_pending_cf_logout', false)) {
      lsRemove('frc806_pending_cf_logout');
      window.location.replace('/cdn-cgi/access/logout');
      return;
    }
    if (isLoggedIn && !authSessionExpired) syncOfflineQueue();
  });
  document.addEventListener('visibilitychange', () =>{
    if (!document.hidden && isLoggedIn && navigator.onLine && !simMode && !authSessionExpired) {
      if (getOfflineQueue().length > 0) syncOfflineQueue();
      pollD1ScoutingData();
    }
  });
  setInterval(() =>{
    if (!document.hidden && isLoggedIn && navigator.onLine && !simMode && !authSessionExpired && !isSyncingOfflineQueue && getOfflineQueue().length >0) {
      syncOfflineQueue();
    }
  }, 15000);
  setInterval(() =>{
    pollD1ScoutingData();
  }, 60000);
  document.addEventListener('DOMContentLoaded', async () => {
    await hydrateOfflineQueueFromIdb();
    updateNetworkStatus(!navigator.onLine);
    checkCloudflareAccess(false);
  });

// --- Register Service Worker for Offline App Shell ---
  let pendingSwWorker = null;
  let swUserRequestedReload = false;
  let swRefreshing = false;
  let loadedSwVersion = null;
  function getSwWorkerVersion(worker, timeoutMs = 400) {
    return new Promise(resolve => {
      if (!worker || typeof worker.postMessage !== 'function' || typeof MessageChannel === 'undefined') {
        resolve(null);
        return;
      }
      let settled = false;
      const done = val => {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      try {
        const ch = new MessageChannel();
        const timer = setTimeout(() => done(null), timeoutMs);
        ch.port1.onmessage = e => {
          clearTimeout(timer);
          done(e?.data && typeof e.data.version === 'string' ? e.data.version : null);
        };
        worker.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
      } catch (_) {
        done(null);
      }
    });
  }
  function showSwUpdateBanner(worker) {
    pendingSwWorker = worker || null;
    const swBanner = document.getElementById('sw-update-banner');
    if (swBanner) swBanner.style.display = 'block';
  }
  async function maybeShowSwUpdateBanner(candidateWorker) {
    const activeCtrl = navigator.serviceWorker?.controller || null;
    if (!activeCtrl) return;
    const baseVer = loadedSwVersion || await getSwWorkerVersion(activeCtrl);
    if (baseVer && !loadedSwVersion) loadedSwVersion = baseVer;
    if (!candidateWorker) {
      const nextVer = await getSwWorkerVersion(activeCtrl);
      if (baseVer && nextVer && baseVer === nextVer) return;
      showSwUpdateBanner(null);
      return;
    }
    const candVer = await getSwWorkerVersion(candidateWorker);
    if (baseVer && candVer && baseVer === candVer) return;
    showSwUpdateBanner(candidateWorker);
  }
  function applySwUpdate() {
    swUserRequestedReload = true;
    if (pendingSwWorker && typeof pendingSwWorker.postMessage === 'function') {
      pendingSwWorker.postMessage({ type: 'SKIP_WAITING' });
      // Fallback reload if controllerchange does not fire within 2s
      setTimeout(() => { if (!swRefreshing) window.location.reload(); }, 2000);
      return;
    }
    window.location.reload();
  }
  if ('serviceWorker' in navigator && navigator.serviceWorker) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    if (hadController) {
      getSwWorkerVersion(navigator.serviceWorker.controller).then(v => {
        if (v && !loadedSwVersion) loadedSwVersion = v;
      });
    }
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (swUserRequestedReload && !swRefreshing) {
        swRefreshing = true;
        window.location.reload();
      } else if (hadController && !swRefreshing) {
        maybeShowSwUpdateBanner(null);
      }
    });
    const watchWorker = nw => {
      if (!nw || typeof nw.addEventListener !== 'function') return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          maybeShowSwUpdateBanner(nw);
        }
      });
    };
    const watchReg = reg => {
      if (!reg) return;
      if (reg.waiting && navigator.serviceWorker.controller) {
        maybeShowSwUpdateBanner(reg.waiting);
      }
      if (reg.installing) {
        watchWorker(reg.installing);
      }
      if (typeof reg.addEventListener === 'function') {
        reg.addEventListener('updatefound', () => watchWorker(reg.installing));
      }
    };
    const registerSw = () => {
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
        watchReg(reg);
        if (reg && typeof reg.update === 'function' && navigator.onLine !== false) reg.update().catch(() => {});
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden && navigator.onLine !== false && reg && typeof reg.update === 'function') reg.update().catch(() => {});
        });
      }).catch(() => {});
    };
    registerSw();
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
    const keys = Array.from(new Set(normRows.flatMap(x => Object.keys(x.details).filter(k => k !== '_autoStrokes' && k !== '_autoStrokesByField'))));
    const headers = isPit ? ['Team', 'Scout', 'Time', ...keys] : ['Match', 'Team', 'Position', 'Scout', 'Time', ...keys];
    const csvRows = normRows.map(({ row: r, details }) => {
      const base = isPit ? [r.team, r.scout, r.time] : [r.match, r.team, r.pos, r.scout, r.time];
      const vals = keys.map(k => {
        const v = details[k] ?? '';
        return Array.isArray(v) ? v.join('; ') : v;
      });
      return [...base, ...vals];
    });
    downloadCsv(headers, csvRows, `frc806_${ev}_${isPit ? 'pit' : 'match'}.csv`);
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
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const qrModal = document.getElementById('qr-backup-modal');
      if (qrModal && qrModal.style.display !== 'none' && typeof closeQrBackupModal === 'function') {
        closeQrBackupModal();
        return;
      }
      const modal = document.getElementById('delete-all-modal');
      if (modal && modal.style.display && modal.style.display !== 'none') {
        modal.style.display = 'none';
        return;
      }
      closeAllNavGroups();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (!isLoggedIn) return;
      const qrModal = document.getElementById('qr-backup-modal');
      const delModal = document.getElementById('delete-all-modal');
      if ((qrModal && qrModal.style.display !== 'none') || (delModal && delModal.style.display && delModal.style.display !== 'none')) return;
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

