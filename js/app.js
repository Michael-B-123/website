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
    const pMatch = s.match(/^P(\d+)$/);
    if (pMatch) return 'SF' + pMatch[1] + '-1';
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
  const DEFAULT_SEASON_2026 = {
    label: '2026 REBUILT',
    scoringRules: [
      { id: 'auto_fuel', label: 'Auto Fuel', group: 'Fuel', phase: 'auto', field: 'Balls in auton', type: 'per_unit', weight: 1 },
      { id: 'tele_fuel', label: 'Teleop Fuel', group: 'Fuel', phase: 'teleop', field: 'Balls in teleop', type: 'per_unit', weight: 1 },
      { id: 'auto_climb', label: 'Auto Climb', group: 'Climb', phase: 'auto', field: 'Auto Climb', type: 'option_map', optionPoints: { 'Level 1': 15 } },
      { id: 'end_climb', label: 'Endgame Climb', group: 'Climb', phase: 'teleop', field: 'Endgame Climb', type: 'option_map', optionPoints: { 'Level 1': 10, 'Level 2': 20, 'Level 3': 30 } }
    ],
    bindings: {
      problemsField: 'Had problems?',
      problemsYesValue: 'Yes',
      mainRoleField: 'Main Role',
      offenseRoleValue: 'Shooting',
      defenseRoleValue: 'Defense/Ferry',
      autoPathField: 'Autonomous Path Drawing',
      hasAutoField: 'Has an auton?',
      speedField: 'Speed',
      driverSkillField: 'Driver effectiveness',
      drivetrainField: 'Drivetrain Type',
      mechanismField: 'Shooter type',
      mechanismNoneValue: 'No shooter',
      pitCanScoreField: 'Can Score?',
      pitCapsField: 'Scoring Capabilities',
      pitPrimaryCapValue: 'Shooting'
    },
    rankedTasks: [
      {
        id: 'climb',
        label: 'Climb',
        autoField: 'Auto Climb',
        endField: 'Endgame Climb',
        pitField: 'Max Climb Level',
        ranks: { 'None': 0, 'Level 1': 1, 'Level 2': 2, 'Level 3': 3 },
        simAutoChance: 0.25
      }
    ],
    tbaCoprKeys: {
      auto: ['Hub Auto Fuel Count', 'autoTowerPoints'],
      teleop: ['Hub Teleop Fuel Count', 'Hub Endgame Fuel Count', 'endgameTowerPoints'],
      totalTowerFallback: 'totalTowerPoints',
      autoTowerSubtract: 'autoTowerPoints'
    },
    picklistSeasonal: {
      defScoreCutoff: -5,
      trendDeltaThreshold: 2
    },
    sim: {
      autoPrimaryMin: 0,
      autoPrimaryMax: 30,
      telePrimaryMin: 0,
      telePrimaryMax: 120
    },
    hiddenLeaderboardCols: [],
    customLeaderboardCols: []
  };
  const DEFAULT_GLOBAL_TUNING = {
    oprBlendMaxWeight: 0.5,
    oprBlendRampMatches: 6,
    oprBlendSource: 'tba_or_sb',
    oprBlendCurve: 'linear',
    trendMinMatches: 3,
    trendWindow: 3,
    reliabilityRecentCount: 4,
    reliabilityRecentWeight: 2,
    dnpProblemThreshold: 2,
    dnpReliabilityThreshold: 65,
    top16Cutoff: 16,
    top32Cutoff: 32,
    reliabilityBonusMax: 20,
    defaultWeights: { opr: 1, auto: 0, rel: 0 }
  };

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }
  function normalizeRankedTask(t, idx) {
    if (!t || typeof t !== 'object') return null;
    const rawId = String(t.id || `task_${idx + 1}`).trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const id = rawId && /^[a-zA-Z0-9_-]{1,40}$/.test(rawId) ? rawId : `task_${idx + 1}`;
    const ranks = {};
    if (t.ranks && typeof t.ranks === 'object' && !Array.isArray(t.ranks)) {
      Object.entries(t.ranks).forEach(([k, v]) => {
        const cleanK = String(k || '').trim();
        const n = Number(v);
        if (cleanK && cleanK !== '__proto__' && cleanK !== 'constructor' && cleanK !== 'prototype' && Number.isFinite(n)) {
          ranks[cleanK] = n;
        }
      });
    }
    const rawChance = Number(t.simAutoChance);
    const simAutoChance = Number.isFinite(rawChance) ? Math.max(0, Math.min(1, rawChance)) : 0.25;
    return {
      id,
      label: String(t.label || id).trim() || id,
      autoField: String(t.autoField || '').trim(),
      endField: String(t.endField || '').trim(),
      pitField: String(t.pitField || '').trim(),
      ranks,
      simAutoChance
    };
  }
  function mergeSeasonConfig(raw) {
    const base = deepClone(DEFAULT_SEASON_2026);
    if (!raw || typeof raw !== 'object') return base;
    if (typeof raw.label === 'string' && raw.label.trim()) base.label = raw.label.trim();
    if (Array.isArray(raw.scoringRules)) {
      base.scoringRules = raw.scoringRules.map((r, i) => ({
        id: String(r?.id || `rule_${i + 1}`),
        label: String(r?.label || r?.field || `Rule ${i + 1}`),
        group: String(r?.group || 'General').trim() || 'General',
        phase: r?.phase === 'auto' ? 'auto' : 'teleop',
        field: String(r?.field || ''),
        type: r?.type === 'option_map' ? 'option_map' : 'per_unit',
        weight: Number.isFinite(Number(r?.weight)) ? Number(r.weight) : 1,
        optionPoints: (r?.optionPoints && typeof r.optionPoints === 'object' && !Array.isArray(r.optionPoints)) ? { ...r.optionPoints } : {}
      }));
    }
    if (raw.bindings && typeof raw.bindings === 'object') {
      base.bindings = { ...base.bindings, ...raw.bindings };
    }
    // Migrate legacy single climb/endgame bindings into rankedTasks[] when absent.
    const rawB = (raw.bindings && typeof raw.bindings === 'object') ? raw.bindings : null;
    if (Array.isArray(raw.rankedTasks)) {
      const seenIds = new Set();
      base.rankedTasks = [];
      raw.rankedTasks.forEach((t, i) => {
        const norm = normalizeRankedTask(t, i);
        if (!norm || seenIds.has(norm.id)) return;
        seenIds.add(norm.id);
        base.rankedTasks.push(norm);
      });
    } else if (rawB && ['endClimbField', 'autoClimbField', 'endgameLabel', 'climbRanks', 'pitMaxClimbField'].some(k => Object.hasOwn(rawB, k))) {
      const endF = String(rawB.endClimbField || '').trim();
      const autoF = String(rawB.autoClimbField || '').trim();
      if (endF || autoF) {
        const norm = normalizeRankedTask({
          id: 'climb',
          label: String(rawB.endgameLabel || '').trim() || 'Climb',
          autoField: autoF,
          endField: endF,
          pitField: String(rawB.pitMaxClimbField || '').trim(),
          ranks: (rawB.climbRanks && typeof rawB.climbRanks === 'object' && !Array.isArray(rawB.climbRanks)) ? rawB.climbRanks : {},
          simAutoChance: Number.isFinite(Number(raw.sim?.autoClimbChance)) ? Number(raw.sim.autoClimbChance) : 0.25
        }, 0);
        base.rankedTasks = norm ? [norm] : [];
      } else {
        base.rankedTasks = [];
      }
    }
    // Strip all orphaned legacy keys from bindings, sim, and picklistSeasonal.
    for (const oldKey of [
      'endgameLabel', 'endClimbField', 'autoClimbField', 'climbRanks', 'pitMaxClimbField',
      'pitThroughputField', 'pitBpsHighThreshold', 'pitBpsLowThreshold'
    ]) {
      delete base.bindings[oldKey];
    }
    if (raw.tbaCoprKeys && typeof raw.tbaCoprKeys === 'object') {
      base.tbaCoprKeys = { ...base.tbaCoprKeys, ...raw.tbaCoprKeys };
      if (Array.isArray(raw.tbaCoprKeys.auto)) base.tbaCoprKeys.auto = raw.tbaCoprKeys.auto.map(k => String(k || '').trim()).filter(Boolean);
      if (Array.isArray(raw.tbaCoprKeys.teleop)) base.tbaCoprKeys.teleop = raw.tbaCoprKeys.teleop.map(k => String(k || '').trim()).filter(Boolean);
    }
    if (raw.picklistSeasonal && typeof raw.picklistSeasonal === 'object') {
      base.picklistSeasonal = { ...base.picklistSeasonal, ...raw.picklistSeasonal };
    }
    delete base.picklistSeasonal.climbBonusPerRank;
    if (raw.sim && typeof raw.sim === 'object') {
      base.sim = { ...base.sim, ...raw.sim };
    }
    delete base.sim.autoClimbChance;
    delete base.sim.pitThroughputDivisor;
    if (Array.isArray(raw.hiddenLeaderboardCols)) {
      const hasClimbTask = base.rankedTasks.some(t => t && t.id === 'climb');
      const mapped = raw.hiddenLeaderboardCols
        .map(k => String(k || '').trim())
        .map(k => (k === 'maxClimb' ? (hasClimbTask ? 'task_climb' : '') : k))
        .filter(Boolean);
      base.hiddenLeaderboardCols = [...new Set(mapped)];
    }
    if (Array.isArray(raw.customLeaderboardCols)) {
      base.customLeaderboardCols = raw.customLeaderboardCols
        .filter(c => c && typeof c === 'object' && typeof c.key === 'string' && c.key.trim())
        .map(c => ({
          key: c.key.trim(),
          label: String(c.label || c.field || 'Custom').trim(),
          field: String(c.field || '').trim(),
          agg: ['avg', 'max', 'sum', 'pct'].includes(c.agg) ? c.agg : 'avg',
          matchValue: String(c.matchValue || '').trim()
        }));
    }
    return base;
  }
  function mergeGlobalTuning(raw) {
    const base = deepClone(DEFAULT_GLOBAL_TUNING);
    if (!raw || typeof raw !== 'object') return base;
    Object.keys(base).forEach(k => {
      if (k === 'defaultWeights') return;
      if (raw[k] !== undefined && raw[k] !== null && raw[k] !== '') {
        if (typeof base[k] === 'number') {
          const n = Number(raw[k]);
          if (Number.isFinite(n)) base[k] = n;
        } else {
          base[k] = String(raw[k]);
        }
      }
    });
    if (raw.defaultWeights && typeof raw.defaultWeights === 'object') {
      ['opr', 'auto', 'rel'].forEach(wk => {
        const n = Number(raw.defaultWeights[wk]);
        if (Number.isFinite(n)) base.defaultWeights[wk] = n;
      });
    }
    return base;
  }

  let activeSeasonKey = '2026';
  let seasonConfigs = { '2026': deepClone(DEFAULT_SEASON_2026) };
  let globalTuning = deepClone(DEFAULT_GLOBAL_TUNING);
  try {
    const cachedKey = localStorage.getItem('frc806_active_season');
    const cachedCfg = lsGetJson('frc806_season_configs', null);
    const cachedGt = lsGetJson('frc806_global_tuning', null);
    if (cachedCfg && typeof cachedCfg === 'object' && Object.keys(cachedCfg).length) {
      seasonConfigs = {};
      Object.entries(cachedCfg).forEach(([k, v]) => { seasonConfigs[k] = mergeSeasonConfig(v); });
    }
    if (cachedKey && seasonConfigs[cachedKey]) activeSeasonKey = cachedKey;
    else if (!seasonConfigs[activeSeasonKey]) activeSeasonKey = Object.keys(seasonConfigs)[0] || '2026';
    if (cachedGt && typeof cachedGt === 'object') globalTuning = mergeGlobalTuning(cachedGt);
  } catch (_) {}

  function persistSeasonCache() {
    try {
      localStorage.setItem('frc806_active_season', activeSeasonKey);
      lsSetJson('frc806_season_configs', seasonConfigs);
      lsSetJson('frc806_global_tuning', globalTuning);
    } catch (_) {}
  }
  function getActiveSeasonConfig() {
    if (!seasonConfigs || typeof seasonConfigs !== 'object') seasonConfigs = { '2026': deepClone(DEFAULT_SEASON_2026) };
    if (!seasonConfigs[activeSeasonKey]) {
      const firstKey = Object.keys(seasonConfigs)[0];
      if (firstKey) activeSeasonKey = firstKey;
      else seasonConfigs['2026'] = deepClone(DEFAULT_SEASON_2026);
    }
    return seasonConfigs[activeSeasonKey] || DEFAULT_SEASON_2026;
  }
  function getGlobalTuning() {
    return globalTuning || DEFAULT_GLOBAL_TUNING;
  }
  function readFieldVal(details, fieldName) {
    if (!fieldName) return undefined;
    return details && typeof details === 'object' ? details[fieldName] : undefined;
  }
  function getRankedTasks(cfg) {
    const sc = cfg || getActiveSeasonConfig();
    return Array.isArray(sc.rankedTasks) ? sc.rankedTasks : [];
  }
  function getActiveRankedTasks(cfg) {
    return getRankedTasks(cfg).filter(t => t && (String(t.endField || '').trim() || String(t.autoField || '').trim()));
  }
  function isEndgameBound(cfg) {
    return getActiveRankedTasks(cfg).length > 0;
  }
  function getEndgameLabel(cfg) {
    return getActiveRankedTasks(cfg)[0]?.label || getRankedTasks(cfg)[0]?.label || '';
  }
  function matchesRoleList(val, listStr) {
    const v = String(val || '').trim();
    if (!v || !listStr) return false;
    return String(listStr).split(',').map(s => s.trim()).filter(Boolean).includes(v);
  }
  function evaluateMatchScore(details, cfg) {
    const sc = cfg || getActiveSeasonConfig();
    const rules = Array.isArray(sc.scoringRules) ? sc.scoringRules : [];
    const d = normalizeDetails(details);
    let auto = 0;
    let tele = 0;
    const breakdown = [];
    for (const rule of rules) {
      if (!rule || !rule.field) continue;
      const raw = readFieldVal(d, rule.field);
      let pts = 0;
      if (rule.type === 'option_map') {
        const optMap = rule.optionPoints && typeof rule.optionPoints === 'object' ? rule.optionPoints : {};
        if (Array.isArray(raw)) {
          raw.forEach(item => {
            const k = item === undefined || item === null ? '' : String(item).trim();
            if (k && Object.hasOwn(optMap, k)) {
              const p = Number(optMap[k]);
              if (Number.isFinite(p)) pts += p;
            }
          });
        } else {
          const key = raw === undefined || raw === null ? '' : String(raw).trim();
          if (key && Object.hasOwn(optMap, key)) {
            const p = Number(optMap[key]);
            pts = Number.isFinite(p) ? p : 0;
          } else if (key && /[;,]/.test(key)) {
            key.split(/\s*[;,]\s*/).map(s => s.trim()).filter(Boolean).forEach(k => {
              if (Object.hasOwn(optMap, k)) {
                const p = Number(optMap[k]);
                if (Number.isFinite(p)) pts += p;
              }
            });
          }
        }
      } else {
        const w = Number.isFinite(Number(rule.weight)) ? Number(rule.weight) : 1;
        pts = toFiniteNonNeg(raw) * w;
      }
      if (rule.phase === 'auto') auto += pts;
      else tele += pts;
      breakdown.push({ label: rule.label || rule.field, group: rule.group || 'General', phase: rule.phase || 'teleop', points: pts });
    }
    return { auto, tele, total: auto + tele, breakdown };
  }
  function computeBlendWeight(officialMatches, tuning) {
    const gt = tuning || getGlobalTuning();
    const maxW = Math.max(0, Math.min(1, Number.isFinite(Number(gt.oprBlendMaxWeight)) ? Number(gt.oprBlendMaxWeight) : 0.5));
    const ramp = Math.max(1, Number.isFinite(Number(gt.oprBlendRampMatches)) ? Number(gt.oprBlendRampMatches) : 6);
    const ratio = Math.min(1, Math.max(0, officialMatches / ramp));
    const curved = gt.oprBlendCurve === 'sqrt' ? Math.sqrt(ratio) : ratio;
    return maxW * curved;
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
    const cfg = getActiveSeasonConfig();
    const gt = getGlobalTuning();
    const b = cfg.bindings || {};
    const probField = b.problemsField;
    const probYes = b.problemsYesValue || 'Yes';
    const sorted = [...rows].sort((a, bRow) => matchSortKey(a.match) - matchSortKey(bRow.match));
    const scores = [], autos = [], teles = [], series = [];
    sorted.forEach((m, idx) =>{
      const d = normalizeDetails(m.details);
      const evScore = evaluateMatchScore(d, cfg);
      const a = evScore.auto;
      const t = evScore.tele;
      const tot = evScore.total;
      autos.push(a);
      teles.push(t);
      scores.push(tot);
      const hadProblem = probField ? String(readFieldVal(d, probField) || '') === probYes : false;
      series.push({ match: String(m.match || `#${idx + 1}`), auto: a, tele: t, total: tot, hadProblem });
    });
    const avg = scores.reduce((s, v) =>s + v, 0) / scores.length;
    const autoAvg = autos.reduce((s, v) =>s + v, 0) / autos.length;
    const teleAvg = teles.reduce((s, v) =>s + v, 0) / teles.length;
    const variance = scores.reduce((s, v) =>s + (v - avg) ** 2, 0) / scores.length;
    const stdDev = Math.sqrt(variance);
    let trend = null, trendDelta = 0;
    const trendMin = Math.max(2, Number(gt.trendMinMatches) || 3);
    const trendWin = Math.max(1, Number(gt.trendWindow) || 3);
    const trendCut = Math.max(0, Number(cfg.picklistSeasonal?.trendDeltaThreshold ?? 2));
    if (scores.length >= trendMin) {
      const recent = scores.slice(-trendWin);
      const recentAvg = recent.reduce((s, v) => s + v, 0) / recent.length;
      trendDelta = recentAvg - avg;
      trend = trendDelta > trendCut ? 'up' : (trendDelta < -trendCut ? 'down' : 'flat');
    }
    return { count: sorted.length, avg, stdDev, autoAvg, teleAvg, trend, trendDelta, series };
  }
  function getTeamScoutAvg(teamNum) {
    const st = getTeamScoutStats(teamNum);
    return { count: st.count, avg: st.avg };
  }
  function getTeamTaskMax(teamNum, task) {
    if (!task || typeof task !== 'object') return { rank: -1, label: '—' };
    const endField = String(task.endField || '').trim();
    const autoField = String(task.autoField || '').trim();
    if (!endField && !autoField) return { rank: -1, label: '—' };
    const ranks = (task.ranks && typeof task.ranks === 'object') ? task.ranks : {};
    const rankToLabel = {};
    Object.entries(ranks).forEach(([lbl, rnk]) => {
      const n = Number(rnk);
      if (Number.isFinite(n)) rankToLabel[n] = lbl;
    });
    const rows = getTeamOfficialMatches(teamNum);
    let best = -1;
    let bestLabel = '—';
    rows.forEach(m =>{
      const d = normalizeDetails(m.details);
      [endField, autoField].forEach(fn => {
        if (!fn) return;
        const val = readFieldVal(d, fn);
        if (typeof val === 'string' && Object.hasOwn(ranks, val)) {
          const r = Number(ranks[val]);
          if (Number.isFinite(r) && r > best) { best = r; bestLabel = rankToLabel[r] || val; }
        }
      });
    });
    return best >= 0 ? { rank: best, label: bestLabel } : { rank: -1, label: '—' };
  }
  function getTeamMaxClimb(teamNum) {
    const first = getActiveRankedTasks()[0];
    return first ? getTeamTaskMax(teamNum, first) : { rank: -1, label: '—' };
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
    const b = getActiveSeasonConfig().bindings || {};
    const probField = b.problemsField;
    if (!probField) return null;
    const probYes = b.problemsYesValue || 'Yes';
    const gt = getGlobalTuning();
    const recentCount = Math.max(0, Number(gt.reliabilityRecentCount) || 4);
    const recentW = Math.max(1, Number(gt.reliabilityRecentWeight) || 2);
    const rows = getTeamOfficialMatches(teamNum);
    if (!rows.length) return null;
    const sorted = [...rows].sort((a, bRow) => matchSortKey(a.match) - matchSortKey(bRow.match));
    let okW = 0, totW = 0;
    sorted.forEach((m, idx) =>{
      const w = idx >= sorted.length - recentCount ? recentW : 1;
      totW += w;
      if (String(readFieldVal(normalizeDetails(m.details), probField) || '') !== probYes) okW += w;
    });
    return totW ? (okW / totW) * 100 : null;
  }
  function getTeamDriverSkill(teamNum) {
    const field = (getActiveSeasonConfig().bindings || {}).driverSkillField;
    if (!field) return null;
    const vals = getTeamOfficialMatches(teamNum)
      .map(m => toFiniteNonNeg(readFieldVal(normalizeDetails(m.details), field)))
      .filter(v => Number.isFinite(v) && v > 0);
    if (!vals.length) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }
  function getTeamSpeedAvg(teamNum) {
    const field = (getActiveSeasonConfig().bindings || {}).speedField;
    if (!field) return null;
    const legacy = { 'Very fast': 5, 'Fast': 4, 'Average': 3, 'Slow': 2, 'Very Slow': 1 };
    const vals = getTeamOfficialMatches(teamNum)
      .map(m =>{
        const raw = readFieldVal(normalizeDetails(m.details), field);
        if (typeof raw === 'string' && Object.hasOwn(legacy, raw)) return legacy[raw];
        return toFiniteNonNeg(raw);
      })
      .filter(v => Number.isFinite(v) && v > 0);
    if (!vals.length) return null;
    return vals.reduce((a, b) =>a + b, 0) / vals.length;
  }
  function getTeamDerivedOpr(teamNum, oprVal, ev) {
    const sc = getTeamScoutAvg(teamNum);
    const gt = getGlobalTuning();
    const src = gt.oprBlendSource || 'tba_or_sb';
    if (src === 'scouting_only') return sc.avg;
    const activeEv = ev || (document.getElementById('eventChooser')?.value || '').trim();
    const sbEpa = tbaStatsCache[activeEv]?.statbotics?.[String(teamNum)]?.total;
    let extVal = null;
    if (src === 'tba_only') {
      extVal = (oprVal !== null && Number.isFinite(oprVal)) ? oprVal : null;
    } else if (src === 'sb_only') {
      extVal = Number.isFinite(sbEpa) ? sbEpa : null;
    } else {
      extVal = (oprVal !== null && Number.isFinite(oprVal)) ? oprVal : (Number.isFinite(sbEpa) ? sbEpa : null);
    }
    if (extVal === null) return sc.avg;
    if (sc.avg === null) return extVal;
    const officialMatches = getTeamOfficialMatches(teamNum).length;
    const w = computeBlendWeight(officialMatches, gt);
    return (1 - w) * sc.avg + w * extVal;
  }
  function getTeamDerivedSplit(teamNum, ev) {
    const st = getTeamScoutStats(teamNum);
    const gt = getGlobalTuning();
    const src = gt.oprBlendSource || 'tba_or_sb';
    if (src === 'scouting_only') return { auto: st.autoAvg, tele: st.teleAvg };
    const cfg = getActiveSeasonConfig();
    const coprCfg = cfg.tbaCoprKeys || {};
    const autoKeys = Array.isArray(coprCfg.auto) ? coprCfg.auto : [];
    const teleKeys = Array.isArray(coprCfg.teleop) ? coprCfg.teleop : [];
    const totTowerKey = coprCfg.totalTowerFallback || '';
    const autoTowerSubKey = coprCfg.autoTowerSubtract || '';
    const activeEv = ev || (document.getElementById('eventChooser')?.value || '').trim();
    const coprs = tbaStatsCache[activeEv]?.coprs || {};
    const sb = tbaStatsCache[activeEv]?.statbotics?.[String(teamNum)] || null;
    const tk = 'frc' + teamNum;
    let coprAuto = null;
    if (src !== 'sb_only' && autoKeys.length) {
      let hasAny = false, sum = 0;
      autoKeys.forEach(k => {
        const v = coprs[k]?.[tk];
        if (Number.isFinite(v)) { sum += v; hasAny = true; }
      });
      if (hasAny) coprAuto = sum;
    }
    let coprTele = null;
    if (src !== 'sb_only' && teleKeys.length) {
      let hasAny = false, sum = 0;
      teleKeys.forEach(k => {
        const v = coprs[k]?.[tk];
        if (Number.isFinite(v)) { sum += v; hasAny = true; }
      });
      const endTowerMissing = teleKeys.some(k => /endgame.*tower/i.test(k)) && teleKeys.every(k => !/endgame.*tower/i.test(k) || !Number.isFinite(coprs[k]?.[tk]));
      if (hasAny) {
        if (endTowerMissing && totTowerKey && Number.isFinite(coprs[totTowerKey]?.[tk])) {
          const autoSub = (autoTowerSubKey && Number.isFinite(coprs[autoTowerSubKey]?.[tk])) ? coprs[autoTowerSubKey][tk] : 0;
          sum += Math.max(0, coprs[totTowerKey][tk] - autoSub);
        }
        coprTele = sum;
      }
    }
    const sbAuto = src !== 'tba_only' && Number.isFinite(sb?.auto) ? sb.auto : null;
    const sbTele = src !== 'tba_only' && Number.isFinite(sb?.teleop) ? sb.teleop + (Number.isFinite(sb?.endgame) ? sb.endgame : 0) : null;
    const extAuto = coprAuto !== null ? coprAuto : sbAuto;
    const extTele = coprTele !== null ? coprTele : sbTele;
    const officialMatches = getTeamOfficialMatches(teamNum).length;
    const w = computeBlendWeight(officialMatches, gt);
    const fuse = (scVal, extVal) =>{
      if (extVal === null || !Number.isFinite(extVal)) return scVal;
      if (scVal === null) return extVal;
      return (1 - w) * scVal + w * extVal;
    };
    return { auto: fuse(st.autoAvg, extAuto), tele: fuse(st.teleAvg, extTele) };
  }
  const OVERLAY_PALETTE = ['#f97316', '#22c55e', '#e879f9'];
  function getTeamTbaOpr(ev, teamNum) {
    const v = tbaStatsCache[ev]?.oprs?.oprs?.['frc' + teamNum];
    return (typeof v === 'number' && Number.isFinite(v)) ? v : null;
  }
  function formatTrendBadge(trend, delta, asBadge = false) {
    const d = Number.isFinite(delta) ? delta : 0;
    const win = Math.max(1, Number((typeof getGlobalTuning === 'function' ? getGlobalTuning().trendWindow : 3)) || 3);
    const titleTxt = `Last ${win} match${win === 1 ? '' : 'es'} vs overall`;
    if (trend === 'up') {
      return asBadge
        ? `<span class="badge badge-ok" title="${titleTxt}">↑ +${d.toFixed(1)}</span>`
        : `<span style="color:var(--green);">↑ +${d.toFixed(1)}</span>`;
    }
    if (trend === 'down') {
      return asBadge
        ? `<span class="badge" style="background:rgba(239,68,68,0.15); color:var(--red); border:1px solid rgba(239,68,68,0.3);" title="${titleTxt}">↓ ${d.toFixed(1)}</span>`
        : `<span style="color:var(--red);">↓ ${d.toFixed(1)}</span>`;
    }
    if (trend === 'flat') {
      return asBadge ? '<span class="badge">→ Steady</span>' : '<span class="muted">→ 0.0</span>';
    }
    return asBadge ? '' : '<span class="muted">—</span>';
  }
  const _tbaStatsFetchState = {};
  function ensureTbaStats(ev, key, onDone) {
    if (!ev || typeof loadTBAInsightsForTeam !== 'function') return;
    if (!_tbaStatsFetchState[key]) _tbaStatsFetchState[key] = { fetching: false, attemptedEv: {} };
    const st = _tbaStatsFetchState[key];
    const canTry = !st.attemptedEv[ev] || (Date.now() - st.attemptedEv[ev]) > 30000;
    if (!isStatsCacheFresh(tbaStatsCache[ev]) && !st.fetching && canTry) {
      st.fetching = true;
      st.attemptedEv[ev] = Date.now();
      loadTBAInsightsForTeam(false).finally(() => {
        st.fetching = false;
        if (typeof onDone === 'function') onDone();
      });
    }
  }
  function resetTbaStatsAttempt(ev) {
    Object.values(_tbaStatsFetchState).forEach(st => { if (st?.attemptedEv && ev) delete st.attemptedEv[ev]; });
  }
  function parseTimeToMins(str) {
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
  }
  function getMedianEventDpr(ev) {
    const activeEv = ev || (document.getElementById('eventChooser')?.value || '').trim();
    const dprs = Object.values(tbaStatsCache[activeEv]?.oprs?.dprs || {}).filter(v => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
    if (!dprs.length) return null;
    const mid = Math.floor(dprs.length / 2);
    return dprs.length % 2 !== 0 ? dprs[mid] : (dprs[mid - 1] + dprs[mid]) / 2;
  }
  function getTeamDefenseScore(teamNum, ev, precomputedMedDpr) {
    const activeEv = ev || (document.getElementById('eventChooser')?.value || '').trim();
    const dpr = tbaStatsCache[activeEv]?.oprs?.dprs?.['frc' + teamNum];
    if (typeof dpr !== 'number' || !Number.isFinite(dpr)) return null;
    const med = precomputedMedDpr !== undefined ? precomputedMedDpr : getMedianEventDpr(activeEv);
    return med !== null ? (dpr - med) : null;
  }
  function getPitMatchMismatches(teamNum) {
    const pits = pitEntries.filter(e =>String(e.team) === String(teamNum));
    const matches = getTeamOfficialMatches(teamNum);
    if (!matches.length) return [];
    const cfg = getActiveSeasonConfig();
    const b = cfg.bindings || {};
    const mechField = b.mechanismField || '';
    const mechNone = b.mechanismNoneValue || 'No shooter';
    const dtField = b.drivetrainField || '';
    const canScoreKey = b.pitCanScoreField || '';
    const capsKey = b.pitCapsField || '';
    const primaryCapVal = b.pitPrimaryCapValue || '';
    const unitRules = (Array.isArray(cfg.scoringRules) ? cfg.scoringRules : []).filter(r => r && r.type === 'per_unit' && r.field);
    const flags = [];

    const shooterTypes = new Set();
    const drivetrainTypes = new Set();
    matches.forEach(m =>{
      const d = normalizeDetails(m.details);
      if (mechField && readFieldVal(d, mechField)) shooterTypes.add(String(readFieldVal(d, mechField)));
      if (dtField && readFieldVal(d, dtField)) drivetrainTypes.add(String(readFieldVal(d, dtField)));
    });
    if (mechField && shooterTypes.size >1) {
      flags.push(`${mechField} differs across matches: ${[...shooterTypes].join(', ')}`);
    }
    if (dtField && drivetrainTypes.size >1) {
      flags.push(`${dtField} differs across matches: ${[...drivetrainTypes].join(', ')}`);
    }

    if (pits.length) {
      const pitD = normalizeDetails(pits[0].details);
      if (mechField && readFieldVal(pitD, mechField) && shooterTypes.size && [...shooterTypes].some(s =>s !== String(readFieldVal(pitD, mechField)))) {
        flags.push(`Pit lists ${mechField} "${readFieldVal(pitD, mechField)}", but matches have ${[...shooterTypes].join(', ')}`);
      }
      if (dtField && readFieldVal(pitD, dtField) && drivetrainTypes.size && [...drivetrainTypes].some(dt =>dt !== String(readFieldVal(pitD, dtField)))) {
        flags.push(`Pit lists ${dtField} "${readFieldVal(pitD, dtField)}", but matches have ${[...drivetrainTypes].join(', ')}`);
      }
      if (matches.length >= 2) {
        if (canScoreKey || capsKey) {
          const capRaw = capsKey ? readFieldVal(pitD, capsKey) : '';
          const capList = Array.isArray(capRaw)
            ? capRaw.map(c => String(c ?? '').trim()).filter(Boolean)
            : String(capRaw ?? '').split(/\s*[;,]\s*/).map(c => c.trim()).filter(Boolean);
          const canScoreField = canScoreKey ? String(readFieldVal(pitD, canScoreKey) || '').trim().toLowerCase() : '';
          const hasCaps = capList.length > 0;
          const capMatchesPrimary = Boolean(capsKey && primaryCapVal && capList.includes(primaryCapVal));
          const canShoot = canScoreField === 'yes' || (canScoreField !== 'no' && capMatchesPrimary);
          const cantShoot = canScoreField === 'no' || (capsKey && primaryCapVal && hasCaps && !capMatchesPrimary) || (capList.includes('None') && !canShoot);
          if (unitRules.length) {
            const totalUnits = matches.reduce((s, m) =>{
              const d = normalizeDetails(m.details);
              return s + unitRules.reduce((rs, r) => rs + toFiniteNonNeg(readFieldVal(d, r.field)), 0);
            }, 0);
            if (canShoot && totalUnits === 0 && (capMatchesPrimary || canScoreField === 'yes')) {
              flags.push(`Pit lists ${primaryCapVal || 'scoring'} capability, but 0 game pieces scored across ${matches.length} matches`);
            }
            if (cantShoot && totalUnits > 0) {
              const reason = canScoreField === 'no' ? `${canScoreKey} = No` : `no ${primaryCapVal || 'scoring'} capability listed`;
              flags.push(`Pit lists ${reason}, but ${totalUnits} game pieces scored across ${matches.length} matches`);
            }
            if (canShoot && mechField && mechNone && shooterTypes.size === 1 && shooterTypes.has(mechNone)) {
              flags.push(`Pit lists ${primaryCapVal || 'scoring'} capability, but match scouting lists "${mechNone}"`);
            }
          }
        }
      }
    }
    return flags;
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
  function clearAllScoutingEventCaches() {
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('frc806_cache_scout_') || k.startsWith('frc806_cache_pit_') || k.startsWith('frc806_cache_picklist_') || k.startsWith('frc806_cache_teams_') || k === 'frc806_cache_schedule')) {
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
      if (!silent) showGlobalError(msg);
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
  function toggleNavGroup(btn, e) {
    if (e) e.stopPropagation();
    const grp = btn?.closest('.nav-group');
    if (!grp) return;
    const wasOpen = grp.classList.contains('open');
    document.querySelectorAll('.nav-group.open').forEach(g => g.classList.remove('open'));
    if (!wasOpen) {
      grp.classList.add('open');
      clampNavMenuToViewport(grp);
    }
  }
  window.addEventListener('resize', () => {
    document.querySelectorAll('.nav-group.open').forEach(clampNavMenuToViewport);
  });
  document.addEventListener('click', e => {
    if (!e.target?.closest?.('.nav-group')) {
      document.querySelectorAll('.nav-group.open').forEach(g => g.classList.remove('open'));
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
    if (badge) badge.style.display = '';
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.style.display = '';

    const hashView = (location.hash || '').replace(/^#/, '');
    const role = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
    const initialView = (hashView && document.getElementById('view-' + hashView) && isViewAllowedForRole(hashView, role)) ? hashView : 'match';
    const isOfflineOrCached = Boolean(user._fromCache) || (typeof isOffline !== 'undefined' && isOffline) || (typeof navigator !== 'undefined' && navigator.onLine === false);

    if (typeof renderAdmin === 'function') renderAdmin();
    if (typeof updateScoutAssignment === 'function') updateScoutAssignment();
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
      }
      switchView(initialView);
      if (typeof restoreActiveEvent === 'function') restoreActiveEvent().catch(() => {});
      if (typeof loadPublishedSchedule === 'function') loadPublishedSchedule();
    } else {
      if (typeof restoreActiveEvent === 'function') await restoreActiveEvent();
      if (typeof loadPublishedSchedule === 'function') loadPublishedSchedule();
      if (!isOffline && !user._fromCache && typeof getOfflineQueue === 'function' && getOfflineQueue().length > 0 && typeof syncOfflineQueue === 'function') {
        syncOfflineQueue();
      }
      switchView(initialView);
    }
  }

  function continueOfflineWithCachedUser() {
    const cachedUser = lsGetJson('frc806_cached_user', null);
    if (cachedUser && cachedUser.email) {
      applyAuthenticatedSession({ ...cachedUser, _fromCache: true });
    }
  }

  async function checkCloudflareAccess(isManualRetry) {
    const statusEl = document.getElementById('auth-status-msg');
    const errEl = document.getElementById('auth-error-msg');
    if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
    if (statusEl) statusEl.textContent = 'Checking Cloudflare Access session...';

    const cachedUser = lsGetJson('frc806_cached_user', null);
    if (typeof navigator !== 'undefined' && navigator.onLine === false && cachedUser && cachedUser.email && !isManualRetry) {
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
        statusEl.textContent = 'Sign in with your team email through Cloudflare Access to open the scouting platform.';
      }
      if (isManualRetry && errEl) {
        errEl.textContent = 'No active Cloudflare Access session detected. Refresh the page to sign in through Cloudflare Access, or click "Retry Session Check".';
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
            ? ' <button type="button" class="btn btn-secondary btn-sm" style="margin-top:0.5rem;" onclick="continueOfflineWithCachedUser()">Continue Offline (Cached)</button>'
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
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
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
    isLoggedIn = false;
    lsRemove('frc806_cached_user');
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
      const queueId = enqueueOfflineItem(url, payload);
      const reasonNote = err?.isAuthExpired ? 'Session expired' : 'Network unavailable';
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
      const matchVal = /^\d+$/.test(rawMatchVal) ? ('Q' + rawMatchVal) : rawMatchVal;
      const posVal = document.getElementById('matchPosSelect').value;
      const teamSel = document.getElementById('matchTeamSelect');
      let team = teamSel.value;
      if (!matchVal || !posVal) { showFormMsg('match-msg', 'Please fill out Match Number, Position, and Team before submitting.', true); return; }
      if (!matchVal.startsWith('PR') && !isOffline) {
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
      if (!simMode && (document.getElementById('eventChooser')?.value || '').trim() === activeEvent) {
        matchEntries.unshift({ id: sub.savedId, submissionId, queueId: sub.queueId, eventKey: activeEvent, match: matchVal, team, pos: posVal, scout: currentUserName || 'Scout', scoutEmail: currentUserEmail || '', time: new Date(nowMs).toLocaleTimeString(), createdAtMs: nowMs, details });
        saveScoutingEventCache(activeEvent);
        rebuildTeamAutoHistory();
        refreshDependentViews();
      }
      resetFormFields('custom-scouting-metrics');
      const mMatch = matchVal.match(/^([A-Z]+)(\d+)$/);
      if (mMatch) {
        const nextMatch = mMatch[1] + (parseInt(mMatch[2], 10) + 1);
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
  const curIdx = matchEntries.indexOf(entry);
  if (curIdx !== -1) matchEntries.splice(curIdx, 1);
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
  const curIdx = pitEntries.indexOf(entry);
  if (curIdx !== -1) pitEntries.splice(curIdx, 1);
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
  const colSpan = rowId.startsWith('ins-') ? 9 : (kind === 'pit' ? 4 : 6);
  const scopeKey = rowId.startsWith('ins-') ? `ins-${kind}-${idx}` : `${kind}-${idx}`;
  const containerId = `edit-form-${scopeKey}`;
  const targetMetrics = scoutingMetrics.map((m, i) =>({ m, i })).filter(x =>x.m.target === kind);
  const metricNames = new Set(targetMetrics.map(x =>x.m.name));
  const extraFields = Object.entries(d).filter(([k]) => !k.startsWith('_') && !metricNames.has(k));

  const errId = `edit-err-${scopeKey}`;
  const innerHtml = `
    <div id="${errId}" style="display:none; padding:0.55rem 0.75rem; border-radius:6px; margin-bottom:0.5rem; font-size:0.84rem;"></div>
    <div id="${containerId}" data-entry-id="${escHtml(entry.id ?? '')}" data-queue-id="${escHtml(entry.queueId ?? '')}" style="background:var(--surface); border:1px solid var(--border); border-radius:8px; padding:0.85rem; margin-bottom:0.65rem;">
      ${targetMetrics.map(({ m, i }) => renderFieldHTML({ ...m, target: kind }, `edit-${scopeKey}-${i}`, containerId)).join('')}
      ${extraFields.length ? `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(190px, 1fr)); gap:0.5rem; margin-top:0.5rem;">
        ${extraFields.map(([k, v], fi) => `<div><label class="muted" style="font-size:0.75rem; display:block;">${escHtml(k)}</label><input type="text" data-edit-key="${escHtml(k)}" data-edit-is-array="${Array.isArray(v) ? '1' : '0'}" id="edit-${scopeKey}-extra-${fi}" value="${escHtml(Array.isArray(v) ? v.join(', ') : String(v ?? ''))}" style="margin:0; padding:0.3rem 0.5rem; font-size:0.84rem;" /></div>`).join('')}
      </div>` : ''}
    </div>
    <div style="display:flex; gap:0.4rem;">
      <button class="btn btn-sm" onclick="saveEditedEntry('${kind}', ${idx}, '${escHtml(rowId)}')">Save Changes</button>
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
  const entry = (entryIdAttr ? list.find(e => String(e.id) === entryIdAttr) : null)
    || (queueIdAttr ? list.find(e => e.queueId === queueIdAttr) : null)
    || list[idx];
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
        body: JSON.stringify({ id: entry.id, data_json: JSON.stringify(updated) })
      });
    } else if (!simMode && typeof getOfflineQueue === 'function') {
      const targetUrl = kind === 'pit' ? '/api/pit' : '/api/scout';
      const ev = (entry.eventKey || document.getElementById('eventChooser')?.value || '').trim();
      const q = getOfflineQueue().map(item =>
        removeMatchingQueueItem(item, targetUrl, ev, entry)
          ? { ...item, body: { ...item.body, data_json: JSON.stringify(updated) } }
          : item
      );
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
  if (mt) mt.innerHTML = matchEntries.map((e, i) =>{
    const editBtn = canEdit ? `<button class="btn btn-secondary btn-sm" style="margin-right:0.25rem;" onclick="editScoutingEntry('match', ${i})">Edit</button>` : '';
    const delBtn = canDeleteEntry(e) ? `<button class="btn btn-secondary btn-sm" onclick="deleteMatchEntry(${i})">✕</button>` : '';
    return `<tr style="cursor:pointer;" onclick="toggleEntryDetail('m-det-${i}')"><td><strong>${escHtml(e.match)}</strong>${queuedBadge(e)}</td><td>Team ${escHtml(e.team)}</td><td>${escHtml(e.pos)}</td><td>${escHtml(e.scout)}</td><td class="muted">${escHtml(e.time)}</td><td onclick="event.stopPropagation()">${editBtn}${delBtn}</td></tr>` +
           `<tr id="m-det-${i}" style="display:none; background:var(--surface-2);"><td colspan="6" class="muted" style="font-size:0.85rem; padding:0.6rem 0.75rem;">${formatDetailsSummary(e.details)}</td></tr>`;
  }).join('') || '<tr><td colspan="6" class="muted">No match entries yet.</td></tr>';
  if (pt) pt.innerHTML = pitEntries.map((e, i) =>{
    const editBtn = canEdit ? `<button class="btn btn-secondary btn-sm" style="margin-right:0.25rem;" onclick="editScoutingEntry('pit', ${i})">Edit</button>` : '';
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


// --- 2026 FRC REBUILT Field Map Helper ---
  const rebuiltFieldImg = new Image();
  rebuiltFieldImg.src = '/assets/rebuilt_field.png';
  rebuiltFieldImg.onload = () =>{
    document.querySelectorAll('#custom-scouting-metrics canvas, #custom-pit-metrics canvas').forEach(c => {
      drawRebuiltField(c);
      if (Array.isArray(c._strokes) && c._strokes.length && typeof drawStrokeList === 'function') {
        drawStrokeList(c.getContext('2d'), c._strokes, c.width, c.height, { color: '#f97316', lineWidth: 4, dotRadius: 2 });
      }
    });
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
      ctx.fillText(`Loading ${getActiveSeasonConfig().label || 'Field'} Image...`, 14, h / 2);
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
    document.querySelectorAll('.lead-only:not(.nav-btn)').forEach(el =>{
      el.style.display = (isLoggedIn && (role === 'admin' || role === 'scouting_lead')) ? '' : 'none';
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
      if (isViewActive('scoutdata') && typeof renderScoutingData === 'function') renderScoutingData();
      if (isViewActive('picklist') && typeof renderPicklist === 'function') renderPicklist();
      if (isViewActive('insights') && typeof renderInsights === 'function') renderInsights();
    }
  }
  renderAdmin();

  // --- 1. Theme & Color ---
  function updateTheme(color, skipSave) {
    if (!color) return;
    const raw = String(color).trim();
    if (!/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(raw)) return;
    const trimmed = raw.length === 4
      ? ('#' + raw[1] + raw[1] + raw[2] + raw[2] + raw[3] + raw[3]).toLowerCase()
      : raw.toLowerCase();
    try { localStorage.setItem('frc806_theme_color', trimmed); } catch (_) {}
    if (!skipSave && typeof logAudit === 'function') logAudit('Changed accent color to ' + trimmed, true);
    const hex = trimmed.slice(1);
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const accentText = lum > 0.55 ? '#000000' : '#ffffff';
    const shift = lum > 0.55 ? -28 : 28;
    const toHex = v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
    let effAccent = trimmed;
    let effHover = `#${toHex(r + shift)}${toHex(g + shift)}${toHex(b + shift)}`;
    let effText = accentText;
    const curMode = (function () { try { return localStorage.getItem('frc806_theme_mode') || 'dark'; } catch (_) { return 'dark'; } })();
    if (curMode === 'light' && lum > 0.72) {
      effAccent = '#0f172a';
      effHover = '#334155';
      effText = '#ffffff';
    }
    document.documentElement.style.setProperty('--accent', effAccent);
    document.documentElement.style.setProperty('--accent-hover', effHover);
    document.documentElement.style.setProperty('--accent-text', effText);
    const inp = document.getElementById('themeColor');
    if (inp) inp.value = trimmed;
    if (!skipSave && !simMode && currentUserRole === 'admin') {
      apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme_color: trimmed })
      }).catch(err => showGlobalError('Failed to save accent color: ' + (err?.message || 'Unknown error')));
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
      r.setProperty('--cyan', '#0284c7');
      r.setProperty('--green', '#059669');
      r.setProperty('--yellow', '#b45309');
      r.setProperty('--red', '#dc2626');
    } else {
      r.setProperty('--bg', '#000000');
      r.setProperty('--surface', '#0a0a0a');
      r.setProperty('--surface-2', '#0f0f0f');
      r.setProperty('--border', '#2a2a2a');
      r.setProperty('--text', '#ffffff');
      r.setProperty('--muted', '#a1a1aa');
      r.setProperty('--cyan', '#38bdf8');
      r.setProperty('--green', '#10b981');
      r.setProperty('--yellow', '#f59e0b');
      r.setProperty('--red', '#ef4444');
    }
    const savedAccent = (function () { try { return localStorage.getItem('frc806_theme_color') || '#ffffff'; } catch (_) { return '#ffffff'; } })();
    updateTheme(savedAccent, true);
    const sel = document.getElementById('themeMode');
    if (sel) sel.value = m;
    if (!skipSave && !simMode && currentUserRole === 'admin') {
      apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme_mode: m })
      }).catch(err => showGlobalError('Failed to save theme mode: ' + (err?.message || 'Unknown error')));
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
    if (type === 'range') {
      const inputs = el.querySelectorAll('input[type="number"]');
      const v0 = (inputs[0]?.value || '').trim();
      const v1 = (inputs[1]?.value || '').trim();
      return (v0 !== '' && v1 !== '') ? (v0 + '-' + v1) : '';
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
    let activePointerId = null;
    const ctx = canvas.getContext('2d');
    const getPos = (e) =>{
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return [(e.clientX - r.left) * (canvas.width / r.width), (e.clientY - r.top) * (canvas.height / r.height)];
    };
    canvas.addEventListener('pointerdown', e =>{
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (drawing && activePointerId !== null && e.pointerId !== activePointerId) return;
      const pos = getPos(e);
      if (!pos) return;
      const [x, y] = pos;
      drawing = true;
      activePointerId = e.pointerId;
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
      if (!drawing || (activePointerId !== null && e.pointerId !== activePointerId)) return;
      const pos = getPos(e);
      if (!pos) return;
      const [x, y] = pos;
      ctx.lineTo(x, y);
      ctx.stroke();
      if (canvas._strokes && canvas._strokes.length) canvas._strokes[canvas._strokes.length - 1].push([x / canvas.width, y / canvas.height]);
    });
    const stop = e =>{
      if (activePointerId !== null && e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
      drawing = false;
      activePointerId = null;
    };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
  }

  function initFieldDrawCanvases() {
    document.querySelectorAll('#custom-scouting-metrics canvas.field-draw-canvas, #custom-pit-metrics canvas.field-draw-canvas').forEach(canvas =>{
      const cid = canvas.closest('#custom-scouting-metrics') ? 'custom-scouting-metrics' : 'custom-pit-metrics';
      bindFieldDrawCanvas(canvas, () =>updateConditionalFields(cid));
    });
  }

  function renderFieldHTML(m, i, containerIdOverride) {
    const isReq = m.required !== false;
    const reqAttr = `data-required="${isReq}"`;
    const reqStar = isReq ? ' <span style="color:var(--red);">*</span>' : '';
    const safeName = escHtml(m.name);
    const subHtml = m.subtitle ? `<div class="muted" style="font-size:0.78rem; margin-bottom:0.25rem;">${escHtml(m.subtitle)}</div>` : '';
    const condAttr = `data-show-if="${escHtml(m.showIf || '')}" ${reqAttr}`;
    const condStyle = m.showIf ? 'display:none;' : '';
    const cid = containerIdOverride || (m.target === 'match' ? 'custom-scouting-metrics' : 'custom-pit-metrics');
    if (m.type === 'slider') {
      const defVal = (m.val !== undefined && m.val !== '') ? m.val : 3;
      return `<div class="scout-field" data-type="slider" data-name="${safeName}" data-default-val="${escHtml(defVal)}" ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text);">${safeName}: <strong id="val-m-${i}">${escHtml(defVal)}</strong>/5</label>
        <input type="range" min="1" max="5" value="${escHtml(defVal)}" oninput="document.getElementById('val-m-${i}').textContent=this.value; updateConditionalFields('${cid}');" style="margin-bottom:0;" />
      </div>`;
    }
    if (m.type === 'range') {
      const minNum = toStrictFiniteNumber(m.min);
      const maxNum = toStrictFiniteNumber(m.max);
      const minAttr = Number.isFinite(minNum) ? ` min="${escHtml(minNum)}"` : '';
      const maxAttr = Number.isFinite(maxNum) ? ` max="${escHtml(maxNum)}"` : '';
      const dataMin = Number.isFinite(minNum) ? ` data-min="${escHtml(minNum)}"` : '';
      const dataMax = Number.isFinite(maxNum) ? ` data-max="${escHtml(maxNum)}"` : '';
      return `<div class="scout-field" data-type="range" data-name="${safeName}"${dataMin}${dataMax} ${condAttr} style="margin-bottom:0.75rem;${condStyle}">
        <label style="color:var(--text);">${safeName} ${reqStar}</label>${subHtml}
        <div style="display:flex; gap:0.5rem;">
          <input type="number"${minAttr}${maxAttr} placeholder="Min" value="" oninput="updateConditionalFields('${cid}')" style="margin:0;" />
          <input type="number"${minAttr}${maxAttr} placeholder="Max" value="" oninput="updateConditionalFields('${cid}')" style="margin:0;" />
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
      const ph = m.type === 'pos_int' ? 'Enter whole number (0, 1, 2...)' : 'Enter non-negative number...';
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
        <div style="display:flex; gap:0.4rem; align-items:center; flex-wrap:wrap;">
          <input type="number" min="0" step="${step}" placeholder="${ph}" value="0" oninput="updateConditionalFields('${cid}')" style="margin-bottom:0; flex:1 1 110px; min-width:90px;" />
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

  function getFieldBindingReasons(target, name) {
    if (!name) return [];
    const cfg = getActiveSeasonConfig();
    const tasks = getRankedTasks(cfg);
    const reasons = [];
    if (target === 'match') {
      (Array.isArray(cfg.scoringRules) ? cfg.scoringRules : []).forEach(r => {
        if (r && r.field === name) reasons.push(`Scoring: ${r.label || r.field}`);
      });
      (Array.isArray(cfg.customLeaderboardCols) ? cfg.customLeaderboardCols : []).forEach(c => {
        if (c && c.field === name) reasons.push(`Leaderboard Column: ${c.label || c.key}`);
      });
      tasks.forEach(t => {
        if (t && t.endField === name) reasons.push(`Task: ${t.label || t.id}`);
        if (t && t.autoField === name) reasons.push(`Auto ${t.label || t.id}`);
      });
      const b = cfg.bindings || {};
      if (b.problemsField === name) reasons.push('Reliability / Problems');
      if (b.mainRoleField === name) reasons.push('Primary Role');
      if (b.autoPathField === name) reasons.push('Auto Path Drawing');
      if (b.hasAutoField === name) reasons.push('Has Auto Check');
      if (b.speedField === name) reasons.push('Speed Rating');
      if (b.driverSkillField === name) reasons.push('Driver Skill');
      if (b.drivetrainField === name) reasons.push('Pit vs Match: Drivetrain');
      if (b.mechanismField === name) reasons.push('Pit vs Match: Mechanism');
    } else if (target === 'pit') {
      const b = cfg.bindings || {};
      if (b.drivetrainField === name) reasons.push('Pit vs Match: Drivetrain');
      if (b.mechanismField === name) reasons.push('Pit vs Match: Mechanism');
      if (b.pitCanScoreField === name) reasons.push('Pit: Can Score');
      if (b.pitCapsField === name) reasons.push('Pit: Scoring Capabilities');
      tasks.forEach(t => {
        if (t && t.pitField === name) reasons.push(`Pit: Max ${t.label || t.id}`);
      });
    }
    return reasons;
  }
  function isProtectedMetric(m) {
    return Boolean(m && getFieldBindingReasons(m.target, m.name).length > 0);
  }

  function renderScoutingMetrics() {
    document.getElementById('custom-scouting-metrics').innerHTML =
      scoutingMetrics.map((m, i) =>m.target === 'match' ? renderFieldHTML(m, i) : '').join('');
    document.getElementById('custom-pit-metrics').innerHTML =
      scoutingMetrics.map((m, i) =>m.target === 'pit' ? renderFieldHTML(m, i) : '').join('');

    const renderList = (target) =>{
      const items = scoutingMetrics.map((m, i) =>({ m, i })).filter(x =>x.m.target === target);
      return items.map(({ m, i }, pos) =>{
        const reasons = getFieldBindingReasons(m.target, m.name);
        const locked = reasons.length > 0;
        const lockTitle = locked ? `Locked by Season Config (${reasons.join(', ')})` : '';
        return `
        <div id="metric-row-${i}" style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; background:var(--surface-2); padding:0.35rem 0.6rem; border-radius:6px; font-size:0.82rem; flex-wrap:wrap;">
          <span style="flex:1;">${escHtml(m.name)} <span class="muted">(${m.type})</span>${locked ? ` <span class="badge" title="${escHtml(lockTitle)}">🔒</span>` : ''} ${m.showIf ? '<span class="badge badge-warn">if prev="' + escHtml(m.showIf) + '"</span>' : ''}</span>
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
    const esc = escHtml;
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
  if (isLoggedIn && !simMode && (currentUserRole === 'admin' || currentUserRole === 'scouting_lead')) {
    apiFetch('/api/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor, action, is_system: Boolean(isSystem || !currentUserName) }),
      silent: true
    }).catch(err => {
      if (err && !err.isNetworkError && err.status !== 401 && err.status !== 403) {
        showGlobalError('Failed to save audit log: ' + (err.message || 'Unknown error'));
      }
    });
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
    const saveRes = await apiFetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scouting_metrics: scoutingMetrics, scouting_metrics_updated_at: new Date().toISOString() })
    });
    if (saveRes && Number.isFinite(Number(saveRes.form_version)) && Number(saveRes.form_version) >= 1) {
      currentFormVersion = Math.floor(Number(saveRes.form_version));
    }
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
    const oprNum = getTeamTbaOpr(ev, team);
    const st = getTeamScoutStats(team);
    const activeInsightTasks = getActiveRankedTasks();
    const derived = getTeamDerivedOpr(team, oprNum, ev);
    const split = getTeamDerivedSplit(team, ev);
    const trendHtml = formatTrendBadge(st.trend, st.trendDelta, true);
    const driveSkill = team ? getTeamDriverSkill(team) : null;
    const speedAvg = team ? getTeamSpeedAvg(team) : null;
    const rel = team ? getTeamReliability(team) : null;
    const insightTasksHtml = activeInsightTasks.map(task => {
      const tmMax = getTeamTaskMax(team, task);
      return `<span><strong>Max ${escHtml(task.label)}:</strong> ${escHtml(tmMax.label)}</span>`;
    }).join('');
    const scoutAvgText = st.count
      ? `<div style="display:flex; gap:0.75rem; flex-wrap:wrap; margin-bottom:0.4rem; font-size:0.88rem;">
          <span><strong>Scout Avg:</strong> ${st.avg.toFixed(2)}</span>
          <span><strong>Std Dev:</strong> ±${st.stdDev.toFixed(1)}</span>
          <span><strong>Matches:</strong> ${st.count}</span>
          ${trendHtml ? `<span>${trendHtml}</span>` : ''}
        </div>
        <div style="display:flex; gap:0.75rem; flex-wrap:wrap; margin-bottom:0.4rem; font-size:0.88rem;">
          ${insightTasksHtml}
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
        <canvas id="insights-heatmap" width="520" height="250" style="width:100%; max-width:520px; border:1px solid var(--border); border-radius:8px;"></canvas>
      </div>
      <div class="card">
        <h3>Physical Robot Properties (Pit Scouting) — Team ${escHtml(team || '—')}</h3>
        ${(() =>{
          if (!teamPits.length) return '<p class="muted" style="font-size:0.88rem;">No pit scouting report submitted yet for Team ' + escHtml(team || '—') + '.</p>';
          const latest = teamPits[0];
          const pitIdx = pitEntries.indexOf(latest);
          const role = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
          const canEdit = role === 'admin' || role === 'scouting_lead';
          const rows = Object.entries(normalizeDetails(latest.details)).filter(([k, v]) => !k.startsWith('_') && v !== '' && v !== null && v !== undefined && !(Array.isArray(v) && !v.length));
          const propsHtml = rows.length
            ? '<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(180px, 1fr)); gap:0.5rem; margin-top:0.5rem;">' +
              rows.map(([k, v]) =>`<div style="background:var(--surface-2); padding:0.5rem 0.7rem; border-radius:6px; border:1px solid var(--border); font-size:0.85rem;"><div class="muted" style="font-size:0.75rem;">${escHtml(k)}</div><strong>${escHtml(Array.isArray(v) ? v.join(', ') : String(v))}</strong></div>`).join('') +
              '</div>'
            : '<p class="muted" style="font-size:0.88rem;">Pit report recorded, but no properties filled in.</p>';
          const canDelPit = canDeleteEntry(latest);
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
        const tbaByLabel = new Map();
        if (ev && Array.isArray(tbaMatchesCache[ev])) {
          for (let i = 0; i < tbaMatchesCache[ev].length; i++) {
            const tmObj = tbaMatchesCache[ev][i];
            const lbl = normalizeMatchLabel(tmObj);
            if (lbl && !tbaByLabel.has(lbl)) tbaByLabel.set(lbl, tmObj);
          }
        }
        const insCfg = getActiveSeasonConfig();
        const insB = insCfg.bindings || {};
        const insTasks = getActiveRankedTasks(insCfg);
        const insColSpan = 8 + insTasks.length;
        const insProbF = insB.problemsField || '';
        const insProbYes = insB.problemsYesValue || 'Yes';
        const insDrvF = insB.driverSkillField || '';
        const insSpdF = insB.speedField || '';
        const insTaskHeaders = insTasks.map(t => `<th>${escHtml(t.label)}</th>`).join('');
        return '<div style="overflow-x:auto;"><table><thead><tr><th>Match</th><th>Auto</th><th>Teleop</th>' + insTaskHeaders + '<th>Driver</th><th>Speed</th><th>Problems</th><th>Scout</th><th></th></tr></thead><tbody>' +
          tm.map(m =>{
            const globalIdx = matchEntries.indexOf(m);
            const d = normalizeDetails(m.details);
            const evSc = evaluateMatchScore(d, insCfg);
            const taskCells = insTasks.map(t => {
              const acVal = t.autoField ? readFieldVal(d, t.autoField) : '';
              const ecVal = t.endField ? readFieldVal(d, t.endField) : '';
              const autoL = acVal && acVal !== 'None' ? 'A:' + String(acVal).replace('Level ', 'L') : '';
              const teleL = ecVal && ecVal !== 'None' ? 'T:' + String(ecVal).replace('Level ', 'L') : '';
              const valStr = [autoL, teleL].filter(Boolean).join(', ') || 'None';
              return `<td>${escHtml(valStr)}</td>`;
            }).join('');
            const prob = insProbF
              ? (String(readFieldVal(d, insProbF) || '') === insProbYes ? (Array.isArray(d['Problems']) ? d['Problems'].join(', ') : (d['Problems'] || insProbYes)) : 'No')
              : '—';
            const editBtn = canEdit ? `<button class="btn btn-secondary btn-sm" style="margin-right:0.25rem;" onclick="editScoutingEntry('match', ${globalIdx}, 'ins-det-${globalIdx}')">Edit</button>` : '';
            const mNorm = normalizeMatchLabel(m.match);
            const tbaM = tbaByLabel.get(mNorm) || null;
            const vInfo = (isPracticeMatch(m.match) && !tbaM) ? { url: '', isVideo: false } : getMatchVideoInfo(tbaM, ev);
            const linkLabel = vInfo.isVideo ? '▶' : 'TBA';
            const matchCell = vInfo.url
              ? `<a href="${escHtml(vInfo.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="color:var(--accent); font-weight:700; text-decoration:none;" title="${vInfo.isVideo ? 'Open match video on YouTube' : 'Open match / event on TBA'}">${escHtml(m.match)} ${linkLabel}</a>`
              : `<strong>${escHtml(m.match)}</strong>`;
            const canDelM = canDeleteEntry(m);
            const delBtnM = canDelM ? `<button class="btn btn-secondary btn-sm" onclick="deleteMatchEntry(${globalIdx})">✕</button>` : '';
            const drvCell = insDrvF ? (readFieldVal(d, insDrvF) ?? '—') : '—';
            const spdCell = insSpdF ? (readFieldVal(d, insSpdF) ?? '—') : '—';
            return `<tr style="cursor:pointer;" onclick="toggleEntryDetail('ins-det-${globalIdx}')"><td>${matchCell}</td><td>${escHtml(evSc.auto)}</td><td>${escHtml(evSc.tele)}</td>${taskCells}<td>${escHtml(drvCell)}</td><td>${escHtml(spdCell)}</td><td>${escHtml(prob)}</td><td class="muted">${escHtml(m.scout || '')}</td><td onclick="event.stopPropagation()">${editBtn}${delBtnM}</td></tr>` +
              `<tr id="ins-det-${globalIdx}" style="display:none; background:var(--surface-2);"><td colspan="${insColSpan}" style="font-size:0.82rem; padding:0.75rem;">${formatDetailsSummary(m.details)}</td></tr>`;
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
    const selIds = ['cmp-a', 'cmp-b', 'sim-t1', 'sim-t2', 'sim-t3', 'sim-r1', 'sim-r2', 'sim-r3', 'sim-b1', 'sim-b2', 'sim-b3'];
    const prevVals = {};
    selIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) prevVals[id] = el.value;
    });
    const hadCmpOut = Boolean(document.getElementById('cmp-out')?.innerHTML);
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
    const validTeams = new Set(teams.map(t => String(t.num)));
    selIds.forEach(id => {
      const el = document.getElementById(id);
      if (!el || prevVals[id] === undefined) return;
      if (prevVals[id] === '') {
        if (el.querySelector('option[value=""]')) el.value = '';
      } else if (validTeams.has(String(prevVals[id]))) {
        el.value = prevVals[id];
      }
    });
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (ev && typeof ensureTbaStats === 'function') {
      ensureTbaStats(ev, 'cmp', () => {
        if (isViewActive('comparison')) renderComparison();
      });
    }
    if (hadCmpOut && typeof runTeamCompare === 'function') runTeamCompare();
    runAllianceSim();
    runMatchSim();
  }

  // --- Static TBA Alliances View ---
  const tbaAlliancesCache = {};
  let setAlliancesSeq = 0;
  async function renderSetAlliances(forceRefresh) {
    const mySeq = ++setAlliancesSeq;
    const container = document.getElementById('set-alliances-content');
    if (!container) return;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!ev) {
      container.innerHTML = '<div class="card"><h2>Event Alliances</h2><p class="muted">No active event configured. Select an event in Event Manager.</p></div>';
      return;
    }
    if (forceRefresh || !tbaAlliancesCache[ev] || !isTbaCacheFresh(tbaCacheMeta[ev]?.alliancesAt)) {
      if (!tbaAlliancesCache[ev]) {
        container.innerHTML = '<div class="card"><h2>Event Alliances</h2><p class="muted">Loading alliances from TBA...</p></div>';
      }
      try {
        const data = await apiFetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=alliances' + (forceRefresh ? '&fresh=1' : ''), { silent: true, ...(forceRefresh ? { cache: 'no-store' } : {}) });
        if (mySeq !== setAlliancesSeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
        tbaAlliancesCache[ev] = Array.isArray(data) ? data : [];
        tbaCacheMeta[ev] = { ...(tbaCacheMeta[ev] || {}), alliancesAt: Date.now() };
      } catch (err) {
        if (mySeq !== setAlliancesSeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
        if (!tbaAlliancesCache[ev]) {
          container.innerHTML = `<div class="card"><h2>Event Alliances</h2><p style="color:var(--red);">Failed to load TBA alliances: ${escHtml(err.message)}</p></div>`;
          return;
        }
      }
    }
    if (forceRefresh || !isStatsCacheFresh(tbaStatsCache[ev])) {
      if (typeof loadTBAInsightsForTeam === 'function') await loadTBAInsightsForTeam(Boolean(forceRefresh));
      if (mySeq !== setAlliancesSeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
    }
    const alliances = tbaAlliancesCache[ev] || [];
    const fmtTeam = k => {
      const n = stripFrc(k);
      if (!n) return '<span class="muted">—</span>';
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
                picks.slice(0, 3).forEach(k => {
                  const t = stripFrc(k);
                  if (!t) return;
                  const oprVal = getTeamTbaOpr(ev, t);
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
  function getRankedTaskLeaderboardCols(cfg) {
    return getRankedTasks(cfg).map((t, idx) => ({
      key: `task_${t.id}`,
      label: `Max ${t.label || t.id}`,
      taskId: t.id,
      taskIdx: idx,
      task: t,
      isRankedTask: true
    }));
  }
  function getCustomLeaderboardCols(cfg) {
    const sc = cfg || (typeof getActiveSeasonConfig === 'function' ? getActiveSeasonConfig() : null);
    if (!sc || !Array.isArray(sc.customLeaderboardCols)) return [];
    const seen = new Set([...LEADERBOARD_COLS_META.map(c => c.key), ...getRankedTaskLeaderboardCols(sc).map(c => c.key)]);
    const out = [];
    sc.customLeaderboardCols.forEach(c => {
      if (!c || typeof c !== 'object') return;
      const key = String(c.key || '').trim();
      if (!key || !/^[a-zA-Z0-9_-]{1,64}$/.test(key) || seen.has(key)) return;
      seen.add(key);
      out.push({
        key,
        label: String(c.label || key).trim() || key,
        field: String(c.field || '').trim(),
        agg: ['avg', 'max', 'sum', 'pct'].includes(c.agg) ? c.agg : 'avg',
        matchValue: c.matchValue !== undefined && c.matchValue !== null ? String(c.matchValue) : '',
        isCustom: true
      });
    });
    return out;
  }
  function getAllLeaderboardColsMeta(cfg) {
    return [...LEADERBOARD_COLS_META, ...getRankedTaskLeaderboardCols(cfg), ...getCustomLeaderboardCols(cfg)];
  }
  function computeCustomColValue(teamNum, col) {
    if (!col || !col.field) return null;
    const tm = getTeamOfficialMatches(teamNum);
    if (!tm.length) return null;
    const agg = col.agg || 'avg';
    if (agg === 'pct') {
      const targetVal = String(col.matchValue || '').trim().toLowerCase();
      let matches = 0;
      let total = 0;
      tm.forEach(m => {
        const d = normalizeDetails(m.details);
        const raw = readFieldVal(d, col.field);
        if (raw === undefined || raw === null || raw === '') return;
        total++;
        if (targetVal) {
          if (String(raw).trim().toLowerCase() === targetVal) matches++;
        } else {
          const s = String(raw).trim().toLowerCase();
          if (s && s !== 'no' && s !== 'false' && s !== '0' && s !== 'none') matches++;
        }
      });
      return total > 0 ? (matches / total) * 100 : null;
    }
    const vals = [];
    tm.forEach(m => {
      const d = normalizeDetails(m.details);
      const raw = readFieldVal(d, col.field);
      if (raw === undefined || raw === null || raw === '') return;
      const n = Number(raw);
      if (Number.isFinite(n)) vals.push(n);
    });
    if (!vals.length) return null;
    if (agg === 'max') return Math.max(...vals);
    if (agg === 'sum') return vals.reduce((a, b) => a + b, 0);
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }
  function applyLeaderboardColOrder(order) {
    const allMeta = getAllLeaderboardColsMeta();
    const valid = new Set(allMeta.map(c => c.key));
    const seen = new Set();
    const next = [];
    const srcList = Array.isArray(order) ? order : leaderboardColOrder;
    srcList.forEach(rawK => {
      const k = rawK === 'maxClimb' ? 'task_climb' : rawK;
      if (valid.has(k) && !seen.has(k)) { seen.add(k); next.push(k); }
    });
    allMeta.forEach(c => { if (!seen.has(c.key)) { seen.add(c.key); next.push(c.key); } });
    leaderboardColOrder = next;
  }
  function getLeaderboardColBindingInfo(key, cfg) {
    const sc = cfg || getActiveSeasonConfig();
    const b = sc.bindings || {};
    const hasScoring = Array.isArray(sc.scoringRules) && sc.scoringRules.some(r => r && r.field);
    const taskCol = getRankedTaskLeaderboardCols(sc).find(c => c.key === key);
    if (taskCol) {
      const t = taskCol.task || {};
      const boundF = String(t.endField || '').trim() || String(t.autoField || '').trim();
      return {
        sourceLabel: `Ranked Task (${boundF || 'Unbound'})`,
        isBound: Boolean(boundF),
        isRankedTask: true,
        task: t,
        taskIdx: taskCol.taskIdx
      };
    }
    const customCol = getCustomLeaderboardCols(sc).find(c => c.key === key);
    if (customCol) {
      const hasMetric = customCol.field && Array.isArray(scoutingMetrics)
        ? scoutingMetrics.some(m => m && m.target === 'match' && m.name === customCol.field)
        : Boolean(customCol.field);
      return {
        sourceLabel: `Custom (${customCol.agg.toUpperCase()}: ${customCol.field || 'Unbound'})`,
        isBound: Boolean(customCol.field && hasMetric),
        isCustom: true,
        customCol
      };
    }
    switch (key) {
      case 'num':
      case 'name':
      case 'matches':
      case 'pitCount':
        return { sourceLabel: 'Core Data', isBound: true };
      case 'rp':
      case 'tbaOpr':
      case 'tbaDpr':
      case 'defScore':
      case 'tbaCcwm':
        return { sourceLabel: 'TBA API', isBound: true };
      case 'sbEpa':
        return { sourceLabel: 'Statbotics API', isBound: true };
      case 'scoutAvg':
      case 'stdDev':
      case 'trendDelta':
        return { sourceLabel: 'Scoring Rules', isBound: hasScoring };
      case 'derivedAuto':
      case 'derivedTele':
      case 'derivedOpr':
        return { sourceLabel: 'Scoring Rules + TBA/SB', isBound: true };
      case 'reliability':
        return { sourceLabel: `Problems Binding (${b.problemsField || 'Unbound'})`, isBound: Boolean(String(b.problemsField || '').trim()) };
      case 'driveSkill':
        return { sourceLabel: `Driver Skill Binding (${b.driverSkillField || 'Unbound'})`, isBound: Boolean(String(b.driverSkillField || '').trim()) };
      case 'speedAvg':
        return { sourceLabel: `Speed Binding (${b.speedField || 'Unbound'})`, isBound: Boolean(String(b.speedField || '').trim()) };
      default:
        return { sourceLabel: 'Core Data', isBound: true };
    }
  }
  function getLeaderboardColDisplayLabel(c, cfg) {
    if (!c) return '';
    return c.label;
  }
  function getOrderedLeaderboardCols(cfg) {
    const allMeta = getAllLeaderboardColsMeta(cfg);
    const byKey = Object.fromEntries(allMeta.map(c => [c.key, c]));
    const ordered = [];
    const seen = new Set();
    leaderboardColOrder.forEach(k => {
      if (byKey[k] && !seen.has(k)) { seen.add(k); ordered.push(byKey[k]); }
    });
    allMeta.forEach(c => {
      if (!seen.has(c.key)) { seen.add(c.key); ordered.push(c); }
    });
    return ordered;
  }
  function getActiveLeaderboardCols(cfg) {
    const sc = cfg || getActiveSeasonConfig();
    const hidden = new Set(Array.isArray(sc.hiddenLeaderboardCols) ? sc.hiddenLeaderboardCols : []);
    return getOrderedLeaderboardCols(sc)
      .filter(c => !hidden.has(c.key) && getLeaderboardColBindingInfo(c.key, sc).isBound)
      .map(c => ({ ...c, label: getLeaderboardColDisplayLabel(c, sc) }));
  }
  function renderCustomizeLeaderboard() {
    const container = document.getElementById('customize-leaderboard-content');
    if (!container) return;
    const sc = getActiveSeasonConfig();
    const hidden = new Set(Array.isArray(sc.hiddenLeaderboardCols) ? sc.hiddenLeaderboardCols : []);
    const cols = getOrderedLeaderboardCols(sc);
    container.innerHTML = `
      <div class="card" style="max-width:600px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;">
          <div>
            <h2>Customize Leaderboard</h2>
            <p class="muted" style="font-size:0.85rem;">Reorder Leaderboard columns. Use Season Config &rarr; Leaderboard Columns to show/hide columns for the active season.</p>
          </div>
          <div style="display:flex; gap:0.5rem; align-items:center;">
            <span id="lb-order-msg" class="muted" style="font-size:0.82rem;"></span>
            <button class="btn btn-sm" onclick="saveLeaderboardColOrder()">Save Order</button>
          </div>
        </div>
        <div style="display:flex; flex-direction:column; gap:0.4rem;">
          ${cols.map((c, idx) =>{
            const info = getLeaderboardColBindingInfo(c.key, sc);
            const lbl = getLeaderboardColDisplayLabel(c, sc);
            const isHidden = hidden.has(c.key);
            const customTag = c.isCustom ? ' <span class="badge" style="font-size:0.7rem;">Custom</span>' : '';
            const tag = isHidden ? ' <span class="badge muted" style="font-size:0.72rem;">Hidden</span>' : (!info.isBound ? ' <span class="badge badge-warn" style="font-size:0.72rem;">Unbound</span>' : '');
            return `
            <div style="display:flex; justify-content:space-between; align-items:center; background:var(--surface-2); padding:0.45rem 0.7rem; border-radius:6px; border:1px solid var(--border); font-size:0.88rem; ${isHidden ? 'opacity:0.6;' : ''}">
              <span><strong>${idx + 1}.</strong> ${escHtml(lbl)}${customTag}${tag}</span>
              <div style="display:flex; gap:0.25rem;">
                <button class="btn btn-secondary btn-sm" onclick="moveLeaderboardCol(${idx}, -1)" ${idx === 0 ? 'disabled' : ''}>↑</button>
                <button class="btn btn-secondary btn-sm" onclick="moveLeaderboardCol(${idx}, 1)" ${idx === cols.length - 1 ? 'disabled' : ''}>↓</button>
              </div>
            </div>
          `;
          }).join('')}
        </div>
      </div>`;
  }
  function moveLeaderboardCol(idx, dir) {
    applyLeaderboardColOrder();
    const swap = idx + dir;
    if (swap < 0 || swap >= leaderboardColOrder.length) return;
    [leaderboardColOrder[idx], leaderboardColOrder[swap]] = [leaderboardColOrder[swap], leaderboardColOrder[idx]];
    renderCustomizeLeaderboard();
  }
  async function saveLeaderboardColOrder() {
    const msgEl = document.getElementById('lb-order-msg');
    applyLeaderboardColOrder();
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
    ensureTbaStats(ev, 'lb', () => renderLeaderboard());
    const cols = getActiveLeaderboardCols();
    thead.innerHTML = '<tr>' + cols.map(c => {
      const active = leaderboardSort.col === c.key;
      const arrow = active ? (leaderboardSort.dir === 'asc' ? '▲' : '▼') : '⇅';
      return '<th style="text-align:left; padding:0.5rem 0.6rem; border-bottom:1px solid var(--border); white-space:nowrap;">' +
        escHtml(c.label) + ' <button class="btn btn-secondary btn-sm" style="padding:0.1rem 0.35rem; font-size:0.75rem; margin-left:0.2rem;" data-sort-col="' + escHtml(c.key) + '" onclick="sortLeaderboard(this.dataset.sortCol)">' + arrow + '</button></th>';
    }).join('') + '</tr>';

    if (!teams.length) {
      renderLeaderboard._lastRows = [];
      if (statusEl) statusEl.textContent = 'No teams loaded. Select an event in Event Manager.';
      tbody.innerHTML = '<tr><td colspan="' + cols.length + '" class="muted" style="padding:0.75rem;">No teams to display.</td></tr>';
      return;
    }

    const medDpr = getMedianEventDpr(ev);
    const rankIsAvg = tbaStatsCache[ev]?.rankIsAvg || {};
    const pitCountsByTeam = new Map();
    for (let i = 0; i < pitEntries.length; i++) {
      const k = String(pitEntries[i].team);
      pitCountsByTeam.set(k, (pitCountsByTeam.get(k) || 0) + 1);
    }
    const rows = teams.map(t => {
      const st = getTeamScoutStats(t.num);
      const split = getTeamDerivedSplit(t.num, ev);
      const rel = getTeamReliability(t.num);
      const pitCount = pitCountsByTeam.get(String(t.num)) || 0;
      const tk = 'frc' + t.num;
      const tbaOpr = getTeamTbaOpr(ev, t.num);
      const sbTot = tbaStatsCache[ev]?.statbotics?.[String(t.num)]?.total;
      const rowObj = {
        num: Number(t.num) || 0,
        name: t.name || '',
        rp: Number.isFinite(rankData[tk]) ? rankData[tk] : null,
        rpIsAvg: Boolean(rankIsAvg[tk]),
        scoutAvg: st.avg,
        stdDev: st.stdDev,
        trend: st.trend,
        trendDelta: st.trend !== null ? st.trendDelta : null,
        derivedAuto: split.auto,
        derivedTele: split.tele,
        derivedOpr: getTeamDerivedOpr(t.num, tbaOpr, ev),
        reliability: rel,
        driveSkill: getTeamDriverSkill(t.num),
        speedAvg: getTeamSpeedAvg(t.num),
        matches: st.count,
        pitCount,
        tbaOpr,
        sbEpa: Number.isFinite(sbTot) ? sbTot : null,
        tbaDpr: Number.isFinite(oprData.dprs?.[tk]) ? oprData.dprs[tk] : null,
        defScore: getTeamDefenseScore(t.num, ev, medDpr),
        tbaCcwm: Number.isFinite(oprData.ccwms?.[tk]) ? oprData.ccwms[tk] : null
      };
      cols.forEach(c => {
        if (c.isRankedTask) {
          const tr = getTeamTaskMax(t.num, c.task);
          rowObj[c.key] = tr.rank >= 0 ? tr.rank : null;
          rowObj[c.key + '_label'] = tr.label;
        } else if (c.isCustom) {
          rowObj[c.key] = computeCustomColValue(t.num, c);
        }
      });
      return rowObj;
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
    const fmt = v => v === null ? '<span class="muted">—</span>' : v.toFixed(1);
    const fmtRp = r => {
      if (r.rp === null) return '<span class="muted">—</span>';
      if (!Number.isInteger(r.rp)) {
        const title = r.rpIsAvg ? ' title="Ranking Score (avg RP per match)"' : '';
        return `<span${title}>${r.rp.toFixed(2)}</span>`;
      }
      return String(r.rp);
    };
    const cellFor = (r, key) => {
      switch (key) {
        case 'num': return `<td style="padding:0.45rem 0.6rem; font-weight:600;">${r.num}</td>`;
        case 'name': return `<td style="padding:0.45rem 0.6rem;">${escHtml(r.name)}</td>`;
        case 'rp': return `<td style="padding:0.45rem 0.6rem;">${fmtRp(r)}</td>`;
        case 'scoutAvg': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.scoutAvg)}</td>`;
        case 'stdDev': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.stdDev)}</td>`;
        case 'trendDelta': return `<td style="padding:0.45rem 0.6rem;">${formatTrendBadge(r.trend, r.trendDelta, false)}</td>`;
        case 'derivedAuto': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.derivedAuto)}</td>`;
        case 'derivedTele': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.derivedTele)}</td>`;
        case 'derivedOpr': return `<td style="padding:0.45rem 0.6rem;">${fmt(r.derivedOpr)}</td>`;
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
        default: {
          const cDef = cols.find(x => x.key === key && (x.isRankedTask || x.isCustom));
          if (cDef && cDef.isRankedTask) {
            return `<td style="padding:0.45rem 0.6rem;">${r[key] === null ? '<span class="muted">—</span>' : escHtml(r[key + '_label'])}</td>`;
          }
          if (cDef && cDef.isCustom) {
            const v = r[key];
            if (v === null || v === undefined || !Number.isFinite(v)) return '<td style="padding:0.45rem 0.6rem;"><span class="muted">—</span></td>';
            return `<td style="padding:0.45rem 0.6rem;">${cDef.agg === 'pct' ? Math.round(v) + '%' : v.toFixed(1)}</td>`;
          }
          return '<td></td>';
        }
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
    const cols = getActiveLeaderboardCols();
    const headers = cols.map(c => c.label);
    const f = v => (v === null || v === undefined) ? '' : v.toFixed(1);
    const csvVal = (r, key) => {
      if (key === 'reliability') return r.reliability === null ? '' : Math.round(r.reliability);
      if (key === 'rp') return r.rp === null ? '' : (Number.isInteger(r.rp) ? r.rp : r.rp.toFixed(2));
      if (['num', 'name', 'matches', 'pitCount'].includes(key)) return r[key] ?? '';
      const cDef = cols.find(x => x.key === key && (x.isRankedTask || x.isCustom));
      if (cDef && cDef.isRankedTask) return r[key + '_label'] || '—';
      if (cDef && cDef.agg === 'pct') return (r[key] === null || r[key] === undefined) ? '' : Math.round(r[key]);
      return f(r[key]);
    };
    downloadCsv(headers, rows.map(r => cols.map(c => csvVal(r, c.key))), `frc806_${ev}_leaderboard.csv`);
  }

  // --- Alliance Picklist (Offense / Defense / DNP) ---
  let pickedTeamsSet = new Set();
  let picklistNotes = {};
  let picklistOverrides = {};
  function snapshotPicklistState() {
    return {
      picked: Array.from(pickedTeamsSet),
      notes: { ...picklistNotes },
      overrides: JSON.parse(JSON.stringify(picklistOverrides))
    };
  }
  function restorePicklistState(snap) {
    if (!snap) return;
    pickedTeamsSet = new Set(snap.picked);
    picklistNotes = { ...snap.notes };
    picklistOverrides = JSON.parse(JSON.stringify(snap.overrides));
  }
  function resetPicklistState() {
    pickedTeamsSet.clear();
    picklistNotes = {};
    picklistOverrides = {};
  }
  let picklistSaveSeq = 0;
  let picklistLoadSeq = 0;
  async function savePicklistState(prevSnap) {
    if (simMode) return true;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!ev) return false;
    const effRole = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
    const canEditMeta = effRole === 'admin' || effRole === 'scouting_lead';
    if (!canEditMeta) {
      if (prevSnap) {
        restorePicklistState(prevSnap);
        renderPicklist();
      }
      showGlobalError('Scouting Lead or Admin access required to modify the picklist.');
      return false;
    }
    const mySeq = ++picklistSaveSeq;
    const payload = { event_key: ev, picked: Array.from(pickedTeamsSet), notes: picklistNotes, overrides: picklistOverrides };
    try {
      const res = await apiFetch('/api/picklist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (mySeq === picklistSaveSeq && (document.getElementById('eventChooser')?.value || '').trim() === ev) {
        if (res && Array.isArray(res.picked)) pickedTeamsSet = new Set(res.picked.map(String));
        if (res && res.notes && typeof res.notes === 'object' && !Array.isArray(res.notes)) picklistNotes = { ...res.notes };
        if (res && res.overrides && typeof res.overrides === 'object' && !Array.isArray(res.overrides)) picklistOverrides = { ...res.overrides };
        lsSetJson('frc806_cache_picklist_' + ev, { picked: Array.from(pickedTeamsSet), notes: picklistNotes, overrides: picklistOverrides });
      }
      return true;
    } catch (_) {
      if (prevSnap && mySeq === picklistSaveSeq && (document.getElementById('eventChooser')?.value || '').trim() === ev) {
        restorePicklistState(prevSnap);
        renderPicklist();
      }
      return false;
    }
  }
  async function loadPicklist() {
    if (simMode) { renderPicklist(); return; }
    const mySeq = ++picklistLoadSeq;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (ev) {
      try {
        const data = await apiFetch('/api/picklist?event=' + encodeURIComponent(ev), { silent: true });
        if (mySeq !== picklistLoadSeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
        pickedTeamsSet = new Set((data?.picked || []).map(String));
        picklistNotes = (data?.notes && typeof data.notes === 'object' && !Array.isArray(data.notes)) ? data.notes : {};
        picklistOverrides = (data?.overrides && typeof data.overrides === 'object' && !Array.isArray(data.overrides)) ? data.overrides : {};
        lsSetJson('frc806_cache_picklist_' + ev, { picked: Array.from(pickedTeamsSet), notes: picklistNotes, overrides: picklistOverrides });
      } catch (err) {
        if (mySeq !== picklistLoadSeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
        if (err?.isNetworkError) {
          const cached = lsGetJson('frc806_cache_picklist_' + ev, null);
          if (cached) {
            pickedTeamsSet = new Set((cached.picked || []).map(String));
            picklistNotes = (cached.notes && typeof cached.notes === 'object' && !Array.isArray(cached.notes)) ? cached.notes : {};
            picklistOverrides = (cached.overrides && typeof cached.overrides === 'object' && !Array.isArray(cached.overrides)) ? cached.overrides : {};
          }
        } else if (typeof showGlobalError === 'function') {
          showGlobalError(err?.message || 'Failed to load picklist.');
        }
      }
    } else {
      resetPicklistState();
    }
    renderPicklist();
  }
  async function togglePicklistTeam(teamNum) {
    const effRole = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
    if (!simMode && effRole !== 'admin' && effRole !== 'scouting_lead') return;
    const snap = snapshotPicklistState();
    const key = String(teamNum);
    if (pickedTeamsSet.has(key)) pickedTeamsSet.delete(key);
    else pickedTeamsSet.add(key);
    renderPicklist();
    await savePicklistState(snap);
  }
  async function clearPicklist() {
    const effRole = typeof getEffectiveRole === 'function' ? getEffectiveRole() : currentUserRole;
    if (!simMode && effRole !== 'admin' && effRole !== 'scouting_lead') return;
    if (pickedTeamsSet.size === 0) return;
    if (!confirm(`Clear all ${pickedTeamsSet.size} picked team(s) from the picklist?`)) return;
    const snap = snapshotPicklistState();
    pickedTeamsSet.clear();
    renderPicklist();
    await savePicklistState(snap);
  }
  async function editPicklistNote(teamNum, ev) {
    if (ev) ev.stopPropagation();
    const key = String(teamNum);
    const cur = picklistNotes[key] || '';
    const next = prompt(`Picklist note for Team ${key}:`, cur);
    if (next === null) return;
    const snap = snapshotPicklistState();
    if (next.trim()) picklistNotes[key] = next.trim();
    else delete picklistNotes[key];
    renderPicklist();
    await savePicklistState(snap);
  }
  async function togglePicklistDnpOverride(teamNum, isCurrentlyDnp, ev) {
    if (ev) ev.stopPropagation();
    const key = String(teamNum);
    const snap = snapshotPicklistState();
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
    await savePicklistState(snap);
  }
  function renderPicklist() {
    const offEl = document.getElementById('picklist-offense');
    const defEl = document.getElementById('picklist-defense');
    const dnpEl = document.getElementById('picklist-dnp');
    const statusEl = document.getElementById('picklist-status');
    if (!offEl || !defEl || !dnpEl) return;

    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    const oprData = tbaStatsCache[ev]?.oprs || {};
    const dprMap = oprData.dprs || {};
    const ccwmMap = oprData.ccwms || {};
    ensureTbaStats(ev, 'pl', () => renderPicklist());
    if (!teams.length) {
      renderPicklist._last = null;
      if (statusEl) statusEl.textContent = 'No teams loaded. Select an event in Event Manager.';
      offEl.innerHTML = defEl.innerHTML = dnpEl.innerHTML = '<span class="muted" style="font-size:0.84rem;">No teams.</span>';
      return;
    }

    const cfg = getActiveSeasonConfig();
    const gt = getGlobalTuning();
    const b = cfg.bindings || {};
    const ps = cfg.picklistSeasonal || {};
    const roleField = b.mainRoleField || '';
    const offRoleVal = b.offenseRoleValue || 'Shooting';
    const defRoleVal = b.defenseRoleValue || 'Defense/Ferry';
    const probField = b.problemsField || '';
    const probYes = b.problemsYesValue || 'Yes';
    const top16Cut = Math.max(1, Number(gt.top16Cutoff) || 16);
    const top32Cut = Math.max(1, Number(gt.top32Cutoff) || 32);
    const defCut = Number.isFinite(Number(ps.defScoreCutoff)) ? Number(ps.defScoreCutoff) : -5;
    const relBonusMax = Number.isFinite(Number(gt.reliabilityBonusMax)) ? Number(gt.reliabilityBonusMax) : 20;
    const dnpProbCut = Math.max(1, Number(gt.dnpProblemThreshold) || 2);
    const dnpRelCut = Number.isFinite(Number(gt.dnpReliabilityThreshold)) ? Number(gt.dnpReliabilityThreshold) : 65;
    const relRecentCount = Math.max(0, Number(gt.reliabilityRecentCount) || 4);
    const dw = gt.defaultWeights || { opr: 1, auto: 0, rel: 0 };

    const medDpr = getMedianEventDpr(ev);
    const rankedForTop32 = teams
      .map(t => {
        const oprVal = getTeamTbaOpr(ev, t.num);
        return { num: String(t.num), derivedVal: getTeamDerivedOpr(t.num, oprVal, ev) };
      })
      .filter(x =>x.derivedVal !== null && Number.isFinite(x.derivedVal))
      .sort((a, bRow) =>bRow.derivedVal - a.derivedVal || (Number(a.num) - Number(bRow.num)));
    const top32Set = rankedForTop32.length > top32Cut ? new Set(rankedForTop32.slice(0, top32Cut).map(x =>x.num)) : null;
    const top16Set = new Set(rankedForTop32.slice(0, top16Cut).map(x =>x.num));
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
    const dwOpr = Number.isFinite(Number(dw.opr)) ? Number(dw.opr) : 1;
    const dwAuto = Number.isFinite(Number(dw.auto)) ? Number(dw.auto) : 0;
    const dwRel = Number.isFinite(Number(dw.rel)) ? Number(dw.rel) : 0;
    const wOpr = safeWeight('pw-opr', dwOpr);
    const wAuto = safeWeight('pw-auto', dwAuto);
    const wRel = safeWeight('pw-rel', dwRel);
    const setWVal = (id, v) =>{ const el = document.getElementById(id); if (el) el.textContent = v.toFixed(1); };
    setWVal('pw-opr-val', wOpr); setWVal('pw-auto-val', wAuto); setWVal('pw-rel-val', wRel);
    const customWeightsActive = (Math.abs(wOpr - dwOpr) > 1e-6 || Math.abs(wAuto - dwAuto) > 1e-6 || Math.abs(wRel - dwRel) > 1e-6);

    const off = [], def = [], dnp = [];
    teams.forEach(t =>{
      const tm = getTeamOfficialMatches(t.num);
      let offCount = 0, defCount = 0, probCount = 0;
      tm.forEach(m =>{
        const d = normalizeDetails(m.details);
        if (roleField) {
          const rVal = String(readFieldVal(d, roleField) || '');
          if (matchesRoleList(rVal, defRoleVal)) defCount++;
          else if (matchesRoleList(rVal, offRoleVal)) offCount++;
        }
        if (probField && String(readFieldVal(d, probField) || '') === probYes) probCount++;
      });
      const sc = getTeamScoutStats(t.num);
      const split = getTeamDerivedSplit(t.num, ev);
      const activeTasks = getActiveRankedTasks(cfg);
      const taskVals = activeTasks.map(task => ({ id: task.id, label: task.label || task.id, value: getTeamTaskMax(t.num, task).label }));
      const rel = getTeamReliability(t.num);
      const oprVal = getTeamTbaOpr(ev, t.num);
      const dprVal = Number.isFinite(dprMap['frc' + t.num]) ? dprMap['frc' + t.num] : null;
      const defScore = getTeamDefenseScore(t.num, ev, medDpr);
      const ccwmVal = Number.isFinite(ccwmMap['frc' + t.num]) ? ccwmMap['frc' + t.num] : null;
      const derivedVal = getTeamDerivedOpr(t.num, oprVal, ev);
      const relBonus = rel !== null ? (rel / 100) * relBonusMax : 0;
      const hasAnyData = derivedVal !== null || split.auto !== null || rel !== null;
      const weightedScore = hasAnyData
        ? (derivedVal !== null ? derivedVal * wOpr : 0) + (split.auto !== null ? split.auto * wAuto : 0) + (relBonus * wRel)
        : -Infinity;
      const sortScore = customWeightsActive ? weightedScore : (derivedVal !== null ? derivedVal : -Infinity);
      const item = { num: t.num, name: t.name, scAvg: sc.avg, trend: sc.trend, trendDelta: sc.trendDelta, mcLabel: taskVals[0]?.value || '—', taskVals, rel, derivedVal, autoVal: split.auto, teleVal: split.tele, oprVal, dprVal, defScore, ccwmVal, probCount, sortScore, customScore: (customWeightsActive && hasAnyData) ? weightedScore : null };

      const tmSorted = [...tm].sort((a, bRow) => matchSortKey(a.match) - matchSortKey(bRow.match));
      const recentProbCount = probField
        ? tmSorted.slice(-relRecentCount).filter(m => String(readFieldVal(normalizeDetails(m.details), probField) || '') === probYes).length
        : 0;
      const isTop16 = top16Set.has(String(t.num));
      const goodDefMehOpr = defScore !== null && defScore <= defCut && (derivedVal === null || medDerivedOpr === null || derivedVal <= medDerivedOpr) && !isTop16;
      const isRoleDef = defCount >offCount;
      const isStatsDef = goodDefMehOpr && offCount <= defCount + 1;
      const isDefense = isRoleDef || isStatsDef;
      const dnpReasons = [];
      if (probField && (recentProbCount >= dnpProbCut || (rel !== null && rel < dnpRelCut))) dnpReasons.push('reliability');
      if (oprVal !== null && oprVal < 0 && defScore !== null && defScore > 0) dnpReasons.push('neg OPR + pos def');
      if (!isDefense && top32Set && !top32Set.has(String(t.num))) dnpReasons.push(`outside top ${top32Cut}`);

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
    const byDefScore = (a, b) => {
      if (a.defScore !== null && b.defScore !== null) {
        return a.defScore !== b.defScore ? (a.defScore - b.defScore) : byScore(a, b);
      }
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
      const trendHtml = formatTrendBadge(item.trend, item.trendDelta, false);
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
      return `<div${canNote ? ` onclick="togglePicklistTeam('${escHtml(item.num)}')"` : ''} style="${canNote ? 'cursor:pointer; ' : ''}background:var(--surface); border:1px solid var(--border); border-radius:6px; padding:0.5rem 0.65rem; ${isPicked ? 'opacity:0.45; text-decoration:line-through;' : ''}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
          <strong>#${idx + 1} Team ${escHtml(item.num)} — ${escHtml(item.name)}</strong>
          <div style="display:flex; gap:0.25rem; align-items:center; flex-wrap:wrap;">
            ${overrideBtn}
            ${canNote ? `<button class="btn btn-secondary btn-sm" style="padding:0.1rem 0.35rem; font-size:0.72rem;" onclick="editPicklistNote('${escHtml(item.num)}', event)" title="Add/edit note">Note</button>` : ''}
            ${isPicked ? '<span class="badge badge-warn">Picked</span>' : ''}
          </div>
        </div>
        <div class="muted" style="font-size:0.78rem; margin-top:0.2rem;">
          ${item.customScore !== null ? `Score: <strong>${f(item.customScore)}</strong> · ` : ''}Derived: <strong>${f(item.derivedVal)}</strong> · Auto: <strong>${f(item.autoVal)}</strong> · Teleop: <strong>${f(item.teleVal)}</strong> · Scout Avg: <strong>${f(item.scAvg)}</strong> · Trend: <strong>${trendHtml}</strong>${(item.taskVals || []).map(tv => ` · ${escHtml(tv.label)}: <strong>${escHtml(tv.value)}</strong>`).join('')}<br/>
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
    const dw = getGlobalTuning().defaultWeights || { opr: 1, auto: 0, rel: 0 };
    const defaults = {
      'pw-opr': String(dw.opr ?? 1),
      'pw-auto': String(dw.auto ?? 0),
      'pw-rel': String(dw.rel ?? 0)
    };
    Object.entries(defaults).forEach(([id, v]) =>{ const el = document.getElementById(id); if (el) el.value = v; });
    renderPicklist();
  }
  function exportPicklistCSV() {
    const last = renderPicklist._last;
    if (!last) { showGlobalError('Open Picklist first to export.'); return; }
    const ev = (document.getElementById('eventChooser')?.value || 'all').trim();
    const activeTasks = getActiveRankedTasks();
    const headers = ['Category', 'Rank', 'Team #', 'Name', 'Picked', 'Derived OPR', 'Scout Avg', ...activeTasks.map(t => `Max ${t.label || t.id}`), 'OPR', 'DPR', 'Defense Score', 'CCWM', 'Reliability', 'Problems', 'Note', 'DNP Override'];
    const csvRows = [];
    [['Offense', last.off], ['Defense', last.def], ['DNP', last.dnp]].forEach(([cat, arr]) => {
      arr.forEach((item, idx) => {
        const f = v => v !== null ? v.toFixed(1) : '';
        const ov = picklistOverrides[String(item.num)];
        const ovStr = ov ? `${ov.mode}: ${ov.reason}` : '';
        const relStr = item.rel !== null ? Math.round(item.rel) + '%' : '';
        const taskCols = activeTasks.map(t => {
          const hit = (item.taskVals || []).find(tv => tv.id === t.id);
          return hit ? hit.value : '—';
        });
        csvRows.push([cat, idx + 1, item.num, item.name, pickedTeamsSet.has(String(item.num)) ? 'Yes' : 'No', f(item.derivedVal), f(item.scAvg), ...taskCols, f(item.oprVal), f(item.dprVal), f(item.defScore), f(item.ccwmVal), relStr, item.probCount, picklistNotes[String(item.num)] || '', ovStr]);
      });
    });
    downloadCsv(headers, csvRows, `frc806_${ev}_picklist.csv`);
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
      <div style="overflow-x:auto; -webkit-overflow-scrolling:touch;">
      <table>
        <thead><tr><th>Time Slot</th><th>Red 1</th><th>Red 2</th><th>Red 3</th><th>Blue 1</th><th>Blue 2</th><th>Blue 3</th></tr></thead>
        <tbody>
          ${rows.map(r =>r.isBreak
            ? `<tr><td>${r.time}</td><td colspan="6" style="text-align:center;"><strong>Lunch Break</strong></td></tr>`
            : `<tr><td>${r.time}</td>${r.slots.map(s =>`<td>${makeSelect(s)}</td>`).join('')}</tr>`
          ).join('')}
        </tbody>
      </table>
      </div>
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
    const rowCounts = Object.create(null);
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

  function parseShiftRangeMins(timeStr) {
    const parts = String(timeStr || '').split(/[-–—]/).map(s => s.trim());
    if (parts.length < 2) return null;
    const start = parseTimeToMins(parts[0]);
    const end = parseTimeToMins(parts[1]);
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
      if (typeof syncMatchTeamFromTBA === 'function') syncMatchTeamFromTBA();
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
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const posNames = ['Red 1', 'Red 2', 'Red 3', 'Blue 1', 'Blue 2', 'Blue 3'];
    const currentRow = publishedAssignments.find(row => {
      const range = parseShiftRangeMins(row.time);
      return Boolean(range && nowMins >= range.start && nowMins < range.end);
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
    if (typeof syncMatchTeamFromTBA === 'function') syncMatchTeamFromTBA();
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

    const nextAssignments = [];
    const payloadRows = [];
    out.querySelectorAll('tbody tr').forEach(tr =>{
      const selects = tr.querySelectorAll('select.sched-cell-select');
      const time = tr.cells[0]?.textContent || '';
      if (selects.length === 6) {
        const slots = Array.from(selects).map(s => s.value);
        nextAssignments.push({ time, slots });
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
    if (!payloadRows.length) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = 'Generate a schedule before publishing.'; }
      return;
    }
    const publishedHtml = payloadRows.length
      ? `<div style="overflow-x:auto; -webkit-overflow-scrolling:touch;"><table style="width:100%; border-collapse:collapse; font-size:0.85rem;">
          <thead><tr style="border-bottom:1px solid var(--border); text-align:left;">
            <th style="padding:0.45rem;">Time</th>
            <th style="padding:0.45rem; color:var(--red);">Red 1</th>
            <th style="padding:0.45rem; color:var(--red);">Red 2</th>
            <th style="padding:0.45rem; color:var(--red);">Red 3</th>
            <th style="padding:0.45rem; color:var(--cyan);">Blue 1</th>
            <th style="padding:0.45rem; color:var(--cyan);">Blue 2</th>
            <th style="padding:0.45rem; color:var(--cyan);">Blue 3</th>
          </tr></thead>
          <tbody>${payloadRows.map(r => r.red1 === '__LUNCH_BREAK__'
            ? `<tr style="border-bottom:1px solid var(--border);"><td style="padding:0.45rem;">${escHtml(r.time_slot)}</td><td colspan="6" style="padding:0.45rem; text-align:center;"><strong>Lunch Break</strong></td></tr>`
            : `<tr style="border-bottom:1px solid var(--border);">
                <td style="padding:0.45rem;">${escHtml(r.time_slot)}</td>
                <td style="padding:0.45rem;"><strong>${escHtml(r.red1 || '—')}</strong></td>
                <td style="padding:0.45rem;"><strong>${escHtml(r.red2 || '—')}</strong></td>
                <td style="padding:0.45rem;"><strong>${escHtml(r.red3 || '—')}</strong></td>
                <td style="padding:0.45rem;"><strong>${escHtml(r.blue1 || '—')}</strong></td>
                <td style="padding:0.45rem;"><strong>${escHtml(r.blue2 || '—')}</strong></td>
                <td style="padding:0.45rem;"><strong>${escHtml(r.blue3 || '—')}</strong></td>
              </tr>`).join('')}</tbody>
        </table></div>`
      : '<p class="muted">No schedule published yet. An Admin or Scouting Lead can generate and publish one in Scouting Scheduler.</p>';
    msg.style.color = 'var(--muted)';
    msg.textContent = 'Publishing schedule...';
    try {
      await apiFetch('/api/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: payloadRows })
      });
      publishedAssignments = nextAssignments;
      rawScheduleRows = payloadRows;
      if (payloadRows.length) lsSetJson('frc806_cache_schedule', payloadRows);
      else lsRemove('frc806_cache_schedule');
      document.getElementById('published-schedule-container').innerHTML = publishedHtml;
      msg.style.color = 'var(--green)';
      msg.textContent = '✓ Schedule published to My Shifts tab!';
      if (typeof logAudit === 'function') logAudit('Published new Scout Shift Schedule');
      updateScoutAssignment();
    } catch (err) {
      msg.style.color = 'var(--red)';
      msg.textContent = '✗ Failed to publish schedule: ' + (err?.message || 'Error');
    }
  }

  async function deleteCurrentSchedule() {
    const msg = document.getElementById('sched-save-msg');
    const container = document.getElementById('published-schedule-container');
    const hasTable = Boolean(container?.querySelector('table'));
    if (!publishedAssignments.length && !rawScheduleRows.length && !hasTable) {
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
      rawScheduleRows = [];
      lsRemove('frc806_cache_schedule');
      if (container) {
        container.innerHTML = '<p class="muted">No schedule published yet. An Admin or Scouting Lead can generate and publish one in Scouting Scheduler.</p>';
      }
      if (msg) { msg.style.color = 'var(--green)'; msg.textContent = '✓ Published schedule deleted.'; }
      if (typeof updateScoutAssignment === 'function') updateScoutAssignment();
      if (typeof logAudit === 'function') logAudit('Deleted published Scout Shift Schedule');
    } catch (err) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = '✗ Failed to delete schedule: ' + (err?.message || 'Error'); }
    }
  }

// --- 3-Team Alliance Simulator (Derived OPR) ---
function findDuplicateTeams(teamNums) {
  const seen = new Set();
  const dups = new Set();
  teamNums.forEach(t => {
    const k = String(t || '').trim();
    if (!k) return;
    if (seen.has(k)) dups.add(k);
    else seen.add(k);
  });
  return Array.from(dups);
}
function runAllianceSim() {
  const ev = (document.getElementById('eventChooser')?.value || '').trim();
  const out = document.getElementById('sim-result');
  if (!out) return;
  let sum = 0, count = 0;
  const chosen = [];
  ['sim-t1', 'sim-t2', 'sim-t3'].forEach(id =>{
    const teamNum = document.getElementById(id)?.value || '';
    if (!teamNum) return;
    chosen.push(teamNum);
    const oprVal = getTeamTbaOpr(ev, teamNum);
    const d = getTeamDerivedOpr(teamNum, oprVal, ev);
    if (d !== null) { sum += d; count++; }
  });
  const dups = findDuplicateTeams(chosen);
  const dupBadge = dups.length ? ` <span class="badge badge-warn">Duplicate team: ${escHtml(dups.join(', '))}</span>` : '';
  out.innerHTML = count
    ? `Proj. Derived OPR: <strong>${sum.toFixed(1)}</strong>${count < 3 ? ` <span class="muted" style="font-size:0.82rem;">(${count}/3 teams with data)</span>` : ''}${dupBadge}`
    : `<span class="muted">Proj. Derived OPR: —</span>${dupBadge}`;
}
function runMatchSim() {
  const ev = (document.getElementById('eventChooser')?.value || '').trim();
  const out = document.getElementById('match-sim-result');
  if (!out) return;
  const allChosen = [];
  const sumFor = ids => {
    let sum = 0, count = 0;
    ids.forEach(id => {
      const t = document.getElementById(id)?.value || '';
      if (!t) return;
      allChosen.push(t);
      const oprVal = getTeamTbaOpr(ev, t);
      const d = getTeamDerivedOpr(t, oprVal, ev);
      if (d !== null) { sum += d; count++; }
    });
    return { sum, count };
  };
  const r = sumFor(['sim-r1', 'sim-r2', 'sim-r3']);
  const b = sumFor(['sim-b1', 'sim-b2', 'sim-b3']);
  const dups = findDuplicateTeams(allChosen);
  const dupBadge = dups.length ? ` <span class="badge badge-warn">Duplicate team: ${escHtml(dups.join(', '))}</span>` : '';
  if (!r.count && !b.count) {
    out.innerHTML = `<span class="muted">Proj. Winner: —</span>${dupBadge}`;
    return;
  }
  const partialTag = c => (c < 3 ? ` <span class="muted" style="font-size:0.78rem;">(${c}/3)</span>` : '');
  const winnerLabel = (r.count === b.count || (r.count === 3 && b.count === 3))
    ? ` → <strong>${Math.abs(r.sum - b.sum) < 1e-9 ? 'TIE' : (r.sum > b.sum ? 'RED' : 'BLUE')}</strong>`
    : ' <span class="badge badge-warn" title="Partial team data — winner suppressed">Partial</span>';
  out.innerHTML =
    `<span style="color:var(--red);"><strong>Red:</strong> ${r.sum.toFixed(1)}${partialTag(r.count)}</span> &nbsp;vs&nbsp; ` +
    `<span style="color:var(--cyan);"><strong>Blue:</strong> ${b.sum.toFixed(1)}${partialTag(b.count)}</span>${winnerLabel}${dupBadge}`;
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
  const entries = (window._lastPitAllianceTeams || []).slice(0, 3).map((t, i) => ({
    team: String(t),
    alliance: window._lastPitAllianceSide || 'Red',
    color: OVERLAY_PALETTE[i % OVERLAY_PALETTE.length],
    enabled: true
  }));
  drawMultiAutoOverlay(c, entries);
}

let pitDisplaySeq = 0;
async function refreshPitDisplay() {
  const mySeq = ++pitDisplaySeq;
  const mEl = document.getElementById('pd-match');
  const qEl = document.getElementById('pd-queue');
  const aEl = document.getElementById('pd-alliance');
  const pEl = document.getElementById('pd-partners');
  const oEl = document.getElementById('pd-opponents');
  const sEl = document.getElementById('pd-sync');
  const briefEl = document.getElementById('pd-alliance-brief');
  const rankBody = document.getElementById('pd-rankings-body');
  const setAllianceColor = color => {
    if (aEl) {
      aEl.style.color = color || 'var(--text)';
      const card = aEl.closest('.card');
      if (card) card.style.borderColor = color || 'var(--border)';
    }
  };
  const ev = (document.getElementById('eventChooser')?.value || '').trim();
  if (!ev) {
    window._lastPitAllianceTeams = [];
    if (mEl) mEl.textContent = '—';
    if (qEl) qEl.textContent = 'Est. Queue: —';
    if (aEl) aEl.textContent = '—';
    setAllianceColor('');
    if (pEl) pEl.textContent = 'Partners: —';
    if (oEl) oEl.textContent = '—';
    if (sEl) sEl.textContent = 'No active event selected';
    if (briefEl) briefEl.textContent = 'Select an active event to load next Team 806 match from Nexus.';
    if (rankBody) rankBody.textContent = 'Select an active event to load TBA rankings.';
    redrawPitOverlay();
    return;
  }
  if (!isStatsCacheFresh(tbaStatsCache[ev])) {
    if (!_tbaStatsFetchState.pd) _tbaStatsFetchState.pd = { fetching: false, attemptedEv: {} };
    const pdSt = _tbaStatsFetchState.pd;
    const pdCanTry = !pdSt.attemptedEv[ev] || (Date.now() - pdSt.attemptedEv[ev]) > 30000;
    if (!pdSt.fetching && pdCanTry && typeof loadTBAInsightsForTeam === 'function') {
      pdSt.fetching = true;
      pdSt.attemptedEv[ev] = Date.now();
      try { await loadTBAInsightsForTeam(false); } finally { pdSt.fetching = false; }
      if (mySeq !== pitDisplaySeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
    }
  }
  if (rankBody) {
    const rankMap = tbaStatsCache[ev]?.rankings || {};
    const ranked = teams.map(t => ({
      num: String(t.num),
      name: t.name || '',
      rp: Number.isFinite(rankMap['frc' + t.num]) ? rankMap['frc' + t.num] : null,
      opr: getTeamTbaOpr(ev, t.num)
    })).sort((a, b) => {
      if (a.rp !== b.rp) {
        if (a.rp === null) return 1;
        if (b.rp === null) return -1;
        return b.rp - a.rp;
      }
      if (a.opr !== b.opr) {
        if (a.opr === null) return 1;
        if (b.opr === null) return -1;
        return b.opr - a.opr;
      }
      return (Number(a.num) || 0) - (Number(b.num) || 0);
    });
    if (ranked.length) {
      rankBody.innerHTML = `<div style="overflow-x:auto;"><table><thead><tr><th>#</th><th>Team</th><th>RP</th><th>TBA OPR</th></tr></thead><tbody>${ranked.slice(0, 16).map((r, i) => `<tr style="${r.num === '806' ? 'background:rgba(56,189,248,0.14); font-weight:700;' : ''}"><td>${i + 1}</td><td>${escHtml(r.num)} — ${escHtml(r.name)}</td><td>${r.rp !== null ? (Number.isInteger(r.rp) ? r.rp : r.rp.toFixed(2)) : '—'}</td><td>${r.opr !== null ? r.opr.toFixed(1) : '—'}</td></tr>`).join('')}</tbody></table></div>`;
    } else {
      rankBody.textContent = 'No ranking data loaded yet.';
    }
  }
  try {
    const res = await fetch('/api/nexus?event=' + encodeURIComponent(ev), { credentials: 'same-origin', redirect: 'manual', cache: 'no-store' });
    if (mySeq !== pitDisplaySeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
    const nexus = await res.json().catch(() => null);
    if (mySeq !== pitDisplaySeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
    if (!res.ok) {
      const errDetail = nexus?.error || nexus?.Error || ('HTTP ' + res.status);
      throw new Error(errDetail);
    }
    const matches = Array.isArray(nexus?.matches) ? nexus.matches : [];
    const normTeams = arr => Array.isArray(arr) ? arr.map(stripFrc).filter(Boolean) : [];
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
      setAllianceColor(isRed ? 'var(--red)' : 'var(--cyan)');
      if (pEl) pEl.textContent = 'Partners: ' + allianceTeams.filter(t => t !== '806').join(', ');
      if (oEl) oEl.textContent = oppTeams.join(' • ');
      if (briefEl) {
        const activePdTasks = getActiveRankedTasks();
        const renderTeamBrief = t => {
          const sc = getTeamScoutAvg(t);
          const rel = getTeamReliability(t);
          const oprVal = getTeamTbaOpr(ev, t);
          const opr = oprVal !== null ? oprVal.toFixed(1) : '—';
          const endPart = activePdTasks.map(task => {
            const tmMax = getTeamTaskMax(t, task);
            return `\n            <span class="muted">${escHtml(task.label || task.id)}:</span> <strong>${escHtml(tmMax.label)}</strong> ·`;
          }).join('');
          return `<div style="background:var(--surface-2); padding:0.5rem 0.7rem; border-radius:6px; border:1px solid var(--border); font-size:0.84rem; cursor:pointer;" data-team="${escHtml(t)}" onclick="openTeamInInsights(this.dataset.team)">
            <strong>Team ${escHtml(t)}${t === '806' ? ' (Us)' : ''}</strong><br/>
            <span class="muted">Scout Avg:</span> <strong>${sc.avg !== null ? sc.avg.toFixed(1) : '—'}</strong> ·${endPart}
            <span class="muted">Rel:</span> <strong>${rel !== null ? Math.round(rel) + '%' : '—'}</strong> ·
            <span class="muted">OPR:</span> <strong>${opr}</strong>
          </div>`;
        };
        const legendHtml = allianceTeams.slice(0, 3).map((t, i) => {
          const cnt = (teamAutoHistory[String(t)] || []).length;
          return `<span style="display:inline-flex; align-items:center; gap:0.3rem;"><span style="width:10px; height:10px; border-radius:50%; background:${OVERLAY_PALETTE[i % OVERLAY_PALETTE.length]}; display:inline-block;"></span><strong>${escHtml(t)}</strong>${cnt ? ` (${cnt})` : ' (no path)'}</span>`;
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
      setAllianceColor('');
      if (pEl) pEl.textContent = 'Partners: —';
      if (oEl) oEl.textContent = '—';
      if (briefEl) briefEl.textContent = 'No upcoming Team 806 match in Nexus.';
      redrawPitOverlay();
    }
    if (sEl) sEl.textContent = 'Nexus Sync (' + ev + '): ' + new Date().toLocaleTimeString();
  } catch (err) {
    window._lastPitAllianceTeams = [];
    if (mEl) mEl.textContent = '—';
    if (qEl) qEl.textContent = 'Est. Queue: —';
    if (aEl) aEl.textContent = '—';
    setAllianceColor('');
    if (pEl) pEl.textContent = 'Partners: —';
    if (oEl) oEl.textContent = '—';
    if (briefEl) briefEl.textContent = 'Nexus unavailable: ' + (err?.message || 'Network error');
    if (sEl) sEl.textContent = 'Nexus unavailable for ' + ev + ' (' + (err?.message || 'error') + ')';
    redrawPitOverlay();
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
  let matchScheduleSeq = 0;
  async function renderMatchSchedule(forceRefresh) {
    const mySeq = ++matchScheduleSeq;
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
    const needTbaMatches = forceRefresh || !tbaMatchesCache[ev] || !meta.hasVideos || !isTbaCacheFresh(meta.matchesAt);
    const needStats = forceRefresh || !isStatsCacheFresh(tbaStatsCache[ev]);
    const needSbMatches = forceRefresh || !sbMatchesCache[ev] || !isTbaCacheFresh(meta.sbMatchesAt);

    if (needTbaMatches && statusEl) statusEl.textContent = 'Loading TBA match schedule...';
    const tasks = [];
    let tbaMatchesErr = null;
    if (needTbaMatches) {
      tasks.push(
        fetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=matches' + (forceRefresh ? '&fresh=1' : ''), { credentials: 'same-origin', ...(forceRefresh ? { cache: 'no-store' } : {}) })
          .then(async res => {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json().catch(() => null);
            if (mySeq !== matchScheduleSeq) return;
            tbaMatchesCache[ev] = Array.isArray(data) ? data : [];
            tbaCacheMeta[ev] = { ...(tbaCacheMeta[ev] || {}), matchesAt: Date.now(), hasVideos: true };
          })
          .catch(err => { tbaMatchesErr = err; })
      );
    }
    if (needStats && typeof loadTBAInsightsForTeam === 'function') {
      tasks.push(loadTBAInsightsForTeam(Boolean(forceRefresh), { skipMatches: needTbaMatches }).catch(() => {}));
    }
    if (needSbMatches) {
      tasks.push(
        fetch('/api/statbotics?event=' + encodeURIComponent(ev) + '&endpoint=matches' + (forceRefresh ? '&fresh=1' : ''), { credentials: 'same-origin', ...(forceRefresh ? { cache: 'no-store' } : {}) })
          .then(async sbRes => {
            if (!sbRes.ok || mySeq !== matchScheduleSeq) return;
            const sbList = await sbRes.json().catch(() => null);
            if (mySeq !== matchScheduleSeq) return;
            const sbMap = {};
            if (Array.isArray(sbList)) sbList.forEach(sm => { if (sm?.key) sbMap[sm.key] = sm; });
            sbMatchesCache[ev] = sbMap;
            tbaCacheMeta[ev] = { ...(tbaCacheMeta[ev] || {}), sbMatchesAt: Date.now() };
          })
          .catch(() => {})
      );
    }
    if (tasks.length) await Promise.all(tasks);
    if (mySeq !== matchScheduleSeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
    if (tbaMatchesErr) {
      if (statusEl) statusEl.textContent = 'Failed to load TBA schedule: ' + tbaMatchesErr.message;
      tbody.innerHTML = `<tr><td colspan="5" style="color:var(--red);">Failed to load TBA schedule: ${escHtml(tbaMatchesErr.message)}</td></tr>`;
      return;
    }

    const only806 = document.getElementById('schedule-only-806')?.checked !== false;
    const matches = [...(tbaMatchesCache[ev] || [])].filter(m =>{
      if (!only806) return true;
      const rKeys = m.alliances?.red?.team_keys || [];
      const bKeys = m.alliances?.blue?.team_keys || [];
      return rKeys.includes('frc806') || bKeys.includes('frc806');
    });
    matches.sort(compareTbaMatches);

    if (!matches.length) {
      const scope = only806 ? 'Team 806 ' : '';
      if (statusEl) statusEl.textContent = `No ${scope}TBA matches published yet for ${ev}.`;
      tbody.innerHTML = `<tr><td colspan="5" class="muted">No ${scope}matches scheduled yet.</td></tr>`;
      renderMatchAutoOverlay();
      return;
    }

    const medDpr = getMedianEventDpr(ev);
    const fmtTeams = keys => (keys || []).map(k => {
      const n = stripFrc(k);
      if (!n) return '';
      return n === '806' ? '<strong>806</strong>' : escHtml(n);
    }).filter(Boolean).join(', ');
    const projWithDef = (ownKeys, oppKeys) => {
      let sum = 0, oprCount = 0;
      (ownKeys || []).forEach(k => {
        const tn = stripFrc(k);
        const opr = tn ? getTeamTbaOpr(ev, tn) : null;
        if (opr !== null) { sum += opr; oprCount++; }
      });
      if (oprCount > 0) {
        (oppKeys || []).forEach(k => {
          const tn = stripFrc(k);
          const defAdj = tn ? getTeamDefenseScore(tn, ev, medDpr) : null;
          if (defAdj !== null && defAdj < 0) sum += defAdj;
        });
      }
      return oprCount > 0 ? { val: Math.max(0, sum), count: oprCount, total: (ownKeys || []).length || 3 } : null;
    };
    const wlTag = (us, them) => {
      if (us === them) return ' <span class="badge badge-warn">Tie</span>';
      return us > them
        ? ' <span class="badge badge-ok">Win</span>'
        : ' <span class="badge" style="background:rgba(239,68,68,0.15); color:var(--red); border:1px solid rgba(239,68,68,0.3);">Loss</span>';
    };
    const scoutedPosByMatch = new Map();
    matchEntries.forEach(e => {
      const norm = normalizeMatchLabel(e.match);
      if (!norm) return;
      if (!scoutedPosByMatch.has(norm)) scoutedPosByMatch.set(norm, new Set());
      const posKey = String(e.pos || '').trim().toUpperCase() || ('TEAM:' + String(e.team || '').trim());
      scoutedPosByMatch.get(norm).add(posKey);
    });

    if (statusEl) statusEl.textContent = `${matches.length}${only806 ? ' Team 806' : ''} match(es) · Event: ${ev}`;
    tbody.innerHTML = matches.map(m => {
      const lbl = formatTbaMatchLabel(m);
      const rKeys = m.alliances?.red?.team_keys || [];
      const bKeys = m.alliances?.blue?.team_keys || [];
      const isRed806 = rKeys.includes('frc806');
      const isBlue806 = bKeys.includes('frc806');
      const has806 = isRed806 || isBlue806;
      const rProj = projWithDef(rKeys, bKeys);
      const bProj = projWithDef(bKeys, rKeys);
      const rAct = m.alliances?.red?.score;
      const bAct = m.alliances?.blue?.score;
      const hasAct = Number.isFinite(rAct) && rAct >= 0 && Number.isFinite(bAct) && bAct >= 0;
      const actWL = (hasAct && has806) ? wlTag(isRed806 ? rAct : bAct, isRed806 ? bAct : rAct) : '';
      const actHtml = hasAct
        ? `<span style="color:var(--red); ${rAct >= bAct ? 'font-weight:700;' : ''}">${rAct}</span> - <span style="color:var(--cyan); ${bAct >= rAct ? 'font-weight:700;' : ''}">${bAct}</span>${actWL}`
        : '<span class="muted">—</span>';
      const sbMatch = sbMatchesCache[ev]?.[m.key];
      const rawP = sbMatch?.pred?.red_win_prob;
      const rawRedProb = (typeof rawP === 'number' && Number.isFinite(rawP) && rawP >= 0 && rawP <= 1) ? rawP : null;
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
      const fmtProj = (rP, bP, withSb) => {
        const badge = withSb ? sbBadge : '';
        if (!rP || !bP) return badge || '<span class="muted">—</span>';
        const isPartial = rP.count < rP.total || bP.count < bP.total;
        const partialNote = isPartial ? ` <span class="badge badge-warn" title="Partial OPR data (R ${rP.count}/${rP.total}, B ${bP.count}/${bP.total})">R${rP.count}/B${bP.count}</span>` : '';
        const wl = (!isPartial && has806) ? wlTag(isRed806 ? rP.val : bP.val, isRed806 ? bP.val : rP.val) : '';
        return `<span style="color:var(--red);">${rP.val.toFixed(0)}</span> - <span style="color:var(--cyan);">${bP.val.toFixed(0)}</span>${wl}${partialNote}${badge}`;
      };
      const scoutedCount = scoutedPosByMatch.get(normalizeMatchLabel(lbl))?.size || 0;
      const scoutAlert = hasAct
        ? (scoutedCount < 6
          ? ` <span class="badge badge-warn" title="Missing scouted robots (${scoutedCount}/6)">${scoutedCount}/6</span>`
          : ` <span class="badge badge-ok" title="All 6 robots scouted">✓ 6/6</span>`)
        : '';
      const vInfo = getMatchVideoInfo(m, ev);
      const linkLbl = vInfo.isVideo ? '▶' : 'TBA';
      const matchLink = vInfo.url
        ? `<a href="${escHtml(vInfo.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="color:var(--accent); font-weight:700; text-decoration:none;" title="${vInfo.isVideo ? 'Open match video on YouTube' : 'Open match page on TBA'}">${escHtml(lbl)} ${linkLbl}</a>`
        : `<strong>${escHtml(lbl)}</strong>`;
      return `<tr style="cursor:pointer;" onclick="selectMatchForOverlay('${escHtml(m.key || lbl)}')" title="Click to preview auto paths in overlay">
        <td>${matchLink}${scoutAlert}</td>
        <td style="${isRed806 ? 'background:rgba(239,68,68,0.14); border-radius:4px;' : ''}">${fmtTeams(rKeys)}</td>
        <td style="${isBlue806 ? 'background:rgba(56,189,248,0.14); border-radius:4px;' : ''}">${fmtTeams(bKeys)}</td>
        <td>${fmtProj(rProj, bProj, true)}</td>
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
      strokes.forEach(item => {
        const rawPts = Array.isArray(item) ? item : item?.pts;
        const side = Array.isArray(item) ? null : item?.side;
        const pts = sanitizeStrokePts(rawPts);
        if (!pts.length) return;
        const flip180 = Boolean(targetSide && side && side !== targetSide);
        if (!startPt) { startPt = pts[0]; startFlip = flip180; }
        drawStrokeList(ctx, [pts], w, h, { flip180, color, lineWidth: 3, dotRadius: 4 });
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
    const sorted = [...rawMatches].sort(compareTbaMatches);
    if (!sorted.length) {
      sel.innerHTML = '<option value="">No matches loaded</option>';
      legendEl.innerHTML = '<span class="muted">Select an active event with TBA matches to preview alliance auto paths.</span>';
      drawMultiAutoOverlay(canvas, []);
      return;
    }
    const prevVal = forceMatchKey || sel.value;
    sel.innerHTML = sorted.map(m =>{
      const k = m.key || formatTbaMatchLabel(m);
      const rNums = (m.alliances?.red?.team_keys || []).map(stripFrc).filter(Boolean);
      const bNums = (m.alliances?.blue?.team_keys || []).map(stripFrc).filter(Boolean);
      return `<option value="${escHtml(k)}">${escHtml(formatTbaMatchLabel(m))} — ${escHtml(rNums.join('/'))} vs ${escHtml(bNums.join('/'))}</option>`;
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
    const rTeams = (match?.alliances?.red?.team_keys || []).map(stripFrc).filter(Boolean).slice(0, 3);
    const bTeams = (match?.alliances?.blue?.team_keys || []).map(stripFrc).filter(Boolean).slice(0, 3);
    let side = sideSel ? sideSel.value : 'red';
    const matchChanged = Boolean(forceMatchKey) || sel.dataset.lastAutoMatchKey !== sel.value;
    if (matchChanged && sideSel) {
      if (bTeams.includes('806')) { side = 'blue'; sideSel.value = 'blue'; }
      else if (rTeams.includes('806')) { side = 'red'; sideSel.value = 'red'; }
      sel.dataset.lastAutoMatchKey = sel.value;
    }

    const entries = [];
    const redPal = ['#ef4444', '#f97316', '#facc15'];
    const bluePal = ['#38bdf8', '#22c55e', '#a855f7'];
    if (side === 'red') {
      rTeams.forEach((t, i) => entries.push({ team: t, alliance: 'Red', color: OVERLAY_PALETTE[i % 3], enabled: !matchOverlayHiddenTeams.has(String(t)) }));
    } else if (side === 'blue') {
      bTeams.forEach((t, i) => entries.push({ team: t, alliance: 'Blue', color: OVERLAY_PALETTE[i % 3], enabled: !matchOverlayHiddenTeams.has(String(t)) }));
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
    strokes.forEach(item => {
      const rawPts = Array.isArray(item) ? item : item?.pts;
      const side = Array.isArray(item) ? null : item?.side;
      drawStrokeList(ctx, [rawPts], c.width, c.height, {
        flip180: side === 'blue',
        color: 'rgba(249,115,22,0.85)',
        lineWidth: 3.5,
        dotRadius: 4.5
      });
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
      const data = await apiFetch('/api/tba?event=' + encodeURIComponent(key), { silent: true });
      if (!data || typeof data !== 'object' || data.Error) throw new Error(data?.Error || 'Invalid event');
      const tList = await apiFetch('/api/tba?event=' + encodeURIComponent(key) + '&endpoint=teams/simple', { silent: true });
      if (!Array.isArray(tList) || !tList.some(t => t && toFiniteNonNeg(t.team_number) === 806)) {
        msg.style.color = 'var(--red)';
        msg.textContent = 'Event "' + key + '" does not include Team 806.';
        return;
      }
      const cleanTeams = tList
        .filter(t => t && toFiniteNonNeg(t.team_number) > 0)
        .sort((a, b) => toFiniteNonNeg(a.team_number) - toFiniteNonNeg(b.team_number))
        .map(t => {
          const num = String(toFiniteNonNeg(t.team_number));
          return { num, name: t.nickname || t.name || ('Team ' + num) };
        });
      lsSetJson('frc806_cache_teams_' + key, cleanTeams);
      const sel = document.getElementById('eventChooser');
      if (![...sel.options].some(o => o.value === key)) {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = key + (data.name ? ' (' + data.name + ')' : '');
        sel.appendChild(opt);
      }
      sel.value = key;
      input.value = '';
      await onEventChange(false, cleanTeams);
      msg.style.color = 'var(--green)';
      msg.textContent = '✓ Added and activated event "' + key + '".';
    } catch (err) {
      msg.style.color = 'var(--red)';
      msg.textContent = 'Failed to add event "' + key + '": ' + (err?.message || 'TBA error');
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
    const isLocked = Array.from(lockedEventsSet).some(k => String(k).toLowerCase() === ev.toLowerCase());
    if (isLocked) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = `Event "${ev}" is archived/locked (read-only). Unlock it before deleting.`; }
      return;
    }
    if (!confirm('Permanently delete event "' + ev + '" and ALL of its Match Scouting and Pit Scouting data from D1?')) return;
    try {
      await apiFetch('/api/reset?event=' + encodeURIComponent(ev), { method: 'DELETE' });
      const opt = [...sel.options].find(o =>o.value === ev);
      if (opt) opt.remove();
      sel.value = '';
      if (typeof tbaStatsCache !== 'undefined') delete tbaStatsCache[ev];
      if (typeof tbaCacheMeta !== 'undefined') delete tbaCacheMeta[ev];
      if (typeof tbaMatchesCache !== 'undefined') delete tbaMatchesCache[ev];
      if (typeof sbMatchesCache !== 'undefined') delete sbMatchesCache[ev];
      if (typeof tbaAlliancesCache !== 'undefined') delete tbaAlliancesCache[ev];
      lsRemove('frc806_cache_scout_' + ev);
      lsRemove('frc806_cache_pit_' + ev);
      lsRemove('frc806_cache_teams_' + ev);
      lsRemove('frc806_cache_picklist_' + ev);
      lsRemove('frc806_cache_matches_' + ev);
      if (typeof getOfflineQueue === 'function' && typeof saveOfflineQueue === 'function') {
        const lowerEv = ev.toLowerCase();
        const filteredQ = getOfflineQueue().filter(item => String(item?.body?.event_key || '').trim().toLowerCase() !== lowerEv);
        saveOfflineQueue(filteredQ);
      }
      if (typeof _scoutingEtags === 'object' && _scoutingEtags) {
        if (_scoutingEtags.scout) delete _scoutingEtags.scout[ev];
        if (_scoutingEtags.pit) delete _scoutingEtags.pit[ev];
      }
      if (typeof resetPicklistState === 'function') resetPicklistState();
      await onEventChange();
      if (typeof logAudit === 'function') logAudit('Deleted event ' + ev);
      if (msg) {
        msg.style.color = 'var(--green)';
        msg.textContent = '✓ Deleted event "' + ev + '" and its D1 scouting data.';
      }
    } catch (err) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = '' + err.message; }
    }
  }
  let eventChangeSeq = 0;
  async function onEventChange(skipSave, preloadedTeams) {
    const myEventSeq = ++eventChangeSeq;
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
    if (overlaySel) { delete overlaySel.dataset.lastAutoMatchKey; overlaySel.value = ''; }
    renderLeaderboard._lastRows = [];
    renderPicklist._last = null;
    resetTbaStatsAttempt(ev);
    if (ev && typeof _tbaLookupAttemptedAt === 'object') delete _tbaLookupAttemptedAt[ev];

    if (typeof resetPicklistState === 'function') resetPicklistState();

    if (!skipSave && sel) {
      const events = [...sel.options].filter(o =>o.value).map(o =>({ key: o.value, label: o.textContent }));
      try {
        await apiFetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active_event: ev, events })
        });
      } catch (_) {}
      if (myEventSeq !== eventChangeSeq) return;
    }

    if (typeof tbaMatchLookup === 'object') {
      Object.keys(tbaMatchLookup).forEach(k =>delete tbaMatchLookup[k]);
    }
    if (ev && typeof hydrateTbaMatchLookupFromCache === 'function') {
      hydrateTbaMatchLookupFromCache(ev);
    }
    if (typeof syncMatchTeamFromTBA === 'function') syncMatchTeamFromTBA();
    if (ev) {
      if (!isOffline && typeof fetchTbaMatchesCached === 'function') {
        fetchTbaMatchesCached(ev).then(() => {
          if (myEventSeq === eventChangeSeq && typeof syncMatchTeamFromTBA === 'function') syncMatchTeamFromTBA();
        }).catch(() => {});
      }
      let loadedTeams = false;
      let tbaErrMsg = '';
      let tbaNetworkErr = false;
      if (Array.isArray(preloadedTeams)) {
        teams.length = 0;
        teams.push(...preloadedTeams);
        loadedTeams = true;
        if (typeof renderTeams === 'function') renderTeams();
      } else try {
        const tList = await apiFetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=teams/simple', { silent: true });
        if (myEventSeq !== eventChangeSeq) return;
        if (!Array.isArray(tList)) {
          throw new Error('Unexpected response format from TBA teams/simple.');
        }
        teams.length = 0;
        tList
          .filter(t => t && toFiniteNonNeg(t.team_number) > 0)
          .sort((a, b) => toFiniteNonNeg(a.team_number) - toFiniteNonNeg(b.team_number))
          .forEach(t => {
            const num = String(toFiniteNonNeg(t.team_number));
            teams.push({ num, name: t.nickname || t.name || ('Team ' + num) });
          });
        lsSetJson('frc806_cache_teams_' + ev, teams);
        loadedTeams = true;
        if (typeof renderTeams === 'function') renderTeams();
      } catch (err) {
        if (myEventSeq !== eventChangeSeq) return;
        tbaNetworkErr = Boolean(err?.isNetworkError);
        tbaErrMsg = err?.message || 'Failed to reach TBA.';
      }
      if (myEventSeq !== eventChangeSeq) return;
      if (!loadedTeams) {
        const cachedTeams = lsGetJson('frc806_cache_teams_' + ev, null);
        if (Array.isArray(cachedTeams) && cachedTeams.length) {
          teams.length = 0;
          teams.push(...cachedTeams);
          if (typeof renderTeams === 'function') renderTeams();
          if (!tbaNetworkErr) {
            showGlobalError(`Failed to load TBA teams for ${ev} (${tbaErrMsg}). Showing cached team list.`);
          }
        } else {
          teams.length = 0;
          if (typeof renderTeams === 'function') renderTeams();
          if (!tbaNetworkErr) {
            showGlobalError(`Failed to load TBA teams for ${ev} (${tbaErrMsg}). No cached teams available.`);
          }
        }
      }
    } else {
      teams.length = 0;
      if (typeof renderTeams === 'function') renderTeams();
    }

    if (typeof loadD1ScoutingData === 'function') await loadD1ScoutingData(ev);
    if (myEventSeq !== eventChangeSeq) return;
    if (!skipSave && typeof logAudit === 'function') logAudit('Switched active TBA event to ' + (ev || 'none'));
    if (isViewActive('pitdisplay') && typeof refreshPitDisplay === 'function') refreshPitDisplay();
    if (typeof updateLockEventBtn === 'function') updateLockEventBtn(ev);
    if (isViewActive('picklist') && typeof loadPicklist === 'function') loadPicklist();
  }

  async function downloadBackupJSON() {
    const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
    const msgEl = document.getElementById('backup-msg');
    if (simMode) {
      const msg = 'Exit Simulation Mode before downloading a backup. Simulated data cannot be backed up.';
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = msg; }
      if (typeof showGlobalError === 'function') showGlobalError(msg);
      return;
    }
    const inc = id => document.getElementById(id)?.checked !== false;
    const data = { activeEvent, exportedAt: new Date().toISOString() };
    const included = [];
    const warnings = [];
    if (inc('bk-events')) {
      const evSel = document.getElementById('eventChooser');
      data.events = evSel ? [...evSel.options].filter(o => o.value).map(o => ({ key: o.value, label: o.textContent || o.value })) : [];
      data.lockedEvents = [...lockedEventsSet];
      included.push('Events & Locks');
    }
    if (inc('bk-teams')) { data.teams = teams; included.push('Teams'); }
    if (inc('bk-match')) { data.matchEntries = matchEntries; included.push('Match Entries'); }
    if (inc('bk-pit')) { data.pitEntries = pitEntries; included.push('Pit Reports'); }
    if (inc('bk-forms')) { data.scoutingMetrics = scoutingMetrics; included.push('Scouting Forms'); }
    if (inc('bk-lb')) { data.leaderboardColOrder = leaderboardColOrder; included.push('Leaderboard Order'); }
    if (inc('bk-sched')) {
      data.publishedAssignments = publishedAssignments;
      if (Array.isArray(rawScheduleRows) && rawScheduleRows.length) data.rawScheduleRows = rawScheduleRows;
      included.push('Schedule');
    }
    if (inc('bk-picklist')) {
      if (activeEvent) {
        try {
          const plRes = await apiFetch('/api/picklist?event=' + encodeURIComponent(activeEvent), { silent: true });
          const pickedArr = Array.isArray(plRes?.picked) ? plRes.picked.map(String) : [...pickedTeamsSet];
          const notesObj = (plRes?.notes && typeof plRes.notes === 'object' && !Array.isArray(plRes.notes)) ? plRes.notes : picklistNotes;
          const overridesObj = (plRes?.overrides && typeof plRes.overrides === 'object' && !Array.isArray(plRes.overrides)) ? plRes.overrides : picklistOverrides;
          data.picklist = { picked: pickedArr, notes: notesObj, overrides: overridesObj };
          included.push('Picklist');
        } catch (err) {
          data.picklist = { picked: [...pickedTeamsSet], notes: picklistNotes, overrides: picklistOverrides };
          included.push('Picklist (local)');
          warnings.push('Picklist fetch failed: ' + (err?.message || 'Error'));
        }
      } else {
        data.picklist = { picked: [...pickedTeamsSet], notes: picklistNotes, overrides: picklistOverrides };
        included.push('Picklist');
      }
    }
    if (inc('bk-season')) {
      data.seasonConfig = { activeSeason: activeSeasonKey, seasonConfigs, globalTuning };
      included.push('Season Config');
    }
    if (inc('bk-theme')) {
      let color = '#ffffff', mode = 'dark';
      try {
        color = localStorage.getItem('frc806_theme_color') || '#ffffff';
        mode = localStorage.getItem('frc806_theme_mode') || 'dark';
      } catch (_) {}
      data.theme = { color, mode };
      included.push('Theme');
    }
    if (inc('bk-users')) {
      try {
        const uRes = await apiFetch('/api/users', { silent: true });
        if (Array.isArray(uRes?.users)) {
          data.users = uRes.users;
          included.push('Users');
        }
      } catch (err) {
        warnings.push('Users skipped: ' + (err?.message || 'Error'));
      }
    }
    if (inc('bk-audit')) {
      try {
        const aRes = await apiFetch('/api/audit', { silent: true });
        if (Array.isArray(aRes?.results)) {
          data.auditLog = aRes.results;
          included.push('Audit Log');
        }
      } catch (_) {
        data.auditLog = [...auditLog];
        included.push('Audit Log (local)');
      }
    }
    if (!included.length) {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'Select at least one item to back up.'; }
      return;
    }
    downloadBlob(JSON.stringify(data, null, 2), `frc806_${activeEvent || 'backup'}_${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    if (msgEl) {
      msgEl.style.color = warnings.length ? 'var(--yellow)' : 'var(--green)';
      msgEl.textContent = `✓ Downloaded backup (${included.join(', ')})` + (warnings.length ? ` — ${warnings.join('; ')}.` : '.');
    }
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
    r.onerror = () => {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'Failed to read backup file.'; }
      input.value = '';
    };
    r.onload = async e => {
      try {
        const d = JSON.parse(e.target.result);
        if (!d || typeof d !== 'object' || Array.isArray(d)) {
          throw new Error('Backup JSON must be an object.');
        }
        const evChooser = document.getElementById('eventChooser');
        const currentEv = (evChooser?.value || '').trim();
        const ev = String(d.activeEvent || currentEv || '').trim();
        const hasEvents = Array.isArray(d.events) && d.events.length > 0;
        const hasLocks = Array.isArray(d.lockedEvents);
        const hasTheme = Boolean(d.theme && typeof d.theme === 'object' && !Array.isArray(d.theme) && (d.theme.color || d.theme.mode));
        const hasUsers = Array.isArray(d.users) && d.users.length > 0;
        const hasAudit = Array.isArray(d.auditLog) && d.auditLog.length > 0;
        const hasMatchOrPit = (Array.isArray(d.matchEntries) && d.matchEntries.length > 0) || (Array.isArray(d.pitEntries) && d.pitEntries.length > 0);
        const hasSched = (Array.isArray(d.rawScheduleRows) && d.rawScheduleRows.length > 0) || (Array.isArray(d.publishedAssignments) && d.publishedAssignments.length > 0);
        const hasPicklist = Boolean(d.picklist && typeof d.picklist === 'object' && !Array.isArray(d.picklist) && (Array.isArray(d.picklist.picked) || (d.picklist.notes && typeof d.picklist.notes === 'object') || (d.picklist.overrides && typeof d.picklist.overrides === 'object')));
        const hasSeasonConfig = Boolean(d.seasonConfig && typeof d.seasonConfig === 'object' && !Array.isArray(d.seasonConfig));
        const found = [];
        if (hasEvents) found.push(`Events (${d.events.length})`);
        if (hasLocks) found.push(`Locks (${d.lockedEvents.length})`);
        if (hasSeasonConfig) found.push('Season Config');
        if (Array.isArray(d.teams) && d.teams.length) found.push(`Teams (${d.teams.length})`);
        if (Array.isArray(d.matchEntries)) found.push(`Match Entries (${d.matchEntries.length})`);
        if (Array.isArray(d.pitEntries)) found.push(`Pit Reports (${d.pitEntries.length})`);
        if (Array.isArray(d.scoutingMetrics) && d.scoutingMetrics.length) found.push('Scouting Forms');
        if (Array.isArray(d.leaderboardColOrder) && d.leaderboardColOrder.length) found.push('Leaderboard Order');
        if (hasSched) found.push('Schedule');
        if (hasPicklist) found.push('Picklist');
        if (hasTheme) found.push('Theme');
        if (hasUsers) found.push(`Users (${d.users.length})`);
        if (hasAudit) found.push(`Audit Archive (${d.auditLog.length})`);
        if (!found.length) {
          if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'No recognizable backup sections found in this file.'; }
          return;
        }
        if ((hasMatchOrPit || hasPicklist) && !ev) {
          if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'Select an active event in Event Manager before restoring match, pit, or picklist data.'; }
          return;
        }
        if (!confirm(`Restore [${found.join(', ')}]${ev ? ' for event ' + ev : ''} into D1?`)) return;
        if (msgEl) { msgEl.style.color = 'var(--muted)'; msgEl.textContent = 'Restoring to D1...'; }
        const sectionErrors = [];
        const notesParts = [];
        if (hasEvents) {
          const validEvents = d.events.filter(x => x && typeof x.key === 'string' && x.key.trim()).map(x => ({ key: x.key.trim(), label: String(x.label || x.name || x.key).trim() }));
          if (validEvents.length) {
            try {
              const payload = { events: validEvents };
              if (ev) payload.active_event = ev;
              await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), silent: true });
              if (evChooser) {
                evChooser.innerHTML = '<option value="">-- No Event Selected --</option>';
                validEvents.forEach(item => {
                  const opt = document.createElement('option');
                  opt.value = item.key;
                  opt.textContent = item.label;
                  evChooser.appendChild(opt);
                });
              }
            } catch (err) {
              sectionErrors.push('Events: ' + (err?.message || 'Error'));
            }
          }
        }
        if (ev && evChooser) {
          if (![...evChooser.options].some(o => o.value === ev)) {
            const opt = document.createElement('option');
            opt.value = ev;
            opt.textContent = ev;
            evChooser.appendChild(opt);
          }
          evChooser.value = ev;
          if (ev !== currentEv) {
            try { localStorage.setItem('frc806_active_event', ev); } catch (_) {}
          }
        }
        if (hasTheme) {
          const themePayload = {};
          if (typeof d.theme.color === 'string' && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(d.theme.color.trim())) themePayload.theme_color = d.theme.color.trim();
          if (d.theme.mode === 'light' || d.theme.mode === 'dark') themePayload.theme_mode = d.theme.mode;
          if (Object.keys(themePayload).length) {
            try {
              await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(themePayload), silent: true });
              if (themePayload.theme_color && typeof updateTheme === 'function') updateTheme(themePayload.theme_color, true);
              if (themePayload.theme_mode && typeof toggleThemeMode === 'function') toggleThemeMode(themePayload.theme_mode, true);
            } catch (err) {
              sectionErrors.push('Theme: ' + (err?.message || 'Error'));
            }
          }
        }
        if (hasUsers) {
          const validUsers = d.users.filter(u => u && typeof u.email === 'string' && u.email.trim()).map(u => ({
            email: u.email.trim().toLowerCase(),
            name: String(u.name || '').trim() || u.email.trim().split('@')[0],
            role: ['scout', 'scouting_lead', 'admin'].includes(u.role) ? u.role : 'scout'
          }));
          if (validUsers.length) {
            try {
              await apiFetch('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ users: validUsers }), silent: true });
              if (typeof loadAdminUsers === 'function') await loadAdminUsers();
            } catch (err) {
              sectionErrors.push('Users: ' + (err?.message || 'Error'));
            }
          }
        }
        if (Array.isArray(d.teams) && d.teams.length) {
          const validTeams = d.teams.filter(t => t && toFiniteNonNeg(t.num) > 0).map(t => ({ num: String(t.num).trim(), name: String(t.name || ('Team ' + t.num)) }));
          if (validTeams.length) {
            teams.length = 0;
            teams.push(...validTeams);
            renderTeams();
          }
        }
        if (Array.isArray(d.scoutingMetrics) && d.scoutingMetrics.length) {
          const validMetrics = d.scoutingMetrics.filter(m => m && typeof m === 'object' && m.name && m.target && m.type);
          if (validMetrics.length) {
            try {
              const mRes = await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scouting_metrics: validMetrics, scouting_metrics_updated_at: new Date().toISOString() }), silent: true });
              if (Number.isFinite(Number(mRes?.form_version)) && Number(mRes.form_version) >= 1) {
                currentFormVersion = Math.floor(Number(mRes.form_version));
              }
              scoutingMetrics.length = 0;
              scoutingMetrics.push(...validMetrics);
              renderScoutingMetrics();
            } catch (err) {
              sectionErrors.push('Forms: ' + (err?.message || 'Error'));
            }
          }
        }
        if (d.seasonConfig && typeof d.seasonConfig === 'object' && !Array.isArray(d.seasonConfig)) {
          const prevSeasonConfigs = deepClone(seasonConfigs);
          const prevActiveSeasonKey = activeSeasonKey;
          const prevGlobalTuning = deepClone(globalTuning);
          try {
            const scObj = d.seasonConfig;
            if (scObj.seasonConfigs && typeof scObj.seasonConfigs === 'object' && !Array.isArray(scObj.seasonConfigs) && Object.keys(scObj.seasonConfigs).length) {
              const nextCfgs = {};
              Object.entries(scObj.seasonConfigs).forEach(([k, v]) => {
                if (typeof k === 'string' && k.trim() && !['__proto__', 'constructor', 'prototype'].includes(k.trim())) {
                  nextCfgs[k.trim()] = mergeSeasonConfig(v);
                }
              });
              if (Object.keys(nextCfgs).length) seasonConfigs = nextCfgs;
            }
            if (typeof scObj.activeSeason === 'string' && seasonConfigs[scObj.activeSeason.trim()]) {
              activeSeasonKey = scObj.activeSeason.trim();
            } else if (!seasonConfigs[activeSeasonKey]) {
              activeSeasonKey = Object.keys(seasonConfigs)[0] || '2026';
            }
            if (scObj.globalTuning && typeof scObj.globalTuning === 'object' && !Array.isArray(scObj.globalTuning)) {
              globalTuning = mergeGlobalTuning(scObj.globalTuning);
            }
            await apiFetch('/api/settings', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ active_season: activeSeasonKey, season_configs: seasonConfigs, global_tuning: globalTuning }),
              silent: true
            });
            persistSeasonCache();
            if (typeof markSeasonConfigDirty === 'function') markSeasonConfigDirty(false);
            if (typeof markGlobalConfigDirty === 'function') markGlobalConfigDirty(false);
            if (typeof applyDefaultPicklistSliders === 'function') applyDefaultPicklistSliders();
            if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
            if (typeof renderSeasonConfig === 'function' && isViewActive('admin-season')) renderSeasonConfig();
            if (typeof renderGlobalConfig === 'function' && isViewActive('admin-global')) renderGlobalConfig();
            notesParts.push('Season Config restored');
          } catch (err) {
            seasonConfigs = prevSeasonConfigs;
            activeSeasonKey = prevActiveSeasonKey;
            globalTuning = prevGlobalTuning;
            sectionErrors.push('Season Config: ' + (err?.message || 'Error'));
          }
        }
        if (Array.isArray(d.leaderboardColOrder) && d.leaderboardColOrder.length) {
          const prevOrder = [...leaderboardColOrder];
          applyLeaderboardColOrder(d.leaderboardColOrder);
          const candidateOrder = [...leaderboardColOrder];
          try {
            await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ leaderboard_cols: candidateOrder }), silent: true });
            if (typeof renderCustomizeLeaderboard === 'function') renderCustomizeLeaderboard();
          } catch (err) {
            leaderboardColOrder = prevOrder;
            sectionErrors.push('Leaderboard cols: ' + (err?.message || 'Error'));
          }
        }
        if (hasSched) {
          const rowsPayload = Array.isArray(d.rawScheduleRows) && d.rawScheduleRows.length
            ? d.rawScheduleRows
            : d.publishedAssignments.map(row => ({ time_slot: row.time, red1: row.slots?.[0] || '', red2: row.slots?.[1] || '', red3: row.slots?.[2] || '', blue1: row.slots?.[3] || '', blue2: row.slots?.[4] || '', blue3: row.slots?.[5] || '' }));
          try {
            await apiFetch('/api/schedule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rows: rowsPayload }), silent: true });
            if (typeof loadPublishedSchedule === 'function') await loadPublishedSchedule();
          } catch (err) {
            sectionErrors.push('Schedule: ' + (err?.message || 'Error'));
          }
        }
        const evLower = ev.toLowerCase();
        const needsEventWrites = Boolean(ev && (hasPicklist || (Array.isArray(d.matchEntries) && d.matchEntries.length) || (Array.isArray(d.pitEntries) && d.pitEntries.length)));
        const wasEventLocked = Boolean(ev && lockedEventsSet.has(evLower));
        let tempUnlocked = false;
        let mOk = 0, pOk = 0, mDup = 0, pDup = 0, mFail = 0, pFail = 0, lockedHit = false, firstErr = '';
        try {
          if (needsEventWrites && wasEventLocked) {
            const withoutEv = [...lockedEventsSet].filter(k => k.toLowerCase() !== evLower);
            try {
              await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ locked_events: withoutEv }), silent: true });
              tempUnlocked = true;
              lockedEventsSet.clear();
              withoutEv.forEach(k => lockedEventsSet.add(k.toLowerCase()));
            } catch (err) {
              sectionErrors.push('Temp unlock: ' + (err?.message || 'Error'));
            }
          }
          if (ev && hasPicklist) {
            const picked = Array.isArray(d.picklist.picked) ? d.picklist.picked.map(String) : [];
            const notes = (d.picklist.notes && typeof d.picklist.notes === 'object' && !Array.isArray(d.picklist.notes)) ? d.picklist.notes : {};
            const overrides = (d.picklist.overrides && typeof d.picklist.overrides === 'object' && !Array.isArray(d.picklist.overrides)) ? d.picklist.overrides : {};
            try {
              await apiFetch('/api/picklist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event_key: ev, picked, notes, overrides }), silent: true });
              pickedTeamsSet = new Set(picked);
              picklistNotes = { ...notes };
              picklistOverrides = { ...overrides };
              lsSetJson('frc806_cache_picklist_' + ev, { picked, notes, overrides });
              if (typeof renderPicklist === 'function') renderPicklist();
            } catch (err) {
              sectionErrors.push('Picklist: ' + (err?.message || 'Error'));
            }
          }
          if (ev && Array.isArray(d.matchEntries)) {
            for (const m of [...d.matchEntries].reverse()) {
              try {
                await apiFetch('/api/scout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event_key: ev, match_num: m?.match, team_num: m?.team, position: m?.pos || '', data_json: JSON.stringify(normalizeDetails(m?.details)) }), silent: true });
                mOk++;
              } catch (err) {
                if (err?.status === 409) mDup++;
                else { mFail++; if (err?.status === 423) lockedHit = true; if (!firstErr) firstErr = err?.message || 'Error'; }
              }
            }
          }
          if (ev && Array.isArray(d.pitEntries)) {
            for (const p of [...d.pitEntries].reverse()) {
              try {
                await apiFetch('/api/pit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event_key: ev, team_num: p?.team, data_json: JSON.stringify(normalizeDetails(p?.details)) }), silent: true });
                pOk++;
              } catch (err) {
                if (err?.status === 409) pDup++;
                else { pFail++; if (err?.status === 423) lockedHit = true; if (!firstErr) firstErr = err?.message || 'Error'; }
              }
            }
          }
        } finally {
          // Re-apply event lock states AFTER event data writes complete so locked events don't block restoring their own data.
          if (hasLocks) {
            const cleanLocks = [...new Set(d.lockedEvents.filter(k => typeof k === 'string' && k.trim()).map(k => k.trim().toLowerCase()))];
            try {
              await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ locked_events: cleanLocks }), silent: true });
              lockedEventsSet.clear();
              cleanLocks.forEach(k => lockedEventsSet.add(k));
              if (typeof updateLockEventBtn === 'function') updateLockEventBtn(ev);
            } catch (err) {
              sectionErrors.push('Locks: ' + (err?.message || 'Error'));
            }
          } else if (tempUnlocked && wasEventLocked) {
            const relock = [...new Set([...lockedEventsSet, evLower])];
            try {
              await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ locked_events: relock }), silent: true });
              lockedEventsSet.clear();
              relock.forEach(k => lockedEventsSet.add(k));
              if (typeof updateLockEventBtn === 'function') updateLockEventBtn(ev);
            } catch (err) {
              sectionErrors.push('Re-lock: ' + (err?.message || 'Error'));
            }
          }
        }
        refreshDependentViews();
        if (hasAudit) {
          notesParts.push(`${d.auditLog.length} archived audit entry(s) preserved in file`);
        }
        if (ev && typeof loadD1ScoutingData === 'function') await loadD1ScoutingData(ev);
        const failParts = [];
        if (mDup) failParts.push(`${mDup} match duplicate(s)`);
        if (pDup) failParts.push(`${pDup} pit duplicate(s)`);
        if (mFail) failParts.push(`${mFail} match failed`);
        if (pFail) failParts.push(`${pFail} pit failed`);
        if (lockedHit) failParts.push('event is locked (423)');
        if (firstErr) failParts.push(firstErr);
        if (sectionErrors.length) failParts.push(...sectionErrors);
        const extraParts = [...failParts, ...notesParts];
        const hasErrors = mFail > 0 || pFail > 0 || lockedHit || sectionErrors.length > 0;
        if (msgEl) {
          msgEl.style.color = hasErrors ? 'var(--red)' : (mDup || pDup ? 'var(--yellow)' : 'var(--green)');
          msgEl.textContent = `Backup restore finished: ${mOk} match, ${pOk} pit uploaded` + (extraParts.length ? ` (${extraParts.join('; ')}).` : '.');
        }
      } catch (err) {
        if (msgEl) {
          msgEl.style.color = 'var(--red)';
          msgEl.textContent = 'Backup restore failed: ' + (err?.message || 'Invalid JSON file.');
        }
      } finally {
        input.value = '';
      }
    };
    r.readAsText(input.files[0]);
  }


  const tbaMatchLookup = {};
  let _tbaLookupFetchInFlight = false;
  const _tbaLookupAttemptedAt = {};
  function hydrateTbaMatchLookupFromCache(ev) {
    const cleanEv = String(ev || (document.getElementById('eventChooser')?.value || '')).trim();
    if (!cleanEv) return false;
    const cached = lsGetJson('frc806_cache_matches_' + cleanEv, null);
    if (Array.isArray(cached) && cached.length) {
      tbaMatchesCache[cleanEv] = cached;
      if (typeof populateTbaMatchLookup === 'function') populateTbaMatchLookup(cached, cleanEv);
      return true;
    }
    return false;
  }
  function syncMatchTeamFromTBA() {
    const matchInput = document.getElementById('matchNumSelect');
    const posSel = document.getElementById('matchPosSelect');
    const teamSel = document.getElementById('matchTeamSelect');
    if (!matchInput || !posSel || !teamSel) return false;
    const rawMatch = matchInput.value.trim().toUpperCase();
    const lookupKey = /^\d+$/.test(rawMatch) ? 'Q' + rawMatch : rawMatch;
    const pos = posSel.value;
    if (!lookupKey || !pos || lookupKey.startsWith('PR')) {
      teamSel.disabled = false;
      teamSel.removeAttribute('title');
      return false;
    }
    if (!Object.keys(tbaMatchLookup).length) {
      hydrateTbaMatchLookupFromCache();
    }
    const tbaTeam = tbaMatchLookup[lookupKey]?.[pos] || '';
    if (tbaTeam && [...teamSel.options].some(o => o.value === tbaTeam)) {
      teamSel.value = tbaTeam;
      teamSel.disabled = true;
      teamSel.title = `Auto-filled from TBA for ${lookupKey} (${pos}). Change Match or Position to unlock.`;
      return true;
    }
    teamSel.disabled = false;
    teamSel.removeAttribute('title');
    if (!Object.keys(tbaMatchLookup).length && !_tbaLookupFetchInFlight && !isOffline && typeof fetchTbaMatchesCached === 'function') {
      const activeEvent = (document.getElementById('eventChooser')?.value || '').trim();
      const lastTry = activeEvent ? (_tbaLookupAttemptedAt[activeEvent] || 0) : 0;
      if (activeEvent && (Date.now() - lastTry) > 30000) {
        _tbaLookupFetchInFlight = true;
        _tbaLookupAttemptedAt[activeEvent] = Date.now();
        fetchTbaMatchesCached(activeEvent).then(res => {
          const curEv = (document.getElementById('eventChooser')?.value || '').trim();
          if (curEv === activeEvent && res?.matches?.length > 0) {
            syncMatchTeamFromTBA();
          }
        }).catch(() => {}).finally(() => {
          _tbaLookupFetchInFlight = false;
        });
      }
    }
    return false;
  }
  (function wireMatchTbaLockListeners() {
    const matchInput = document.getElementById('matchNumSelect');
    const posSel = document.getElementById('matchPosSelect');
    if (matchInput) {
      matchInput.addEventListener('input', syncMatchTeamFromTBA);
      matchInput.addEventListener('change', syncMatchTeamFromTBA);
    }
    if (posSel) {
      posSel.addEventListener('change', syncMatchTeamFromTBA);
    }
  })();
  function populateTbaMatchLookup(matches, ev) {
    if (!Array.isArray(matches)) return;
    const activeEv = (document.getElementById('eventChooser')?.value || '').trim();
    if (ev && activeEv && String(ev).trim().toLowerCase() !== activeEv.toLowerCase()) return;
    Object.keys(tbaMatchLookup).forEach(k => delete tbaMatchLookup[k]);
    matches.forEach(m => {
      const r = (m.alliances?.red?.team_keys || []).map(stripFrc);
      const b = (m.alliances?.blue?.team_keys || []).map(stripFrc);
      const row = {
        'Red 1': r[0] || '', 'Red 2': r[1] || '', 'Red 3': r[2] || '',
        'Blue 1': b[0] || '', 'Blue 2': b[1] || '', 'Blue 3': b[2] || ''
      };
      const label = normalizeMatchLabel(m);
      if (label) tbaMatchLookup[label] = row;
      if (m.comp_level === 'sf' && m.match_number === 1 && m.set_number != null) {
        tbaMatchLookup['P' + m.set_number] = row;
      }
    });
    syncMatchTeamFromTBA();
  }
  function renderPitProgress() {
    const doneSet = new Set(pitEntries.map(e => String(e.team)));
    const total = teams.length;
    const doneCount = teams.filter(t => doneSet.has(String(t.num))).length;
    const pct = total ? Math.round((doneCount / total) * 100) : 0;
    const txt = document.getElementById('pit-progress-text');
    const bar = document.getElementById('pit-progress-bar');
    const list = document.getElementById('pit-progress-list');
    if (txt) txt.textContent = doneCount + ' / ' + total + ' teams (' + pct + '%)';
    if (bar) bar.style.width = pct + '%';
    if (list) list.innerHTML = teams.map(t =>
      '<span class="badge ' + (doneSet.has(String(t.num)) ? 'badge-ok' : 'badge-warn') + '" style="cursor:pointer;" data-team="' + escHtml(t.num) + '" title="Click to select Team ' + escHtml(t.num) + '" onclick="const s=document.getElementById(\'pitTeamSelect\'); if(s){s.value=this.dataset.team;}">' + (doneSet.has(String(t.num)) ? '✓ ' : '○ ') + 'Team ' + escHtml(t.num) + '</span>'
    ).join('');
  }
  renderPitProgress();

  function runTeamCompare() {
    const a = document.getElementById('cmp-a')?.value || '';
    const b = document.getElementById('cmp-b')?.value || '';
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    const oprs = tbaStatsCache[ev]?.oprs || {};
    const medDpr = getMedianEventDpr(ev);
    const fmt = v =>(typeof v === 'number' && Number.isFinite(v)) ? v.toFixed(2) : '—';
    const cardFor = t =>{
      if (!t) return '<div style="background:var(--surface-2); padding:0.75rem; border-radius:8px; border:1px solid var(--border);">Select a team.</div>';
      const sc = getTeamScoutStats(t);
      const split = getTeamDerivedSplit(t, ev);
      const activeCmpTasks = getActiveRankedTasks();
      const cmpTasksHtml = activeCmpTasks.map(task => {
        const tmMax = getTeamTaskMax(t, task);
        return ` · ${escHtml(task.label || task.id)}: <strong>${escHtml(tmMax.label)}</strong>`;
      }).join('');
      const rel = getTeamReliability(t);
      const defScore = getTeamDefenseScore(t, ev, medDpr);
      const tm = getTeamOfficialMatches(t);
      let probCount = 0;
      tm.forEach(m => {
        const cmpB = getActiveSeasonConfig().bindings || {};
        if (cmpB.problemsField && String(readFieldVal(normalizeDetails(m.details), cmpB.problemsField) || '') === (cmpB.problemsYesValue || 'Yes')) probCount++;
      });
      const trendHtml = sc.trend !== null && typeof formatTrendBadge === 'function' ? formatTrendBadge(sc.trend, sc.trendDelta, false) : '—';
      const pitCount = pitEntries.filter(e =>String(e.team) === String(t)).length;
      const tKey = 'frc' + t;
      const oprVal = Number.isFinite(oprs.oprs?.[tKey]) ? oprs.oprs[tKey] : null;
      const dprVal = Number.isFinite(oprs.dprs?.[tKey]) ? oprs.dprs[tKey] : null;
      const ccwmVal = Number.isFinite(oprs.ccwms?.[tKey]) ? oprs.ccwms[tKey] : null;
      const derived = getTeamDerivedOpr(t, oprVal, ev);
      const sbEpa = tbaStatsCache[ev]?.statbotics?.[String(t)]?.total;
      return `<div style="background:var(--surface-2); padding:0.75rem; border-radius:8px; border:1px solid var(--border);">
        <strong>Team ${escHtml(t)}</strong>
        <p class="muted" style="font-size:0.85rem; margin-top:0.3rem; line-height:1.55;">
          Derived: <strong>${fmt(derived)}</strong> · Auto: <strong>${fmt(split.auto)}</strong> · Teleop: <strong>${fmt(split.tele)}</strong> · SB EPA: <strong>${fmt(sbEpa)}</strong><br/>
          Scout Avg: <strong>${fmt(sc.avg)}</strong> (${sc.count} match${sc.count === 1 ? '' : 'es'}) · Trend: <strong>${trendHtml || '—'}</strong>${cmpTasksHtml}<br/>
          TBA OPR: <strong>${fmt(oprVal)}</strong> · DPR: <strong>${fmt(dprVal)}</strong> · Def Score: <strong>${fmt(defScore)}</strong> · CCWM: <strong>${fmt(ccwmVal)}</strong><br/>
          Rel: <strong>${rel !== null ? Math.round(rel) + '%' : '—'}</strong> · Problems: <strong>${probCount}</strong> · Pit Reports: <strong>${pitCount}</strong>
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
      const nx = await apiFetch('/api/nexus?event=' + encodeURIComponent(ev), { silent: true });
      if ((document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
      const normT = arr => Array.isArray(arr) ? arr.map(stripFrc).filter(Boolean) : [];
      const m = (Array.isArray(nx?.matches) ? nx.matches : []).find(x => x && x.status !== 'On field' && (normT(x.redTeams).includes('806') || normT(x.blueTeams).includes('806')));
      if (m) overlay = { label: m.label || 'Next', redTeams: normT(m.redTeams), blueTeams: normT(m.blueTeams) };
    } catch (_) {}
    if (!overlay) {
      let tbaList = Array.isArray(tbaMatchesCache[ev]) ? tbaMatchesCache[ev] : [];
      if (!tbaList.length) {
        const res = await fetchTbaMatchesCached(ev);
        if ((document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
        tbaList = res.matches || [];
      }
      const sorted = [...tbaList].sort(compareTbaMatches);
      const m = sorted.find(x => {
        const r = x.alliances?.red?.team_keys || [];
        const b = x.alliances?.blue?.team_keys || [];
        const unplayed = (x.alliances?.red?.score ?? -1) < 0 && (x.alliances?.blue?.score ?? -1) < 0;
        return unplayed && (r.includes('frc806') || b.includes('frc806'));
      });
      if (m) {
        overlay = {
          label: formatTbaMatchLabel(m),
          redTeams: (m.alliances?.red?.team_keys || []).map(stripFrc).filter(Boolean),
          blueTeams: (m.alliances?.blue?.team_keys || []).map(stripFrc).filter(Boolean)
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
    let wbPointerId = null;
    const ctx = c.getContext('2d');
    const getPos = e => {
      const r = c.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return [(e.clientX - r.left) * (c.width / r.width), (e.clientY - r.top) * (c.height / r.height)];
    };
    c.addEventListener('pointerdown', e => {
      if (wbPointerId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const pos = getPos(e);
      if (!pos) return;
      wbPointerId = e.pointerId;
      c.setPointerCapture?.(e.pointerId);
      wbDrawing = true;
      wbCurrent = { color: wbColor, pts: [pos] };
      wbStrokes.push(wbCurrent);
      ctx.fillStyle = wbColor;
      ctx.beginPath();
      ctx.arc(pos[0], pos[1], 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
    c.addEventListener('pointermove', e => {
      if (!wbDrawing || !wbCurrent || e.pointerId !== wbPointerId) return;
      const pos = getPos(e);
      if (!pos) return;
      const prev = wbCurrent.pts[wbCurrent.pts.length - 1];
      wbCurrent.pts.push(pos);
      ctx.strokeStyle = wbCurrent.color;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(prev[0], prev[1]);
      ctx.lineTo(pos[0], pos[1]);
      ctx.stroke();
    });
    const endWb = e => {
      if (e && wbPointerId !== null && e.pointerId !== undefined && e.pointerId !== wbPointerId) return;
      wbDrawing = false;
      wbCurrent = null;
      wbPointerId = null;
    };
    window.addEventListener('pointerup', endWb);
    c.addEventListener('pointercancel', endWb);
    rebuiltFieldImg.addEventListener('load', renderWhiteboard);
    renderWhiteboard();
  })();

// --- Admin Test APIs ---
  let _adminApiTestSeq = 0;
  async function testAdminApi(kind) {
    const mySeq = ++_adminApiTestSeq;
    const statusEl = document.getElementById('api-test-status');
    const outEl = document.getElementById('api-test-output');
    const ev = (document.getElementById('api-test-event')?.value || '2026nyny').trim();
    let url = '/api/auth';
    if (kind === 'tba') url = '/api/tba?event=' + encodeURIComponent(ev) + '&test=1';
    else if (kind === 'nexus') url = '/api/nexus?event=' + encodeURIComponent(ev) + '&test=1';
    else if (kind === 'statbotics') url = '/api/statbotics?event=' + encodeURIComponent(ev) + '&test=1';
    else if (kind === 'd1') url = '/api/d1-stats';

    if (statusEl) { statusEl.textContent = 'Testing ' + kind.toUpperCase() + '...'; statusEl.style.color = ''; }
    if (outEl) outEl.textContent = 'Checking...';

    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;
    try {
      const res = await fetch(url, {
        credentials: 'same-origin',
        redirect: 'manual',
        cache: 'no-store',
        ...(ctrl ? { signal: ctrl.signal } : {})
      });
      if (timer) clearTimeout(timer);
      if (mySeq !== _adminApiTestSeq) return;
      if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
        if (statusEl) { statusEl.textContent = `${kind.toUpperCase()} — Session Expired`; statusEl.style.color = 'var(--red)'; }
        if (outEl) outEl.textContent = 'Your Cloudflare Access session has expired. Reload the page to sign in again.';
        return;
      }
      const text = await res.text();
      if (mySeq !== _adminApiTestSeq) return;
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
      const errMsg = (data && (data.error || data.Error || data.message)) || '';
      const isWorkerAuthErr = res.status === 401 && /cloudflare access/i.test(errMsg);
      const isMissingKey = data?.code === 'MISSING_API_KEY' || ((res.status === 503 || res.status === 500) && /not configured/i.test(errMsg));
      if (kind === 'tba' || kind === 'nexus') {
        if (isWorkerAuthErr) {
          keyStatus = '✗ Worker Auth Required (CF Access)';
          queryStatus = '✗ ' + errMsg;
        } else if (isMissingKey) {
          keyStatus = '✗ Not Configured (missing API key env var)';
          queryStatus = '✗ ' + (errMsg || 'Skipped');
        } else if (res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504) {
          keyStatus = '✗ Upstream / Server Error';
          queryStatus = '✗ ' + (errMsg || `HTTP ${res.status}`);
        } else if (res.status === 401 || res.status === 403) {
          keyStatus = '✗ Invalid / Rejected API Key';
          queryStatus = '✗ ' + (errMsg || 'Unauthorized');
        } else if (res.status === 404) {
          keyStatus = '✓ Configured & Accepted';
          queryStatus = `○ No data published for "${ev}" yet`;
        } else if (res.ok && data === null) {
          keyStatus = '✗ Unexpected Non-JSON Response';
          queryStatus = `✗ HTTP ${res.status} did not return valid JSON`;
        } else if (res.ok) {
          keyStatus = '✓ Configured & Accepted';
          queryStatus = `✓ Event "${ev}" data loaded` + (data?.name ? ` (${data.name})` : '');
        } else {
          keyStatus = '✓ Configured';
          queryStatus = '✗ ' + (errMsg || `HTTP ${res.status}`);
        }
      } else if (kind === 'statbotics') {
        keyStatus = isWorkerAuthErr ? '✗ Worker Auth Required (CF Access)' : '✓ Public API (No Key Required)';
        if (res.ok && Array.isArray(data)) {
          queryStatus = data.length
            ? `✓ Event "${ev}" loaded (${data.length} teams)`
            : `○ No data published for "${ev}" yet`;
        } else if (res.ok) {
          queryStatus = '✗ Unexpected non-array JSON response from Statbotics';
        } else if (res.status === 404) {
          queryStatus = `○ No data published for "${ev}" yet`;
        } else {
          queryStatus = '✗ ' + (errMsg || `HTTP ${res.status}`);
        }
      }
      let jwtLine = '';
      if (kind === 'auth') {
        const jv = data?.jwt_verification || null;
        if (jv?.enabled && jv?.verified) {
          keyStatus = '✓ Cloudflare Access (RS256 Verified)';
          jwtLine = 'JWT Verification:  ✓ RS256 Signature, Issuer & Audience Verified';
        } else if (jv?.enabled && !jv?.verified) {
          keyStatus = '✗ Cloudflare Access (JWT Verification Failed)';
          jwtLine = `JWT Verification:  ✗ Failed (${jv.reason || 'unverified'})`;
        } else if (jv?.mode === 'misconfigured') {
          keyStatus = '⚠ Cloudflare Access (Partial Config)';
          jwtLine = 'JWT Verification:  ✗ Misconfigured (set both CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD)';
        } else if (jv) {
          keyStatus = '✓ Cloudflare Access';
          jwtLine = 'JWT Verification:  ○ Disabled (CF_ACCESS_TEAM_DOMAIN / CF_ACCESS_AUD not set)';
        } else {
          keyStatus = '✓ Cloudflare Access';
        }
        queryStatus = (data && data.authenticated)
          ? `✓ Signed in as ${data.email} (${data.role})`
          : '✗ Not authenticated';
      }

      const isStatboticsBadShape = kind === 'statbotics' && res.ok && !Array.isArray(data);
      const isProxyNonJson = (kind === 'tba' || kind === 'nexus') && res.ok && data === null;
      const isAuthFailed = kind === 'auth' && (!data?.authenticated || (data?.jwt_verification?.enabled && !data?.jwt_verification?.verified) || data?.jwt_verification?.mode === 'misconfigured');
      const okForStatus = !isStatboticsBadShape && !isProxyNonJson && !isAuthFailed && (res.ok || (res.status === 404 && kind !== 'auth' && kind !== 'd1'));
      if (statusEl) {
        statusEl.textContent = `${kind.toUpperCase()} — HTTP ${res.status}`;
        statusEl.style.color = okForStatus ? 'var(--green)' : 'var(--red)';
      }
      if (outEl) {
        outEl.textContent = [
          `Endpoint:          ${url}`,
          `HTTP Code:         ${res.status}`,
          `API Key / Binding: ${keyStatus}`,
          ...(jwtLine ? [jwtLine] : []),
          `Query Status:      ${queryStatus}`
        ].join('\n');
      }
    } catch (err) {
      if (timer) clearTimeout(timer);
      if (mySeq !== _adminApiTestSeq) return;
      const isTimeout = err && err.name === 'AbortError';
      if (statusEl) {
        statusEl.textContent = isTimeout ? `✗ Timeout (15s) — ${url}` : `✗ Network Error — ${url}`;
        statusEl.style.color = 'var(--red)';
      }
      if (outEl) outEl.textContent = `HTTP Code:         ${isTimeout ? 'Timeout' : 'Network Error'}\nQuery Status:      ${err && err.message ? err.message : 'Unknown error'}`;
    }
  }

  async function deleteAllD1Data() {
    if (!confirm('Permanently delete ALL D1 data for Match Scouting, Pit Scouting, and Scouting Schedule?')) return;
    const statusEl = document.getElementById('api-test-status');
    const outEl = document.getElementById('api-test-output');
    try {
      const data = await apiFetch('/api/reset', { method: 'DELETE' });
      if (typeof saveOfflineQueue === 'function') saveOfflineQueue([]);
      if (typeof _scoutingEtags !== 'undefined') { _scoutingEtags.scout = {}; _scoutingEtags.pit = {}; }
      resetLocalScoutingState();
      if (typeof logAudit === 'function') logAudit('Deleted all D1 scouting data');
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
    const evLow = String(ev).trim().toLowerCase();
    for (let i = 0; i < q.length; i++) {
      const item = q[i];
      if (!item || !item.body || String(item.body.event_key || '').trim().toLowerCase() !== evLow) continue;
      let details = {};
      try { details = normalizeDetails(JSON.parse(item.body.data_json || '{}')); } catch (_) { details = normalizeDetails(item.body.data_json); }
      const tsMs = Number.isFinite(item.createdAtMs) ? item.createdAtMs : NaN;
      const timeStr = Number.isFinite(tsMs) ? new Date(tsMs).toLocaleTimeString() + ' (Queued)' : 'Queued';
      const subId = item.body.submission_id ? String(item.body.submission_id) : '';
      if (item.url === '/api/scout') {
        const mUp = String(item.body.match_num || '').trim().toUpperCase();
        const pos = String(item.body.position || '');
        const posUp = pos.trim().toUpperCase();
        const exists = matchEntries.some(e => (item.clientId && e.queueId === item.clientId) || (subId && e.submissionId === subId) || (Boolean(mUp) && Boolean(posUp) && String(e.match || '').trim().toUpperCase() === mUp && String(e.pos || '').trim().toUpperCase() === posUp));
        if (!exists) {
          matchEntries.unshift({
            id: null,
            queueId: item.clientId || null,
            submissionId: subId || null,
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
        const tn = String(item.body.team_num ?? '').trim();
        const exists = pitEntries.some(e => (item.clientId && e.queueId === item.clientId) || (subId && e.submissionId === subId) || (Boolean(tn) && String(e.team ?? '').trim() === tn));
        if (!exists) {
          pitEntries.unshift({
            id: null,
            queueId: item.clientId || null,
            submissionId: subId || null,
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
    if (simMode) return;
    const seq = ++loadD1Seq;
    const ev = (eventKey !== undefined ? eventKey : (document.getElementById('eventChooser')?.value || '')).trim();
    if (!ev) {
      matchEntries.length = 0;
      pitEntries.length = 0;
      Object.keys(teamAutoHistory).forEach(k => delete teamAutoHistory[k]);
      refreshDependentViews();
      return;
    }
    const [mSettled, pSettled] = await Promise.allSettled([
      apiFetch('/api/scout?event=' + encodeURIComponent(ev), { silent: true }),
      apiFetch('/api/pit?event=' + encodeURIComponent(ev), { silent: true })
    ]);
    if (seq !== loadD1Seq || simMode) return;

    const errors = [];
    let hasNonNetworkErr = false;
    let mUpdated = false;
    let pUpdated = false;

    if (mSettled.status === 'fulfilled') {
      const mData = mSettled.value;
      if (mData && Array.isArray(mData.results)) {
        matchEntries.length = 0;
        mData.results.forEach(r => {
          let details = {};
          try { details = normalizeDetails(JSON.parse(r.data_json || '{}')); } catch (_) { details = normalizeDetails(r.data_json); }
          matchEntries.push({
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
          });
        });
        mUpdated = true;
      } else {
        hasNonNetworkErr = true;
        errors.push('Unexpected response format from /api/scout');
      }
    } else {
      const err = mSettled.reason;
      if (!err?.isNetworkError) hasNonNetworkErr = true;
      errors.push(err?.message || 'Failed to load /api/scout');
    }

    if (pSettled.status === 'fulfilled') {
      const pData = pSettled.value;
      if (pData && Array.isArray(pData.results)) {
        pitEntries.length = 0;
        pData.results.forEach(r => {
          let details = {};
          try { details = normalizeDetails(JSON.parse(r.data_json || '{}')); } catch (_) { details = normalizeDetails(r.data_json); }
          pitEntries.push({
            id: r.id,
            submissionId: r.submission_id || null,
            eventKey: ev,
            team: r.team_num,
            scout: r.scout_name || r.scout_email || 'Scout',
            scoutEmail: r.scout_email || '',
            time: formatD1Time(r.created_at),
            createdAtMs: parseD1UtcMs(r.created_at),
            details
          });
        });
        pUpdated = true;
      } else {
        hasNonNetworkErr = true;
        errors.push('Unexpected response format from /api/pit');
      }
    } else {
      const err = pSettled.reason;
      if (!err?.isNetworkError) hasNonNetworkErr = true;
      errors.push(err?.message || 'Failed to load /api/pit');
    }

    if (!mUpdated) {
      matchEntries.length = 0;
      const cachedM = lsGetJson('frc806_cache_scout_' + ev, []);
      if (Array.isArray(cachedM)) matchEntries.push(...cachedM);
    }
    if (!pUpdated) {
      pitEntries.length = 0;
      const cachedP = lsGetJson('frc806_cache_pit_' + ev, []);
      if (Array.isArray(cachedP)) pitEntries.push(...cachedP);
    }

    if (!simMode) {
      if (mUpdated) lsSetJson('frc806_cache_scout_' + ev, matchEntries);
      if (pUpdated) lsSetJson('frc806_cache_pit_' + ev, pitEntries);
    }
    hydrateOfflineQueueIntoEntries(ev);
    rebuildTeamAutoHistory();
    refreshDependentViews();

    if (errors.length && hasNonNetworkErr) {
      showGlobalError(errors.join('; ') + ' (showing stale cached data due to server error)');
    }
  }

  async function restoreActiveEvent() {
    const sel = document.getElementById('eventChooser');
    if (!sel) return;
    let activeEv = '';
    let settingsOk = false;
    const applySettingsObj = settings =>{
      if (!settings) return;
      if (Number.isFinite(Number(settings.form_version)) && Number(settings.form_version) >= 1) {
        currentFormVersion = Math.floor(Number(settings.form_version));
      }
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
      if (Array.isArray(settings.locked_events)) {
        lockedEventsSet.clear();
        settings.locked_events.forEach(k =>{ if (k) lockedEventsSet.add(String(k).trim().toLowerCase()); });
      }
      let seasonChanged = false;
      if (settings.season_configs && typeof settings.season_configs === 'object' && !Array.isArray(settings.season_configs) && Object.keys(settings.season_configs).length) {
        const nextCfgs = {};
        Object.entries(settings.season_configs).forEach(([k, v]) => {
          if (typeof k === 'string' && k.trim()) nextCfgs[k.trim()] = mergeSeasonConfig(v);
        });
        if (Object.keys(nextCfgs).length) {
          seasonConfigs = nextCfgs;
          seasonChanged = true;
        }
      }
      if (typeof settings.active_season === 'string' && settings.active_season.trim() && seasonConfigs[settings.active_season.trim()]) {
        activeSeasonKey = settings.active_season.trim();
        seasonChanged = true;
      } else if (!seasonConfigs[activeSeasonKey]) {
        activeSeasonKey = Object.keys(seasonConfigs)[0] || '2026';
        seasonChanged = true;
      }
      if (settings.global_tuning && typeof settings.global_tuning === 'object' && !Array.isArray(settings.global_tuning)) {
        globalTuning = mergeGlobalTuning(settings.global_tuning);
        seasonChanged = true;
      }
      if (Array.isArray(settings.leaderboard_cols) && typeof applyLeaderboardColOrder === 'function') {
        applyLeaderboardColOrder(settings.leaderboard_cols);
      } else if (typeof applyLeaderboardColOrder === 'function') {
        applyLeaderboardColOrder();
      }
      if (seasonChanged) {
        persistSeasonCache();
        if (typeof markSeasonConfigDirty === 'function') markSeasonConfigDirty(false);
        if (typeof markGlobalConfigDirty === 'function') markGlobalConfigDirty(false);
        if (typeof applyDefaultPicklistSliders === 'function') applyDefaultPicklistSliders();
        if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
        if (typeof renderSeasonConfig === 'function' && isViewActive('admin-season')) renderSeasonConfig();
        if (typeof renderGlobalConfig === 'function' && isViewActive('admin-global')) renderGlobalConfig();
      }
      if (Array.isArray(settings.events)) {
        const validKeys = new Set();
        settings.events.forEach(evObj => {
          const k = typeof evObj === 'string' ? evObj : evObj?.key;
          if (k) validKeys.add(String(k));
        });
        [...sel.options].forEach(opt => {
          if (opt.value && !validKeys.has(opt.value)) opt.remove();
        });
        settings.events.forEach(evObj => {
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
      if (settings.active_event && !activeEv) {
        let storedEv = '';
        try { storedEv = (localStorage.getItem('frc806_active_event') || '').trim(); } catch (_) {}
        if (settingsOk || !storedEv) activeEv = String(settings.active_event).trim();
      }
    };
    try {
      const settings = await apiFetch('/api/settings', { silent: true });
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
      if (msgEl) { msgEl.style.color = 'var(--muted)'; msgEl.textContent = users.length + ' user(s) in D1.'; }
      if (!users.length) {
        listEl.innerHTML = '<p class="muted" style="font-size:0.85rem;">No users yet. Add an email above or wait for team members to sign in.</p>';
        return;
      }
      listEl.innerHTML = users.map((u, idx) => `
        <div style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center; background:var(--surface-2); padding:0.55rem 0.75rem; border-radius:8px; border:1px solid var(--border);">
          <strong style="min-width:0; max-width:100%; overflow-wrap:anywhere; flex:1 1 180px; font-size:0.85rem;">${escHtml(u.email)}</strong>
          <input type="text" id="usr-name-${idx}" value="${escHtml(u.name || '')}" style="width:150px; margin:0; padding:0.3rem 0.5rem; font-size:0.85rem;" />
          <select id="usr-role-${idx}" style="width:auto; margin:0; padding:0.3rem 0.5rem; font-size:0.85rem;">
            <option value="scout" ${u.role === 'scout' ? 'selected' : ''}>Scout</option>
            <option value="scouting_lead" ${u.role === 'scouting_lead' ? 'selected' : ''}>Scouting Lead</option>
            <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
          </select>
          <button class="btn btn-secondary btn-sm" data-email="${escHtml(u.email)}" onclick="deleteAdminUser(this.dataset.email)">Remove</button>
        </div>
      `).join('');
    } catch (err) {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = '' + (err && err.message ? err.message : 'Failed to load users.'); }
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
      showFormMsg('admin-users-banner', '✓ Updated ' + updatedLabels.length + ' user(s): <strong>' + updatedLabels.map(escHtml).join(', ') + '</strong>', false, true);
      loadAdminUsers();
    } catch (err) {
      for (let idx = 0; idx < adminUsersSnapshot.length; idx++) {
        const orig = adminUsersSnapshot[idx];
        const nameEl = document.getElementById('usr-name-' + idx);
        const roleEl = document.getElementById('usr-role-' + idx);
        if (nameEl) nameEl.value = orig.name;
        if (roleEl) roleEl.value = orig.role;
      }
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
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'Enter a valid email address.'; }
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
      await loadAdminUsers();
      if (msgEl) { msgEl.style.color = 'var(--green)'; msgEl.textContent = '✓ Saved ' + email; }
    } catch (err) {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = '' + err.message; }
    }
  }

  async function importUsersCSV(inputEl) {
    const file = inputEl?.files?.[0];
    const msgEl = document.getElementById('admin-users-msg');
    if (!file) return;
    try {
      const text = await file.text();
      const rows = parseCsvText(text);
      const batchUsers = [];
      let skipped = 0;
      const validRoles = ['scout', 'scouting_lead', 'admin'];
      const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      for (let i = 0; i < rows.length; i++) {
        const parts = rows[i];
        const email = String(parts[0] || '').trim().toLowerCase();
        const name = String(parts[1] || '').trim();
        const rawRole = String(parts[2] || '').trim().toLowerCase().replace(/\s+/g, '_');
        if (i === 0 && email === 'email') continue;
        if (!email || !emailRe.test(email)) { skipped++; continue; }
        const entry = { email, name };
        if (validRoles.includes(rawRole)) entry.role = rawRole;
        batchUsers.push(entry);
      }
      if (!batchUsers.length) {
        if (msgEl) {
          msgEl.style.color = 'var(--yellow)';
          msgEl.textContent = 'Imported 0 users' + (skipped ? ' (' + skipped + ' skipped).' : '.');
        }
        return;
      }
      let totalImported = 0;
      let totalSkipped = skipped;
      for (let i = 0; i < batchUsers.length; i += 500) {
        const chunk = batchUsers.slice(i, i + 500);
        const res = await apiFetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ users: chunk })
        });
        totalImported += Number.isFinite(Number(res?.count)) ? Number(res.count) : chunk.length;
        if (Number.isFinite(Number(res?.skipped))) totalSkipped += Number(res.skipped);
      }
      await loadAdminUsers();
      if (msgEl) {
        msgEl.style.color = totalSkipped ? 'var(--yellow)' : 'var(--green)';
        msgEl.textContent = '✓ Imported ' + totalImported + ' user(s)' + (totalSkipped ? ' (' + totalSkipped + ' skipped)' : '') + '.';
      }
    } catch (err) {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'CSV import failed: ' + (err?.message || 'Error'); }
    } finally {
      inputEl.value = '';
    }
  }

  function exportUsersCSV() {
    if (!adminUsersSnapshot.length) {
      showGlobalError('No users loaded to export.');
      return;
    }
    downloadCsv(['Email', 'Name', 'Role'], adminUsersSnapshot.map(u => [u.email, u.name, u.role]), 'frc806_users.csv');
  }

  async function deleteAdminUser(email) {
    if (!confirm('Remove ' + email + ' from D1 team_users?')) return;
    const msgEl = document.getElementById('admin-users-msg');
    try {
      await apiFetch('/api/users?email=' + encodeURIComponent(email), { method: 'DELETE' });
      await loadAdminUsers();
      if (msgEl) { msgEl.style.color = 'var(--green)'; msgEl.textContent = '✓ Removed ' + email; }
    } catch (err) {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = '' + err.message; }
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
      rawScheduleRows = rows.map(r => ({
        time_slot: r.time_slot || '',
        red1: r.red1 || '', red2: r.red2 || '', red3: r.red3 || '',
        blue1: r.blue1 || '', blue2: r.blue2 || '', blue3: r.blue3 || ''
      }));
      publishedAssignments = rows
        .filter(r => r.red1 !== '__LUNCH_BREAK__')
        .map(r => ({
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
      const data = await apiFetch('/api/schedule', { silent: true });
      const rows = Array.isArray(data?.results) ? data.results : [];
      if (rows.length) lsSetJson('frc806_cache_schedule', rows);
      else lsRemove('frc806_cache_schedule');
      renderRows(rows);
    } catch (err) {
      const cached = err?.isNetworkError ? lsGetJson('frc806_cache_schedule', null) : null;
      if (Array.isArray(cached) && cached.length) {
        renderRows(cached);
      } else if (!err?.isNetworkError) {
        const msg = `Failed to load scouting schedule: ${err?.message || 'Error'}`;
        container.innerHTML = `<p style="color:var(--red);">${escHtml(msg)}</p>`;
        if (typeof showGlobalError === 'function') showGlobalError(msg);
      }
    }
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
      const legacyRaw = localStorage.getItem('frc806_offline_queue');
      const lsRevRaw = localStorage.getItem('frc806_offline_queue_rev');
      const lsEnv = legacyRaw ? _unwrapQueueEnvelope(JSON.parse(legacyRaw), lsRevRaw) : { rev: -1, items: [] };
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
      if (finalRev > lsEnv.rev || (legacyRaw && !Array.isArray(JSON.parse(legacyRaw)))) {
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
    try {
      localStorage.setItem('frc806_offline_queue', JSON.stringify(clean));
      localStorage.setItem('frc806_offline_queue_rev', String(nextRev));
    } catch (_) {}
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
        try {
          await apiFetch(liveItem.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(liveItem.body),
            silent: true
          });
          completedIds.add(liveItem.clientId);
          if (liveItem.url === '/api/scout') syncedMatches++;
          else if (liveItem.url === '/api/pit') syncedPits++;
          if (liveItem.body && liveItem.body.team_num) syncedTeams.push('Team ' + liveItem.body.team_num);
        } catch (err) {
          const isAuthOrNet = Boolean(
            err?.isNetworkError
            || err?.isAuthExpired
            || err?.isNonJsonResponse
            || err?.status === 401
          );
          if (isAuthOrNet) {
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

  // --- Lightweight ETag Live Polling (30s interval when visible & online) ---
  const _scoutingEtags = { scout: {}, pit: {} };
  let isPollingScoutingData = false;
  async function pollD1ScoutingData() {
    if (document.hidden || !isLoggedIn || !navigator.onLine || simMode || isSyncingOfflineQueue || isPollingScoutingData) return;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!ev) return;
    isPollingScoutingData = true;
    try {
      const fetchWithEtag = async (kind, path) => {
        const headers = {};
        const prev = _scoutingEtags[kind][ev];
        if (prev) headers['If-None-Match'] = prev;
        const res = await fetch(path + '?event=' + encodeURIComponent(ev), { headers, credentials: 'same-origin' });
        const nextEtag = res.headers.get('ETag');
        if (res.status === 304 || !res.ok) return null;
        const json = await res.json().catch(() => null);
        if (!json || !Array.isArray(json.results)) return null;
        if (nextEtag) _scoutingEtags[kind][ev] = nextEtag;
        return json;
      };
      const [mData, pData] = await Promise.all([
        fetchWithEtag('scout', '/api/scout').catch(() => null),
        fetchWithEtag('pit', '/api/pit').catch(() => null)
      ]);
      if (simMode || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
      if (mData) {
        matchEntries.length = 0;
        mData.results.forEach(r => {
          let details = {};
          try { details = normalizeDetails(JSON.parse(r.data_json || '{}')); } catch (_) { details = normalizeDetails(r.data_json); }
          matchEntries.push({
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
          });
        });
        if (!simMode) lsSetJson('frc806_cache_scout_' + ev, matchEntries);
      }
      if (pData) {
        pitEntries.length = 0;
        pData.results.forEach(r => {
          let details = {};
          try { details = normalizeDetails(JSON.parse(r.data_json || '{}')); } catch (_) { details = normalizeDetails(r.data_json); }
          pitEntries.push({
            id: r.id,
            submissionId: r.submission_id || null,
            eventKey: ev,
            team: r.team_num,
            scout: r.scout_name || r.scout_email || 'Scout',
            scoutEmail: r.scout_email || '',
            time: formatD1Time(r.created_at),
            createdAtMs: parseD1UtcMs(r.created_at),
            details
          });
        });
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
    try {
      if (window.FRC806QR && typeof window.FRC806QR.encodeToSvg === 'function') {
        svgBox.innerHTML = window.FRC806QR.encodeToSvg(payloadStr, { pixelSize: 220, margin: 2 });
        if (caption) caption.textContent = `Ready to scan (${payloadStr.length} bytes) · ID: ${item?.body?.submission_id || item.clientId}`;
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
      if (typeof BarcodeDetector !== 'undefined') {
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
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
            updateSearchProgress(0);
          } finally {
            detectInFlight = false;
          }
        }, 350);
        return;
      }
      if (window.FRC806QRDecode && typeof window.FRC806QRDecode.decodeImageData === 'function') {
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
        return;
      }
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
    if (!document.hidden && isLoggedIn && navigator.onLine && !simMode) {
      if (getOfflineQueue().length > 0) syncOfflineQueue();
      pollD1ScoutingData();
    }
  });
  setInterval(() =>{
    if (!document.hidden && isLoggedIn && navigator.onLine && !simMode && !isSyncingOfflineQueue && getOfflineQueue().length >0) {
      syncOfflineQueue();
    }
  }, 15000);
  setInterval(() =>{
    pollD1ScoutingData();
  }, 30000);
  document.addEventListener('DOMContentLoaded', async () => {
    await hydrateOfflineQueueFromIdb();
    updateNetworkStatus(!navigator.onLine);
    checkCloudflareAccess(false);
  });

// --- Cached TBA OPR / DPR / CCWM / COPRs for Team Insights (5-minute cache) ---

  function getMatchVideoInfo(m, ev) {
    const vids = Array.isArray(m?.videos) ? m.videos : [];
    const yt = vids.find(v => v && v.type === 'youtube' && v.key);
    if (yt) return { url: `https://www.youtube.com/watch?v=${encodeURIComponent(yt.key)}`, isVideo: true };
    if (m?.key) return { url: `https://www.thebluealliance.com/match/${encodeURIComponent(m.key)}`, isVideo: false };
    return ev ? { url: `https://www.thebluealliance.com/event/${encodeURIComponent(ev)}#results`, isVideo: false } : { url: '', isVideo: false };
  }

  async function loadTBAInsightsForTeam(forceRefresh, opts) {
    const mySeq = ++tbaInsightsSeq;
    const box = document.getElementById('insights-tba-box');
    const team = (document.getElementById('insightsTeamSelect')?.value || '').trim();
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!ev) {
      const msg = 'No active event configured. Select an event in Event Manager first.';
      if (box) box.innerHTML = forceRefresh ? `<span style="color:var(--red); font-weight:600;">${escHtml(msg)}</span>` : escHtml(msg);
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
      const needMatches = !(opts && opts.skipMatches) && (!tbaMatchesCache[ev] || !meta.hasVideos || !isTbaCacheFresh(meta.matchesAt) || forceRefresh);
      const fetchPart = async url => {
        try {
          const res = await fetch(url, fOpts);
          const json = await res.json().catch(() => null);
          if (!res.ok) {
            return { ok: false, status: res.status, data: null, error: json?.error || json?.Error || ('HTTP ' + res.status) };
          }
          return { ok: true, status: res.status, data: json, error: '' };
        } catch (err) {
          return { ok: false, status: 0, data: null, error: err?.message || 'Network error' };
        }
      };
      const [oprsP, coprsP, rankP, sbP, matchesP] = await Promise.all([
        fetchPart('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=oprs' + qsFresh),
        fetchPart('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=coprs' + qsFresh),
        fetchPart('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=rankings' + qsFresh),
        fetchPart('/api/statbotics?event=' + encodeURIComponent(ev) + qsFresh),
        needMatches
          ? fetchPart('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=matches' + qsFresh)
          : Promise.resolve(null)
      ]);
      if (matchesP && matchesP.ok && Array.isArray(matchesP.data)) {
        tbaMatchesCache[ev] = matchesP.data;
        tbaCacheMeta[ev] = { ...(tbaCacheMeta[ev] || {}), matchesAt: Date.now(), hasVideos: true };
      }
      const oprs = oprsP.ok ? oprsP.data : null;
      const coprs = coprsP.ok ? coprsP.data : null;
      const rankRaw = rankP.ok ? rankP.data : null;
      const rankings = {};
      const rankIsAvg = {};
      if (Array.isArray(rankRaw?.rankings)) {
        rankRaw.rankings.forEach(r => {
          if (!r?.team_key) return;
          if (Number.isFinite(r.extra_stats?.[0])) {
            rankings[r.team_key] = r.extra_stats[0];
          } else if (Number.isFinite(r.sort_orders?.[0])) {
            rankings[r.team_key] = r.sort_orders[0];
            rankIsAvg[r.team_key] = true;
          }
        });
      }
      const sbRaw = sbP.ok ? sbP.data : null;
      const statbotics = {};
      if (Array.isArray(sbRaw)) {
        sbRaw.forEach(item => {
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
      const tbaErrs = [];
      if (!oprsP.ok && oprsP.status !== 404) tbaErrs.push('OPR: ' + oprsP.error);
      if (!coprsP.ok && coprsP.status !== 404) tbaErrs.push('COPR: ' + coprsP.error);
      if (!rankP.ok && rankP.status !== 404) tbaErrs.push('Rankings: ' + rankP.error);
      const tbaError = tbaErrs.join('; ');
      const sbError = (!sbP.ok && sbP.status !== 404) ? sbP.error : '';
      const hasAnyData = Boolean(oprs || coprs || Object.keys(rankings).length || Object.keys(statbotics).length);
      const hasPartialErr = Boolean(tbaError || sbError);
      if (hasAnyData) {
        tbaStatsCache[ev] = {
          oprs: oprs || (cached?.oprs ?? null),
          coprs: coprs || (cached?.coprs ?? null),
          rankings: Object.keys(rankings).length ? rankings : (cached?.rankings || {}),
          rankIsAvg: Object.keys(rankings).length ? rankIsAvg : (cached?.rankIsAvg || {}),
          statbotics: Object.keys(statbotics).length ? statbotics : (cached?.statbotics || {}),
          tbaError,
          sbError,
          fetchedAt: Date.now(),
          ...(hasPartialErr ? { retryAt: Date.now() + 30000 } : {})
        };
      } else {
        tbaStatsCache[ev] = {
          oprs: cached?.oprs ?? null,
          coprs: cached?.coprs ?? null,
          rankings: cached?.rankings || {},
          rankIsAvg: cached?.rankIsAvg || {},
          statbotics: cached?.statbotics || {},
          tbaError,
          sbError,
          fetchedAt: Date.now(),
          retryAt: Date.now() + 30000
        };
      }
      if (forceRefresh && (tbaError || sbError)) {
        const parts = [];
        if (tbaError) parts.push('TBA (' + tbaError + ')');
        if (sbError) parts.push('Statbotics (' + sbError + ')');
        showGlobalError('Stats refresh issue: ' + parts.join(' | '));
      }
    }

    // Race guard: discard stale async render if team/event/request changed
    const curEv = (document.getElementById('eventChooser')?.value || '').trim();
    const curTeam = (document.getElementById('insightsTeamSelect')?.value || '').trim();
    const curBox = document.getElementById('insights-tba-box');
    if (mySeq !== tbaInsightsSeq || !curBox || curEv !== ev || curTeam !== team) return;

    if (!team) {
      const msg = 'Select a team to view TBA official stats.';
      curBox.innerHTML = forceRefresh ? `<span style="color:var(--red); font-weight:600;">${escHtml(msg)}</span>` : escHtml(msg);
      return;
    }

    const entry = tbaStatsCache[ev];
    const tKey = 'frc' + team;
    const opr = entry?.oprs?.oprs?.[tKey];
    const dpr = entry?.oprs?.dprs?.[tKey];
    const ccwm = entry?.oprs?.ccwms?.[tKey];
    const sb = entry?.statbotics?.[String(team)] || null;
    const coprs = entry?.coprs || {};
    const fmt = v => (typeof v === 'number' && Number.isFinite(v)) ? v.toFixed(2) : '—';
    const coprKeys = ['Hub Auto Fuel Count', 'Hub Teleop Fuel Count', 'Hub Endgame Fuel Count', 'totalTowerPoints', 'rp'];
    const coprItems = coprKeys
      .filter(k => coprs[k] && Number.isFinite(coprs[k][tKey]))
      .map(k => `<span class="badge">${escHtml(k)}: ${fmt(coprs[k][tKey])}</span>`)
      .join(' ');

    const errNotes = [];
    if (entry?.tbaError) errNotes.push('TBA error: ' + entry.tbaError);
    if (entry?.sbError) errNotes.push('Statbotics error: ' + entry.sbError);
    const errHtml = errNotes.length
      ? `<div style="color:var(--red); font-size:0.8rem; margin-top:0.35rem;">${escHtml(errNotes.join(' · '))}</div>`
      : '';

    if (opr === undefined && dpr === undefined && !coprItems && !sb) {
      if (errNotes.length) {
        curBox.innerHTML = `<span style="color:var(--red);">Unable to load official stats for Team ${escHtml(team)} at ${escHtml(ev)}.</span>${errHtml}`;
      } else {
        curBox.textContent = `No TBA OPR/COPR or Statbotics EPA data published yet for Team ${team} at ${ev}.`;
      }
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
    curBox.innerHTML = `<div style="display:flex; gap:0.75rem; flex-wrap:wrap; margin-bottom:0.45rem;">
      <span><strong>OPR:</strong> ${fmt(opr)}</span>
      <span><strong>DPR:</strong> ${fmt(dpr)}</span>
      <span><strong>Def Score:</strong> ${fmt(defScore)}</span>
      <span><strong>CCWM:</strong> ${fmt(ccwm)}</span>
    </div>
    ${sbHtml}
    ${coprItems ? `<div style="display:flex; gap:0.35rem; flex-wrap:wrap; margin-bottom:0.35rem;">${coprItems}</div>` : ''}
    ${errHtml}
    <div class="muted" style="font-size:0.76rem;">Cached for 5 mins • Last synced: ${escHtml(syncedAt)}</div>`;
  }

// --- Register Service Worker for Offline App Shell ---
  let pendingSwWorker = null;
  let swUserRequestedReload = false;
  let swRefreshing = false;
  function showSwUpdateBanner(worker) {
    pendingSwWorker = worker || null;
    const swBanner = document.getElementById('sw-update-banner');
    if (swBanner) swBanner.style.display = 'block';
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
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (swUserRequestedReload && !swRefreshing) {
        swRefreshing = true;
        window.location.reload();
      } else if (hadController && !swRefreshing) {
        showSwUpdateBanner(null);
      }
    });
    const watchWorker = nw => {
      if (!nw || typeof nw.addEventListener !== 'function') return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          showSwUpdateBanner(nw);
        }
      });
    };
    const watchReg = reg => {
      if (!reg) return;
      if (reg.waiting && navigator.serviceWorker.controller) {
        showSwUpdateBanner(reg.waiting);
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
    loadD1Seq++;
    const banner = document.getElementById('sim-mode-banner');
    if (banner) banner.style.display = 'block';

    matchEntries.length = 0;
    pitEntries.length = 0;
    if (typeof pickedTeamsSet !== 'undefined') pickedTeamsSet.clear();
    if (typeof picklistNotes !== 'undefined') picklistNotes = {};
    if (typeof picklistOverrides !== 'undefined') picklistOverrides = {};
    Object.keys(teamAutoHistory).forEach(k => delete teamAutoHistory[k]);

    const oprMap = tbaStatsCache[ev]?.oprs?.oprs || {};
    const dprMap = tbaStatsCache[ev]?.oprs?.dprs || {};
    const coprAutoMap = tbaStatsCache[ev]?.coprs?.['Hub Auto Fuel Count'] || {};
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
    const _simCfgInit = getActiveSeasonConfig();
    const _simTasks = getActiveRankedTasks(_simCfgInit).map(task => {
      const rankEntries = Object.entries(task.ranks || {})
        .filter(([, v]) => Number.isFinite(Number(v)))
        .sort((a, b) => Number(a[1]) - Number(b[1]))
        .map(([k]) => k);
      const endMetric = task.endField ? scoutingMetrics.find(m => m && m.target === 'match' && m.name === task.endField) : null;
      const autoMetric = task.autoField ? scoutingMetrics.find(m => m && m.target === 'match' && m.name === task.autoField) : null;
      const levels = rankEntries.length ? rankEntries : (Array.isArray(endMetric?.opts) && endMetric.opts.length ? endMetric.opts : ['None', 'Yes']);
      const noneLbl = levels[0] || 'None';
      const autoOpts = Array.isArray(autoMetric?.opts) && autoMetric.opts.length >= 2 ? autoMetric.opts : [levels[0] || 'None', levels[1] || levels[0] || 'Yes'];
      const capByTeam = {};
      rankedNums.forEach((num, idx) => {
        if (levels.length >= 4) {
          if (idx === 0) capByTeam[num] = levels[levels.length - 1];
          else if (idx === 1) capByTeam[num] = levels[levels.length - 2];
          else if (idx >= 2 && idx <= 7) capByTeam[num] = levels[1];
          else capByTeam[num] = noneLbl;
        } else if (levels.length >= 2) {
          capByTeam[num] = idx < 8 ? levels[levels.length - 1] : noneLbl;
        } else {
          capByTeam[num] = noneLbl;
        }
      });
      return { task, levels, noneLbl, autoOpts, capByTeam };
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
      const _simCfg = getActiveSeasonConfig();
      const _simSet = _simCfg.sim || {};
      const matchObj = {
        'Drivetrain Type': drives[tIdx % drives.length],
        'Shooter type': isDef ? shooters[3] : shooters[tIdx % 3],
        'Has an auton?': hasAuton ? 'Yes' : 'No',
        'Main Role': isDef ? 'Defense/Ferry' : 'Shooting',
        'Balls in teleop': teleBalls,
        'Speed': Math.min(5, Math.max(1, Math.round(2 + Math.random() * 3))),
        'Driver effectiveness': Math.min(5, Math.max(1, Math.round(isDef ? 3 + Math.random() * 2 : 2 + Math.random() * 3))),
        'Had problems?': hadProb ? 'Yes' : 'No'
      };
      _simTasks.forEach(({ task, noneLbl, autoOpts, capByTeam }) => {
        const cap = capByTeam[String(teamNum)] || noneLbl;
        if (task.autoField) {
          const acChance = Number.isFinite(Number(task.simAutoChance)) ? Number(task.simAutoChance) : 0.25;
          matchObj[task.autoField] = (cap !== noneLbl && hasAuton && Math.random() < acChance) ? autoOpts[1] : autoOpts[0];
        }
        if (task.endField) {
          matchObj[task.endField] = (cap !== noneLbl && Math.random() < 0.75) ? cap : noneLbl;
        }
      });
      if (hasAuton) {
        const laneY = 0.2 + (tIdx % 4) * 0.2;
        const midY = Math.min(0.88, Math.max(0.12, laneY + ((tIdx % 2 === 0 ? 1 : -1) * 0.08)));
        const basePts = [[0.14, laneY], [0.28, midY], [0.42 + (tIdx % 3) * 0.04, laneY]];
        const isBluePos = /^blue/i.test(String(posLabel || ''));
        matchObj['Autonomous Path Drawing'] = 'Field marked ✓';
        matchObj['Balls in auton'] = autoBalls;
        matchObj._autoStrokes = [isBluePos ? basePts.map(([x, y]) => [1 - x, 1 - y]) : basePts];
      }
      // Multi-game-piece support: populate any extra per_unit scoring rules not already filled
      const autoMin = Number.isFinite(Number(_simSet.autoPrimaryMin)) ? Number(_simSet.autoPrimaryMin) : 0;
      const autoMax = Number.isFinite(Number(_simSet.autoPrimaryMax)) ? Number(_simSet.autoPrimaryMax) : 30;
      const teleMin = Number.isFinite(Number(_simSet.telePrimaryMin)) ? Number(_simSet.telePrimaryMin) : 0;
      const teleMax = Number.isFinite(Number(_simSet.telePrimaryMax)) ? Number(_simSet.telePrimaryMax) : 120;
      (Array.isArray(_simCfg.scoringRules) ? _simCfg.scoringRules : []).forEach(r => {
        if (!r || r.type !== 'per_unit' || !r.field || Object.hasOwn(matchObj, r.field)) return;
        if (isDef || (r.phase === 'auto' && !hasAuton)) { matchObj[r.field] = 0; return; }
        const w = Math.max(0.5, Number(r.weight) || 1);
        const lo = r.phase === 'auto' ? autoMin : teleMin;
        const hi = r.phase === 'auto' ? autoMax : teleMax;
        const rawEst = Math.round(((r.phase === 'auto' ? total * 0.25 : total * 0.7) / w) * (0.4 + Math.random() * 0.5));
        matchObj[r.field] = Math.max(lo, Math.min(hi, rawEst));
      });
      if (hadProb) {
        matchObj['Problems'] = [problemOpts[(tIdx + mSeed) % problemOpts.length]];
      }
      matchEntries.push({
        id: null,
        eventKey: ev,
        match: matchLabel,
        team: String(teamNum),
        pos: posLabel,
        scout: 'SimBot',
        scoutEmail: '',
        time: 'Sim',
        createdAtMs: Date.now(),
        details: normalizeDetails(matchObj)
      });
    };

    const tbaMatches = ev && Array.isArray(tbaMatchesCache[ev]) ? tbaMatchesCache[ev] : [];
    if (tbaMatches.length) {
      const sorted = [...tbaMatches].sort(compareTbaMatches);
      sorted.forEach((m, mIdx) => {
        const lbl = formatTbaMatchLabel(m);
        const rKeys = (m.alliances?.red?.team_keys || []).map(stripFrc);
        const bKeys = (m.alliances?.blue?.team_keys || []).map(stripFrc);
        rKeys.slice(0, 3).forEach((tn, i) => { if (tn) makeSimMatch(tn, lbl, `Red ${i + 1}`, mIdx); });
        bKeys.slice(0, 3).forEach((tn, i) => { if (tn) makeSimMatch(tn, lbl, `Blue ${i + 1}`, mIdx); });
      });
    } else {
      teams.forEach((t, tIdx) => {
        const matchCount = 4 + (tIdx % 3);
        for (let m = 1; m <= matchCount; m++) {
          makeSimMatch(t.num, 'Q' + (m * 3 + (tIdx % 3)), positions[(tIdx + m) % positions.length], m);
        }
      });
    }

    teams.forEach((t, tIdx) => {
      const tk = 'frc' + t.num;
      const opr = Number.isFinite(oprMap[tk]) ? oprMap[tk] : null;
      const dpr = Number.isFinite(dprMap[tk]) ? dprMap[tk] : null;
      const isDef = (opr !== null && dpr !== null)
        ? (opr < 15 || (dpr > opr * 1.15 && opr < 25))
        : (tIdx % 4 === 3);
      const pitCaps = [];
      if (!isDef) pitCaps.push('Shooting');
      const pitObj = {
        'Drivetrain Type': drives[tIdx % drives.length]
      };
      _simTasks.forEach(({ task, noneLbl, capByTeam }) => {
        const cap = capByTeam[String(t.num)] || noneLbl;
        if (cap !== noneLbl) {
          if (task.pitField) pitObj[task.pitField] = cap;
          const lbl = task.label || task.id;
          if (lbl && !pitCaps.includes(lbl)) pitCaps.push(lbl);
        }
      });
      const canScore = pitCaps.length > 0;
      pitObj['Can Score?'] = canScore ? 'Yes' : 'No';
      if (canScore) pitObj['Scoring Capabilities'] = pitCaps;
      pitEntries.push({
        id: null,
        eventKey: ev,
        team: String(t.num),
        scout: 'SimBot',
        scoutEmail: '',
        time: 'Sim',
        createdAtMs: Date.now(),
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
    if (typeof pickedTeamsSet !== 'undefined') pickedTeamsSet.clear();
    if (typeof picklistNotes !== 'undefined') picklistNotes = {};
    if (typeof picklistOverrides !== 'undefined') picklistOverrides = {};
    Object.keys(teamAutoHistory).forEach(k => delete teamAutoHistory[k]);
    await loadD1ScoutingData();
    if (typeof loadPicklist === 'function' && (document.getElementById('eventChooser')?.value || '').trim()) {
      await loadPicklist();
    }
  }

// --- Event Lock & Archive Snapshot (#19) ---
  const lockedEventsSet = new Set();
  function updateLockEventBtn(ev) {
    const btn = document.getElementById('toggle-lock-event-btn');
    if (!btn) return;
    const key = (ev !== undefined ? ev : (document.getElementById('eventChooser')?.value || '')).trim().toLowerCase();
    const isLocked = Boolean(key && lockedEventsSet.has(key));
    btn.textContent = isLocked ? 'Unlock Event' : 'Lock Event';
    btn.style.borderColor = isLocked ? 'var(--yellow)' : '';
    btn.style.color = isLocked ? 'var(--yellow)' : '';
  }
  async function toggleLockCurrentEvent() {
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    const evKey = ev.toLowerCase();
    const msg = document.getElementById('addEventMsg');
    if (!evKey) { if (msg) { msg.style.color = 'var(--red)'; msg.textContent = 'Select an event first.'; } return; }
    const nextLocked = !lockedEventsSet.has(evKey);
    if (nextLocked) lockedEventsSet.add(evKey);
    else lockedEventsSet.delete(evKey);
    try {
      await apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locked_events: [...lockedEventsSet] })
      });
      updateLockEventBtn(evKey);
      if (msg) { msg.style.color = 'var(--green)'; msg.textContent = nextLocked ? `Event "${ev}" locked (read-only).` : `Event "${ev}" unlocked.`; }
      if (typeof logAudit === 'function') logAudit(`${nextLocked ? 'Locked' : 'Unlocked'} event ${ev}`);
    } catch (err) {
      if (nextLocked) lockedEventsSet.delete(evKey); else lockedEventsSet.add(evKey);
      updateLockEventBtn(evKey);
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = '' + (err?.message || 'Failed to update lock'); }
    }
  }

// --- Bulk CSV Scouting Import (CSV only) ---
  async function importScoutingFile(inputEl) {
    const file = inputEl?.files?.[0];
    if (!file) return;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (!ev) { showGlobalError('Select an active event in Event Manager before importing.'); inputEl.value = ''; return; }
    if (simMode) { showGlobalError('Exit Simulation Mode before importing into D1.'); inputEl.value = ''; return; }
    try {
      const text = await file.text();
      const rows = parseCsvText(text);
      if (rows.length < 2) throw new Error('CSV file must have a header row and at least one data row.');
      const headers = rows[0].map(h => String(h ?? '').trim());
      const headersLower = headers.map(h => h.toLowerCase());

      const findCol = (canonList, fallbackRe) => {
        for (const c of canonList) {
          const i = headersLower.indexOf(c);
          if (i >= 0) return i;
        }
        return headers.findIndex(h => fallbackRe.test(h));
      };
      const idxMatch = findCol(['match', 'match #', 'match num', 'match number', 'match_num'], /^match(\s*(num|number|#))?$/i);
      const idxTeam = findCol(['team', 'team #', 'team num', 'team number', 'team_num'], /^team(\s*(num|number|#))?$/i);
      const idxPos = findCol(['pos', 'position', 'alliance position'], /^pos(ition)?$/i);
      if (idxTeam === -1) throw new Error('CSV must include a Team column.');

      const metaNames = new Set([
        'scout', 'scout name', 'scout_name', 'scout email', 'scout_email',
        'time', 'timestamp', 'created at', 'created_at', '_autostrokes', '_autostrokesbyfield'
      ]);
      const skipIdx = new Set([idxMatch, idxTeam, idxPos].filter(i => i >= 0));
      headersLower.forEach((h, i) => { if (!h || metaNames.has(h)) skipIdx.add(i); });

      const multiMetricNames = new Set(
        scoutingMetrics.filter(m => m && m.type === 'multi' && m.name).map(m => String(m.name).trim().toLowerCase())
      );

      let mOk = 0, pOk = 0, duplicates = 0, locked = 0, errors = 0, skippedEmpty = 0;
      let firstError = '';
      for (let r = 1; r < rows.length; r++) {
        const cols = rows[r];
        const teamNum = stripFrc(cols[idxTeam]);
        if (!teamNum) { skippedEmpty++; continue; }
        const details = {};
        headers.forEach((h, i) => {
          if (skipIdx.has(i) || cols[i] === undefined) return;
          const rawVal = String(cols[i]).trim();
          if (rawVal === '') return;
          details[h] = multiMetricNames.has(h.toLowerCase())
            ? rawVal.split('; ').map(s => s.trim()).filter(Boolean)
            : rawVal;
        });
        const isMatchRow = idxMatch >= 0 && String(cols[idxMatch] || '').trim() !== '';
        const url = isMatchRow ? '/api/scout' : '/api/pit';
        const body = isMatchRow
          ? {
              event_key: ev,
              match_num: String(cols[idxMatch]).trim().toUpperCase(),
              team_num: teamNum,
              position: idxPos >= 0 ? String(cols[idxPos] || '').trim() : '',
              data_json: JSON.stringify(details)
            }
          : {
              event_key: ev,
              team_num: teamNum,
              data_json: JSON.stringify(details)
            };
        try {
          await apiFetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            silent: true
          });
          if (isMatchRow) mOk++;
          else pOk++;
        } catch (err) {
          if (err?.status === 409) duplicates++;
          else if (err?.status === 423) locked++;
          else {
            errors++;
            if (!firstError) firstError = err?.message || 'Unknown error';
          }
        }
      }
      await loadD1ScoutingData(ev);
      const notes = [];
      if (duplicates) notes.push(`${duplicates} duplicate${duplicates === 1 ? '' : 's'}`);
      if (locked) notes.push(`${locked} locked/read-only`);
      if (skippedEmpty) notes.push(`${skippedEmpty} missing team`);
      if (errors) notes.push(`${errors} error${errors === 1 ? '' : 's'}${firstError ? ': ' + firstError : ''}`);
      const noteText = notes.length ? ` (${notes.join('; ')})` : '';
      const isError = errors > 0 || locked > 0 || (mOk === 0 && pOk === 0);
      showBanner(`${isError ? 'Import completed with issues:' : '✓'} Imported ${mOk} match & ${pOk} pit entries${noteText}.`, isError);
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
      document.querySelectorAll('#mainNav .nav-group.open').forEach(g => g.classList.remove('open'));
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

  // --- Admin Season Config UI ---
  let seasonActiveTab = 'scoring';
  let seasonTestSample = {};
  let seasonConfigDirty = false;
  let globalConfigDirty = false;
  let _savedSeasonSnap = null;
  let _savedSeasonSnapJson = '';
  let _savedGlobalSnap = null;
  let _savedGlobalSnapJson = '';
  const _SEASON_FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const _NUMERIC_METRIC_TYPES = ['pos_int', 'pos_dec', 'int', 'num', 'number', 'double', 'float', 'slider', 'range'];

  function _stableJson(val) {
    try { return JSON.stringify(val); } catch (_) { return ''; }
  }
  function captureSeasonSnapshot() {
    _savedSeasonSnap = deepClone({ activeSeasonKey, seasonConfigs });
    _savedSeasonSnapJson = _stableJson(_savedSeasonSnap);
  }
  function captureGlobalSnapshot() {
    _savedGlobalSnap = deepClone(getGlobalTuning());
    _savedGlobalSnapJson = _stableJson(_savedGlobalSnap);
  }
  function _pickFields(obj, fields) {
    const out = {};
    const src = (obj && typeof obj === 'object') ? obj : {};
    fields.forEach(f => { out[f] = src[f] ?? ''; });
    return out;
  }
  function getSeasonSectionDirtyMap() {
    if (!_savedSeasonSnap) captureSeasonSnapshot();
    const curCfg = getActiveSeasonConfig();
    const savedCfg = _savedSeasonSnap?.seasonConfigs?.[activeSeasonKey] || null;
    const curKeys = Object.keys(seasonConfigs || {});
    const savedKeys = Object.keys(_savedSeasonSnap?.seasonConfigs || {});
    const curB = curCfg.bindings || {};
    const savedB = savedCfg?.bindings || {};
    const curTasks = getRankedTasks(curCfg);
    const savedTasks = Array.isArray(savedCfg?.rankedTasks) ? savedCfg.rankedTasks : [];
    const curTaskChances = curTasks.map(t => ({ id: t?.id, simAutoChance: t?.simAutoChance ?? 0.25 }));
    const savedTaskChances = savedTasks.map(t => ({ id: t?.id, simAutoChance: t?.simAutoChance ?? 0.25 }));
    return {
      header: activeSeasonKey !== _savedSeasonSnap.activeSeasonKey
        || _stableJson(curKeys) !== _stableJson(savedKeys)
        || (curCfg.label || '') !== (savedCfg?.label || ''),
      scoring: _stableJson(curCfg.scoringRules || []) !== _stableJson(savedCfg?.scoringRules || []),
      roles: _stableJson(_pickFields(curB, ['problemsField', 'problemsYesValue', 'mainRoleField', 'offenseRoleValue', 'defenseRoleValue', 'speedField', 'driverSkillField']))
        !== _stableJson(_pickFields(savedB, ['problemsField', 'problemsYesValue', 'mainRoleField', 'offenseRoleValue', 'defenseRoleValue', 'speedField', 'driverSkillField'])),
      tasks: _stableJson(curTasks) !== _stableJson(savedTasks),
      auto: _stableJson(_pickFields(curB, ['autoPathField', 'hasAutoField']))
        !== _stableJson(_pickFields(savedB, ['autoPathField', 'hasAutoField'])),
      pit: _stableJson(_pickFields(curB, ['drivetrainField', 'mechanismField', 'mechanismNoneValue', 'pitCanScoreField', 'pitCapsField', 'pitPrimaryCapValue']))
        !== _stableJson(_pickFields(savedB, ['drivetrainField', 'mechanismField', 'mechanismNoneValue', 'pitCanScoreField', 'pitCapsField', 'pitPrimaryCapValue'])),
      copr: _stableJson(curCfg.tbaCoprKeys || {}) !== _stableJson(savedCfg?.tbaCoprKeys || {}),
      thresholds: _stableJson(curCfg.picklistSeasonal || {}) !== _stableJson(savedCfg?.picklistSeasonal || {}),
      leaderboard: _stableJson(curCfg.hiddenLeaderboardCols || []) !== _stableJson(savedCfg?.hiddenLeaderboardCols || [])
        || _stableJson(curCfg.customLeaderboardCols || []) !== _stableJson(savedCfg?.customLeaderboardCols || []),
      sim: _stableJson(curCfg.sim || {}) !== _stableJson(savedCfg?.sim || {})
        || _stableJson(curTaskChances) !== _stableJson(savedTaskChances)
    };
  }
  function getGlobalSectionDirtyMap() {
    if (!_savedGlobalSnap) captureGlobalSnapshot();
    const cur = getGlobalTuning();
    const sv = _savedGlobalSnap || {};
    return {
      blend: _stableJson(_pickFields(cur, ['oprBlendMaxWeight', 'oprBlendRampMatches', 'oprBlendSource', 'oprBlendCurve']))
        !== _stableJson(_pickFields(sv, ['oprBlendMaxWeight', 'oprBlendRampMatches', 'oprBlendSource', 'oprBlendCurve'])),
      trend: _stableJson(_pickFields(cur, ['trendMinMatches', 'trendWindow', 'reliabilityRecentCount', 'reliabilityRecentWeight', 'reliabilityBonusMax']))
        !== _stableJson(_pickFields(sv, ['trendMinMatches', 'trendWindow', 'reliabilityRecentCount', 'reliabilityRecentWeight', 'reliabilityBonusMax'])),
      cutoffs: _stableJson(_pickFields(cur, ['dnpProblemThreshold', 'dnpReliabilityThreshold', 'top16Cutoff', 'top32Cutoff']))
        !== _stableJson(_pickFields(sv, ['dnpProblemThreshold', 'dnpReliabilityThreshold', 'top16Cutoff', 'top32Cutoff'])),
      weights: _stableJson(cur.defaultWeights || {}) !== _stableJson(sv.defaultWeights || {})
    };
  }
  function syncDirtyBorders(scope) {
    if (scope === 'season') {
      const map = getSeasonSectionDirtyMap();
      document.querySelectorAll('[data-season-section]').forEach(el => {
        el.classList.toggle('section-dirty', Boolean(map[el.getAttribute('data-season-section')]));
      });
    } else if (scope === 'global') {
      const map = getGlobalSectionDirtyMap();
      document.querySelectorAll('[data-global-section]').forEach(el => {
        el.classList.toggle('section-dirty', Boolean(map[el.getAttribute('data-global-section')]));
      });
    }
  }
  function markSeasonConfigDirty(dirty = true) {
    if (!dirty) {
      captureSeasonSnapshot();
      seasonConfigDirty = false;
    } else {
      if (!_savedSeasonSnap) captureSeasonSnapshot();
      seasonConfigDirty = _stableJson({ activeSeasonKey, seasonConfigs }) !== _savedSeasonSnapJson;
    }
    const badge = document.getElementById('season-dirty-badge');
    if (badge) badge.style.display = seasonConfigDirty ? 'inline-block' : 'none';
    syncDirtyBorders('season');
  }
  function markGlobalConfigDirty(dirty = true) {
    if (!dirty) {
      captureGlobalSnapshot();
      globalConfigDirty = false;
    } else {
      if (!_savedGlobalSnap) captureGlobalSnapshot();
      globalConfigDirty = _stableJson(getGlobalTuning()) !== _savedGlobalSnapJson;
    }
    const badge = document.getElementById('global-dirty-badge');
    if (badge) badge.style.display = globalConfigDirty ? 'inline-block' : 'none';
    syncDirtyBorders('global');
  }
  captureSeasonSnapshot();
  captureGlobalSnapshot();
  function getFirstNumericMatchMetric() {
    const numSet = new Set(_NUMERIC_METRIC_TYPES);
    const found = scoutingMetrics.find(m => m && m.target === 'match' && numSet.has(m.type) && m.name);
    return found ? found.name : '';
  }
  function applyDefaultPicklistSliders() {
    const gt = getGlobalTuning();
    const dw = gt.defaultWeights || {};
    const clampW = (v, fb) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0, Math.min(2, n)) : fb;
    };
    const setSlider = (id, valId, v) => {
      const el = document.getElementById(id);
      if (el) el.value = String(v);
      const vEl = document.getElementById(valId);
      if (vEl) vEl.textContent = v.toFixed(1);
    };
    setSlider('pw-opr', 'pw-opr-val', clampW(dw.opr, 1));
    setSlider('pw-auto', 'pw-auto-val', clampW(dw.auto, 0));
    setSlider('pw-rel', 'pw-rel-val', clampW(dw.rel, 0));
  }
  function buildFieldDatalistHtml(id, target, fieldName) {
    if (!fieldName) return '';
    const metric = scoutingMetrics.find(m => m && m.target === target && m.name === fieldName);
    const opts = Array.isArray(metric?.options) ? metric.options : [];
    if (!opts.length) return '';
    return `<datalist id="${escHtml(id)}">${opts.map(o => `<option value="${escHtml(o)}"></option>`).join('')}</datalist>`;
  }
  function parseKvMap(str, asInt = false) {
    const out = {};
    String(str || '').split(',').forEach(pair => {
      const idx = pair.indexOf('=');
      if (idx === -1) return;
      const k = pair.slice(0, idx).trim();
      const rawV = pair.slice(idx + 1).trim();
      if (!k || _SEASON_FORBIDDEN_KEYS.has(k)) return;
      const n = asInt ? parseInt(rawV, 10) : parseFloat(rawV);
      if (Number.isFinite(n)) out[k] = n;
    });
    return out;
  }
  function formatKvMap(obj) {
    if (!obj || typeof obj !== 'object') return '';
    return Object.entries(obj).map(([k, v]) => `${k}=${v}`).join(', ');
  }
  function buildMetricOptionsHtml(target, selectedVal, allowedTypes = null) {
    const typeSet = Array.isArray(allowedTypes) && allowedTypes.length ? new Set(allowedTypes) : null;
    const names = [...new Set(
      scoutingMetrics
        .filter(m => m && m.target === target && (!typeSet || typeSet.has(m.type)))
        .map(m => m.name)
        .filter(Boolean)
    )];
    if (selectedVal && !names.includes(selectedVal)) names.unshift(selectedVal);
    return `<option value="">None (Disabled)</option>` + names.map(n =>
      `<option value="${escHtml(n)}" ${n === selectedVal ? 'selected' : ''}>${escHtml(n)}</option>`
    ).join('');
  }
  function setSeasonConfigTab(tab) {
    seasonActiveTab = (tab === 'tuning' || tab === 'leaderboard' || tab === 'sim') ? tab : 'scoring';
    renderSeasonConfig();
  }
  function toggleSeasonLeaderboardCol(key, visible) {
    const cfg = getActiveSeasonConfig();
    if (!Array.isArray(cfg.hiddenLeaderboardCols)) cfg.hiddenLeaderboardCols = [];
    const set = new Set(cfg.hiddenLeaderboardCols);
    if (visible) set.delete(key);
    else set.add(key);
    cfg.hiddenLeaderboardCols = [...set];
    markSeasonConfigDirty(true);
    persistSeasonCache();
    renderSeasonConfig();
    refreshDependentViews();
  }
  function autoHideUnboundLeaderboardCols() {
    const cfg = getActiveSeasonConfig();
    const set = new Set(Array.isArray(cfg.hiddenLeaderboardCols) ? cfg.hiddenLeaderboardCols : []);
    let added = 0;
    getAllLeaderboardColsMeta(cfg).forEach(c => {
      if (!getLeaderboardColBindingInfo(c.key, cfg).isBound && !set.has(c.key)) {
        set.add(c.key);
        added++;
      }
    });
    cfg.hiddenLeaderboardCols = [...set];
    markSeasonConfigDirty(true);
    persistSeasonCache();
    renderSeasonConfig();
    refreshDependentViews();
    const msg = document.getElementById('season-save-msg');
    if (msg) {
      msg.style.color = 'var(--muted)';
      msg.textContent = added
        ? `Hid ${added} unbound column(s). Click Save Season Config to persist in D1.`
        : 'All visible columns are currently bound.';
    }
  }
  function showAllSeasonLeaderboardCols() {
    getActiveSeasonConfig().hiddenLeaderboardCols = [];
    markSeasonConfigDirty(true);
    persistSeasonCache();
    renderSeasonConfig();
    refreshDependentViews();
  }
  function addSeasonCustomLeaderboardCol() {
    const cfg = getActiveSeasonConfig();
    if (!Array.isArray(cfg.customLeaderboardCols)) cfg.customLeaderboardCols = [];
    const existingKeys = new Set(getAllLeaderboardColsMeta(cfg).map(c => c.key));
    let key = 'custom_' + Date.now().toString(36).replace(/[^a-zA-Z0-9_-]/g, '');
    let suffix = 1;
    while (existingKeys.has(key)) {
      key = 'custom_' + Date.now().toString(36) + '_' + suffix++;
    }
    const defaultField = getFirstNumericMatchMetric();
    cfg.customLeaderboardCols.push({
      key,
      label: 'Custom Col',
      field: defaultField,
      agg: 'avg',
      matchValue: ''
    });
    applyLeaderboardColOrder();
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    renderSeasonConfig();
    refreshDependentViews();
  }
  function updateSeasonCustomLeaderboardCol(key, prop, val) {
    const cfg = getActiveSeasonConfig();
    const col = (Array.isArray(cfg.customLeaderboardCols) ? cfg.customLeaderboardCols : []).find(c => c && c.key === key);
    if (!col) return;
    col[prop] = String(val ?? '');
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (prop === 'field' && typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    if (prop === 'agg' || prop === 'field') renderSeasonConfig();
    refreshDependentViews();
  }
  function deleteSeasonCustomLeaderboardCol(key) {
    const cfg = getActiveSeasonConfig();
    if (Array.isArray(cfg.customLeaderboardCols)) {
      cfg.customLeaderboardCols = cfg.customLeaderboardCols.filter(c => c && c.key !== key);
    }
    if (Array.isArray(cfg.hiddenLeaderboardCols)) {
      cfg.hiddenLeaderboardCols = cfg.hiddenLeaderboardCols.filter(k => k !== key);
    }
    leaderboardColOrder = leaderboardColOrder.filter(k => k !== key);
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    renderSeasonConfig();
    refreshDependentViews();
  }
  function switchActiveSeason(newKey) {
    if (!newKey || !seasonConfigs[newKey]) return;
    activeSeasonKey = newKey;
    seasonTestSample = {};
    applyLeaderboardColOrder();
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    renderSeasonConfig();
    refreshDependentViews();
    const msg = document.getElementById('season-save-msg');
    if (msg) { msg.style.color = 'var(--muted)'; msg.textContent = `Switched to "${newKey}" (click Save Season Config to persist in D1).`; }
  }
  function createNewSeasonPreset() {
    const raw = prompt('New season key (e.g. 2027, 2028-offseason):', '');
    if (raw === null) return;
    const key = raw.trim();
    if (!key || _SEASON_FORBIDDEN_KEYS.has(key) || !/^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,63}$/.test(key)) {
      showGlobalError('Invalid season key. Use letters, numbers, spaces, _ or - (max 64 chars).');
      return;
    }
    if (seasonConfigs[key]) {
      showGlobalError(`Season "${key}" already exists.`);
      return;
    }
    const labelRaw = prompt(`Display name for "${key}" (optional, e.g. ${key} REBUILT):`, '');
    if (labelRaw === null) return;
    const base = deepClone(DEFAULT_SEASON_2026);
    base.label = labelRaw.trim() || key;
    seasonConfigs[key] = base;
    activeSeasonKey = key;
    seasonTestSample = {};
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    renderSeasonConfig();
    refreshDependentViews();
  }
  function cloneCurrentSeasonPreset() {
    const raw = prompt(`Clone "${activeSeasonKey}" as new season key:`, `${activeSeasonKey}-copy`);
    if (raw === null) return;
    const key = raw.trim();
    if (!key || _SEASON_FORBIDDEN_KEYS.has(key) || !/^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,63}$/.test(key)) {
      showGlobalError('Invalid season key. Use letters, numbers, spaces, _ or - (max 64 chars).');
      return;
    }
    if (seasonConfigs[key]) {
      showGlobalError(`Season "${key}" already exists.`);
      return;
    }
    const cloned = deepClone(getActiveSeasonConfig());
    cloned.label = `${cloned.label || activeSeasonKey} (Copy)`;
    seasonConfigs[key] = cloned;
    activeSeasonKey = key;
    seasonTestSample = {};
    markSeasonConfigDirty(true);
    persistSeasonCache();
    renderSeasonConfig();
    refreshDependentViews();
  }
  function deleteCurrentSeasonPreset() {
    const keys = Object.keys(seasonConfigs);
    if (keys.length <= 1) return;
    if (!confirm(`Delete season preset "${activeSeasonKey}"?`)) return;
    delete seasonConfigs[activeSeasonKey];
    activeSeasonKey = Object.keys(seasonConfigs)[0] || '2026';
    seasonTestSample = {};
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    renderSeasonConfig();
    refreshDependentViews();
  }
  function resetCurrentSeasonTo2026() {
    if (!confirm(`Reset "${activeSeasonKey}" to 2026 REBUILT defaults? (Global tuning settings will NOT be changed.)`)) return;
    seasonConfigs[activeSeasonKey] = deepClone(DEFAULT_SEASON_2026);
    seasonTestSample = {};
    applyLeaderboardColOrder();
    markSeasonConfigDirty(false);
    persistSeasonCache();
    if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    renderSeasonConfig();
    refreshDependentViews();
  }
  function exportSeasonConfigJSON() {
    const payload = {
      exportedAt: new Date().toISOString(),
      activeSeason: activeSeasonKey,
      seasonConfigs
    };
    const fname = `frc806_season_config_${activeSeasonKey.replace(/[^a-zA-Z0-9_-]/g, '_')}_${new Date().toISOString().slice(0, 10)}.json`;
    downloadBlob(JSON.stringify(payload, null, 2), fname, 'application/json');
    const msg = document.getElementById('season-save-msg');
    if (msg) { msg.style.color = 'var(--green)'; msg.textContent = `Exported ${fname}.`; }
  }
  function updateSeasonLabel(val) {
    const label = String(val || '').trim() || activeSeasonKey;
    getActiveSeasonConfig().label = label;
    markSeasonConfigDirty(true);
    persistSeasonCache();
    const sel = document.getElementById('season-select');
    if (sel) {
      const opt = [...sel.options].find(o => o.value === activeSeasonKey);
      if (opt) opt.textContent = `${activeSeasonKey} — ${label}`;
    }
  }
  function addSeasonScoringRule() {
    const cfg = getActiveSeasonConfig();
    if (!Array.isArray(cfg.scoringRules)) cfg.scoringRules = [];
    cfg.scoringRules.push({
      id: `rule_${Date.now()}`,
      label: 'New Scoring Rule',
      group: 'General',
      phase: 'teleop',
      field: getFirstNumericMatchMetric(),
      type: 'per_unit',
      weight: 1,
      optionPoints: {}
    });
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    renderSeasonConfig();
    refreshDependentViews();
  }
  function removeSeasonScoringRule(idx) {
    const cfg = getActiveSeasonConfig();
    if (!Array.isArray(cfg.scoringRules)) return;
    cfg.scoringRules.splice(idx, 1);
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    renderSeasonConfig();
    refreshDependentViews();
  }
  function updateSeasonScoringRule(idx, prop, val) {
    const cfg = getActiveSeasonConfig();
    const rule = cfg.scoringRules?.[idx];
    if (!rule) return;
    if (prop === 'weight') {
      const n = Number(val);
      rule.weight = Number.isFinite(n) ? n : 0;
    } else if (prop === 'optionPoints') {
      rule.optionPoints = parseKvMap(val, false);
    } else {
      rule[prop] = val;
    }
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (prop === 'type' || prop === 'field') renderSeasonConfig();
    else updateSeasonTestPreview();
    if (prop === 'field' && typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    refreshDependentViews();
  }
  function updateSeasonBinding(prop, val) {
    const cfg = getActiveSeasonConfig();
    if (!cfg.bindings) cfg.bindings = {};
    cfg.bindings[prop] = val;
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    refreshDependentViews();
  }
  function addSeasonRankedTask() {
    const cfg = getActiveSeasonConfig();
    if (!Array.isArray(cfg.rankedTasks)) cfg.rankedTasks = [];
    let idx = cfg.rankedTasks.length + 1;
    const existing = new Set(cfg.rankedTasks.map(t => t?.id));
    let id = `task_${idx}`;
    while (existing.has(id)) { idx++; id = `task_${idx}`; }
    cfg.rankedTasks.push({
      id,
      label: `Task ${idx}`,
      autoField: '',
      endField: '',
      pitField: '',
      ranks: { 'None': 0, 'Yes': 1 },
      simAutoChance: 0.25
    });
    applyLeaderboardColOrder();
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    renderSeasonConfig();
    refreshDependentViews();
  }
  function updateSeasonRankedTask(idx, prop, val) {
    const cfg = getActiveSeasonConfig();
    const task = Array.isArray(cfg.rankedTasks) ? cfg.rankedTasks[idx] : null;
    if (!task) return;
    if (prop === 'ranks') {
      task.ranks = parseKvMap(val, true);
    } else if (prop === 'simAutoChance') {
      const n = Number(val);
      if (Number.isFinite(n)) task.simAutoChance = Math.max(0, Math.min(1, n));
    } else {
      task[prop] = String(val || '').trim();
    }
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (prop === 'autoField' || prop === 'endField' || prop === 'pitField') {
      if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    }
    refreshDependentViews();
  }
  function deleteSeasonRankedTask(idx) {
    const cfg = getActiveSeasonConfig();
    if (!Array.isArray(cfg.rankedTasks) || !cfg.rankedTasks[idx]) return;
    const [removed] = cfg.rankedTasks.splice(idx, 1);
    const colKey = removed?.id ? `task_${removed.id}` : '';
    if (colKey) {
      if (Array.isArray(cfg.hiddenLeaderboardCols)) {
        cfg.hiddenLeaderboardCols = cfg.hiddenLeaderboardCols.filter(k => k !== colKey);
      }
      leaderboardColOrder = leaderboardColOrder.filter(k => k !== colKey);
    }
    applyLeaderboardColOrder();
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    renderSeasonConfig();
    refreshDependentViews();
  }
  function updateSeasonCoprKey(prop, val) {
    const cfg = getActiveSeasonConfig();
    if (!cfg.tbaCoprKeys) cfg.tbaCoprKeys = { auto: [], teleop: [], totalTowerFallback: '', autoTowerSubtract: '' };
    if (prop === 'auto' || prop === 'teleop') {
      cfg.tbaCoprKeys[prop] = String(val || '').split(',').map(s => s.trim()).filter(Boolean);
    } else {
      cfg.tbaCoprKeys[prop] = String(val || '').trim();
    }
    markSeasonConfigDirty(true);
    persistSeasonCache();
    refreshDependentViews();
  }
  function updateSeasonPicklistVal(prop, val) {
    const cfg = getActiveSeasonConfig();
    if (!cfg.picklistSeasonal) cfg.picklistSeasonal = {};
    const n = Number(val);
    if (Number.isFinite(n)) cfg.picklistSeasonal[prop] = n;
    markSeasonConfigDirty(true);
    persistSeasonCache();
    refreshDependentViews();
  }
  function updateGlobalTuningVal(prop, val) {
    const gt = getGlobalTuning();
    if (prop.startsWith('defaultWeights.')) {
      const wk = prop.split('.')[1];
      const n = Number(val);
      if (Number.isFinite(n)) gt.defaultWeights[wk] = n;
      applyDefaultPicklistSliders();
    } else if (prop === 'oprBlendSource' || prop === 'oprBlendCurve') {
      gt[prop] = String(val || '');
    } else {
      const n = Number(val);
      if (Number.isFinite(n)) gt[prop] = n;
    }
    markGlobalConfigDirty(true);
    persistSeasonCache();
    updateSeasonBlendPreview();
    refreshDependentViews();
  }
  function updateSeasonSimVal(prop, val) {
    const cfg = getActiveSeasonConfig();
    if (!cfg.sim) cfg.sim = {};
    const n = Number(val);
    if (Number.isFinite(n)) cfg.sim[prop] = n;
    markSeasonConfigDirty(true);
    persistSeasonCache();
  }
  function updateSeasonTestSample(field, val) {
    seasonTestSample[field] = val;
    updateSeasonTestPreview();
  }
  function updateSeasonTestPreview() {
    const el = document.getElementById('season-test-preview');
    if (!el) return;
    const cfg = getActiveSeasonConfig();
    const res = evaluateMatchScore(seasonTestSample, cfg);
    el.innerHTML = `Auto: <strong>${res.auto.toFixed(1)}</strong> pts · Teleop: <strong>${res.tele.toFixed(1)}</strong> pts · Total: <strong>${res.total.toFixed(1)}</strong> pts`;
  }
  function updateSeasonBlendPreview() {
    const el = document.getElementById('global-blend-preview') || document.getElementById('season-blend-preview');
    if (!el) return;
    const gt = getGlobalTuning();
    if (gt.oprBlendSource === 'scouting_only') {
      el.innerHTML = 'External blending disabled — <strong>100% Scouting / 0% External</strong> for all match counts.';
      return;
    }
    const counts = [1, 2, 3, 4, 6, 8];
    const chips = counts.map(n => {
      const w = computeBlendWeight(n, gt);
      const extPct = Math.round(w * 100);
      const scPct = 100 - extPct;
      return `<span class="badge" style="background:var(--surface); border:1px solid var(--border); padding:0.2rem 0.45rem;">${n}m: <strong>${scPct}%</strong> sc / <strong>${extPct}%</strong> ext</span>`;
    }).join(' ');
    el.innerHTML = chips;
  }
  async function saveSeasonConfigToD1() {
    const msg = document.getElementById('season-save-msg');
    if (msg) { msg.style.color = 'var(--muted)'; msg.textContent = 'Saving season config to D1...'; }
    persistSeasonCache();
    try {
      await apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          active_season: activeSeasonKey,
          season_configs: seasonConfigs
        })
      });
      markSeasonConfigDirty(false);
      if (msg) { msg.style.color = 'var(--green)'; msg.textContent = `Saved season config "${activeSeasonKey}" to D1.`; }
      if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
      refreshDependentViews();
    } catch (err) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = err?.message || 'Failed to save season config.'; }
    }
  }
  async function saveGlobalConfigToD1() {
    const msg = document.getElementById('global-save-msg');
    if (msg) { msg.style.color = 'var(--muted)'; msg.textContent = 'Saving global config to D1...'; }
    persistSeasonCache();
    try {
      await apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          global_tuning: globalTuning
        })
      });
      markGlobalConfigDirty(false);
      if (msg) { msg.style.color = 'var(--green)'; msg.textContent = 'Saved global config to D1.'; }
      if (typeof applyDefaultPicklistSliders === 'function') applyDefaultPicklistSliders();
      refreshDependentViews();
    } catch (err) {
      if (msg) { msg.style.color = 'var(--red)'; msg.textContent = err?.message || 'Failed to save global config.'; }
    }
  }
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && String(e.key || '').toLowerCase() === 's') {
      if (typeof isViewActive === 'function' && isViewActive('admin-season')) {
        e.preventDefault();
        saveSeasonConfigToD1();
      } else if (typeof isViewActive === 'function' && isViewActive('admin-global')) {
        e.preventDefault();
        saveGlobalConfigToD1();
      }
    }
  });

  function renderSeasonConfig() {
    const root = document.getElementById('admin-season-content');
    if (!root) return;
    const cfg = getActiveSeasonConfig();
    const b = cfg.bindings || {};
    const copr = cfg.tbaCoprKeys || { auto: [], teleop: [], totalTowerFallback: '', autoTowerSubtract: '' };
    const ps = cfg.picklistSeasonal || {};
    const sim = cfg.sim || {};
    const gt = getGlobalTuning();
    const keys = Object.keys(seasonConfigs);
    const rules = Array.isArray(cfg.scoringRules) ? cfg.scoringRules : [];

    // Seed sample inputs cleanly if missing
    rules.forEach(r => {
      if (!r || !r.field || Object.hasOwn(seasonTestSample, r.field)) return;
      if (r.type === 'option_map') {
        const firstOpt = Object.keys(r.optionPoints || {})[0] || '';
        seasonTestSample[r.field] = firstOpt;
      } else {
        seasonTestSample[r.field] = 10;
      }
    });

    const tabBtnStyle = (t) => seasonActiveTab === t
      ? 'background:var(--accent); color:var(--accent-text, #000); font-weight:700;'
      : '';

    const seasonOpts = keys.map(k =>
      `<option value="${escHtml(k)}" ${k === activeSeasonKey ? 'selected' : ''}>${escHtml(k)} — ${escHtml(seasonConfigs[k]?.label || k)}</option>`
    ).join('');
    const scopeBadge = (label, isGlobal) =>
      `<span class="badge ${isGlobal ? 'badge-warn' : ''}" style="font-size:0.68rem; vertical-align:middle; margin-left:0.35rem;">${escHtml(label)}</span>`;

    let bodyHtml = '';
    if (seasonActiveTab === 'scoring') {
      const grouped = new Map();
      rules.forEach((r, i) => {
        const g = String(r?.group || 'General').trim() || 'General';
        if (!grouped.has(g)) grouped.set(g, []);
        grouped.get(g).push({ r, i });
      });
      const rulesHtml = rules.length ? `
        <div style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:0.82rem; min-width:720px;">
            <thead>
              <tr class="muted" style="text-align:left; border-bottom:1px solid var(--border); font-size:0.75rem; text-transform:uppercase; letter-spacing:0.04em;">
                <th style="padding:0.4rem 0.35rem;">Rule Label</th>
                <th style="padding:0.4rem 0.35rem;">Group</th>
                <th style="padding:0.4rem 0.35rem;">Phase</th>
                <th style="padding:0.4rem 0.35rem;">Form Question</th>
                <th style="padding:0.4rem 0.35rem;">Type</th>
                <th style="padding:0.4rem 0.35rem;">Weight / Option=Pts</th>
                <th style="padding:0.4rem 0.35rem; text-align:right;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${[...grouped.entries()].map(([gName, items]) => `
                <tr style="background:var(--surface-2);">
                  <td colspan="7" style="padding:0.3rem 0.5rem; font-size:0.74rem; font-weight:700; text-transform:uppercase; letter-spacing:0.05em; color:var(--muted);">${escHtml(gName)}</td>
                </tr>
                ${items.map(({ r, i }) => `
                  <tr class="season-rule-row" data-rule-idx="${i}" style="border-bottom:1px solid var(--border);">
                    <td style="padding:0.4rem 0.3rem;"><input type="text" value="${escHtml(r.label || '')}" placeholder="Rule label" oninput="updateSeasonScoringRule(${i}, 'label', this.value)" style="width:130px; margin:0;" /></td>
                    <td style="padding:0.4rem 0.3rem;"><input type="text" value="${escHtml(r.group || 'General')}" placeholder="e.g. Coral" onchange="updateSeasonScoringRule(${i}, 'group', this.value); renderSeasonConfig();" style="width:95px; margin:0;" title="Game piece / category group" /></td>
                    <td style="padding:0.4rem 0.3rem;"><select onchange="updateSeasonScoringRule(${i}, 'phase', this.value)" style="width:auto; margin:0;">
                      <option value="auto" ${r.phase === 'auto' ? 'selected' : ''}>Auto</option>
                      <option value="teleop" ${r.phase !== 'auto' ? 'selected' : ''}>Teleop</option>
                    </select></td>
                    <td style="padding:0.4rem 0.3rem;"><select onchange="updateSeasonScoringRule(${i}, 'field', this.value)" style="width:auto; max-width:190px; margin:0;">${buildMetricOptionsHtml('match', r.field || '', r.type === 'option_map' ? ['single', 'multi', 'text'] : _NUMERIC_METRIC_TYPES)}</select></td>
                    <td style="padding:0.4rem 0.3rem;"><select onchange="updateSeasonScoringRule(${i}, 'type', this.value)" style="width:auto; margin:0;">
                      <option value="per_unit" ${r.type !== 'option_map' ? 'selected' : ''}>Per Unit</option>
                      <option value="option_map" ${r.type === 'option_map' ? 'selected' : ''}>Option Map</option>
                    </select></td>
                    <td style="padding:0.4rem 0.3rem;">${r.type === 'option_map'
                      ? `<input type="text" class="season-rule-opts" value="${escHtml(formatKvMap(r.optionPoints))}" placeholder="Level 1=10, Level 2=20" oninput="updateSeasonScoringRule(${i}, 'optionPoints', this.value)" style="width:100%; min-width:170px; margin:0;" />`
                      : `<input type="number" step="0.1" class="season-rule-weight" value="${escHtml(r.weight ?? 1)}" oninput="updateSeasonScoringRule(${i}, 'weight', this.value)" style="width:80px; margin:0;" />`}</td>
                    <td style="padding:0.4rem 0.3rem; text-align:right;"><button type="button" class="btn btn-secondary btn-sm" onclick="removeSeasonScoringRule(${i})">Remove</button></td>
                  </tr>
                `).join('')}
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<p class="muted" style="font-size:0.85rem;">No scoring rules configured.</p>';

      const seenSampleFields = new Set();
      const sampleInputsHtml = rules.filter(r => {
        if (!r || !r.field || seenSampleFields.has(r.field)) return false;
        seenSampleFields.add(r.field);
        return true;
      }).map(r => `
        <label style="display:flex; flex-direction:column; gap:0.2rem; font-size:0.8rem; margin:0;">
          <span>${escHtml(r.label || r.field)} <span class="muted">(${r.phase})</span></span>
          <input type="${r.type === 'option_map' ? 'text' : 'number'}" data-sample-field="${escHtml(r.field)}" value="${escHtml(seasonTestSample[r.field] ?? '')}" placeholder="${r.type === 'option_map' ? 'e.g. Level 1 or Park, Trap' : ''}" oninput="updateSeasonTestSample(this.dataset.sampleField, this.value)" style="margin:0; padding:0.3rem 0.5rem;" />
        </label>
      `).join('');
      const rankedTasks = getRankedTasks(cfg);
      const rankedTasksHtml = rankedTasks.length
        ? rankedTasks.map((t, idx) => `
          <div class="season-task-card" data-task-idx="${idx}" style="border:1px solid var(--border); border-radius:8px; padding:0.75rem; background:var(--surface-2); margin-bottom:0.65rem;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.5rem; flex-wrap:wrap;">
              <strong style="font-size:0.88rem;">${escHtml(t.label || t.id)} <span class="muted" style="font-weight:400; font-size:0.76rem;">(${escHtml(t.id)})</span></strong>
              <button type="button" class="btn btn-secondary btn-sm" onclick="deleteSeasonRankedTask(${idx})">Delete Task</button>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(210px, 1fr)); gap:0.65rem;">
              <label style="font-size:0.82rem; margin:0;">Task Label<input type="text" value="${escHtml(t.label || '')}" placeholder="Climb, Hang, Barge, Trap" onchange="updateSeasonRankedTask(${idx}, 'label', this.value); renderSeasonConfig();" /></label>
              <label style="font-size:0.82rem; margin:0;">Endgame / Match Field<select onchange="updateSeasonRankedTask(${idx}, 'endField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('match', t.endField || '', ['single', 'text'])}</select></label>
              <label style="font-size:0.82rem; margin:0;">Auto Field (optional)<select onchange="updateSeasonRankedTask(${idx}, 'autoField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('match', t.autoField || '', ['single', 'text'])}</select></label>
              <label style="font-size:0.82rem; margin:0;">Pit Max Field (optional)<select onchange="updateSeasonRankedTask(${idx}, 'pitField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('pit', t.pitField || '', ['single', 'text'])}</select></label>
              <label style="font-size:0.82rem; margin:0;">Option Ranks (Option=Rank)<input type="text" value="${escHtml(formatKvMap(t.ranks))}" placeholder="None=0, Level 1=1" oninput="updateSeasonRankedTask(${idx}, 'ranks', this.value)" /></label>
            </div>
          </div>
        `).join('')
        : '<p class="muted" style="font-size:0.84rem; margin:0;">No ranked tasks configured. Click <strong>+ Add Ranked Task</strong> to track an optional endgame or special task (e.g. Climb, Barge, Trap).</p>';
      const probDl = buildFieldDatalistHtml('dl-problems-val', 'match', b.problemsField);
      const roleDl = buildFieldDatalistHtml('dl-role-val', 'match', b.mainRoleField);
      const mechDl = buildFieldDatalistHtml('dl-mech-val', 'match', b.mechanismField);
      const pitCapsDl = buildFieldDatalistHtml('dl-pitcaps-val', 'pit', b.pitCapsField);

      bodyHtml = `
        ${probDl}${roleDl}${mechDl}${pitCapsDl}
        <div class="card" data-season-section="scoring" style="margin-bottom:1rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.5rem;">
            <h3 style="margin:0;">Scouting OPR Scoring Rules${scopeBadge('Season', false)}</h3>
            <button type="button" class="btn btn-secondary btn-sm" onclick="addSeasonScoringRule()">+ Add Rule</button>
          </div>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.65rem 0;">Group rules by game piece (e.g. <code>Coral</code>, <code>Algae</code>, <code>Endgame</code>). Option Map supports both single-choice and multi-select checkboxes (sums all selected options).</p>
          <div style="margin-bottom:0.85rem;">${rulesHtml}</div>
          <div style="background:var(--surface-2); border:1px solid var(--border); border-radius:8px; padding:0.75rem;">
            <strong style="font-size:0.88rem;">Test Calculation Preview</strong>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(150px, 1fr)); gap:0.5rem; margin:0.5rem 0;">${sampleInputsHtml}</div>
            <div id="season-test-preview" style="font-size:0.9rem;"></div>
          </div>
        </div>

        <div class="card" data-season-section="roles" style="margin-bottom:1rem;">
          <h3 style="margin:0 0 0.25rem 0;">Match Analytics &amp; Roles${scopeBadge('Season', false)}</h3>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Select <code>None (Disabled)</code> to unlock a question in the Form Builder and skip that metric gracefully.</p>
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:0.65rem;">
            <label style="font-size:0.82rem; margin:0;">Problems / Reliability (Match)<select id="bind-problemsField" onchange="updateSeasonBinding('problemsField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('match', b.problemsField || '', ['single', 'text'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Problem "Yes" Value<input type="text" list="dl-problems-val" value="${escHtml(b.problemsYesValue || 'Yes')}" oninput="updateSeasonBinding('problemsYesValue', this.value)" /></label>
            <label style="font-size:0.82rem; margin:0;">Primary Role (Match)<select id="bind-mainRoleField" onchange="updateSeasonBinding('mainRoleField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('match', b.mainRoleField || '', ['single', 'text'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Offense Role Values (comma-sep)<input type="text" list="dl-role-val" value="${escHtml(b.offenseRoleValue || '')}" placeholder="Shooting, Coral, Algae" oninput="updateSeasonBinding('offenseRoleValue', this.value)" /></label>
            <label style="font-size:0.82rem; margin:0;">Defense Role Values (comma-sep)<input type="text" list="dl-role-val" value="${escHtml(b.defenseRoleValue || '')}" placeholder="Defense/Ferry" oninput="updateSeasonBinding('defenseRoleValue', this.value)" /></label>
            <label style="font-size:0.82rem; margin:0;">Speed Rating (Match)<select id="bind-speedField" onchange="updateSeasonBinding('speedField', this.value)">${buildMetricOptionsHtml('match', b.speedField || '', [..._NUMERIC_METRIC_TYPES, 'single'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Driver Skill (Match)<select id="bind-driverSkillField" onchange="updateSeasonBinding('driverSkillField', this.value)">${buildMetricOptionsHtml('match', b.driverSkillField || '', _NUMERIC_METRIC_TYPES)}</select></label>
          </div>
        </div>

        <div class="card" data-season-section="tasks" style="margin-bottom:1rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.35rem;">
            <h3 style="margin:0;">Optional Ranked Tasks${scopeBadge('Season', false)}</h3>
            <button type="button" class="btn btn-secondary btn-sm" onclick="addSeasonRankedTask()">+ Add Ranked Task</button>
          </div>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Track zero, one, or multiple ranked tasks (e.g. Climb, Barge, Trap). Deleting a task removes its column and badge everywhere and unlocks its Form Builder fields.</p>
          ${rankedTasksHtml}
        </div>

        <div class="card" data-season-section="auto" style="margin-bottom:1rem;">
          <h3 style="margin:0 0 0.25rem 0;">Auto Path &amp; Check${scopeBadge('Season', false)}</h3>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Bindings for autonomous field path drawing and checking whether a team ran an auto.</p>
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:0.65rem;">
            <label style="font-size:0.82rem; margin:0;">Auto Path Drawing (Match)<select id="bind-autoPathField" onchange="updateSeasonBinding('autoPathField', this.value)">${buildMetricOptionsHtml('match', b.autoPathField || '', ['field'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Has Auto Check (Match)<select id="bind-hasAutoField" onchange="updateSeasonBinding('hasAutoField', this.value)">${buildMetricOptionsHtml('match', b.hasAutoField || '', ['single', 'text'])}</select></label>
          </div>
        </div>

        <div class="card" data-season-section="pit" style="margin-bottom:1rem;">
          <h3 style="margin:0 0 0.25rem 0;">Pit vs. Match Consistency${scopeBadge('Season', false)}</h3>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Fields compared between Pit Scouting and Match Scouting to flag mismatches in Insights.</p>
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:0.65rem;">
            <label style="font-size:0.82rem; margin:0;">Drivetrain Type (Match/Pit)<select id="bind-drivetrainField" onchange="updateSeasonBinding('drivetrainField', this.value)">${buildMetricOptionsHtml('match', b.drivetrainField || '', ['single', 'text'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Mechanism / Shooter (Match/Pit)<select id="bind-mechanismField" onchange="updateSeasonBinding('mechanismField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('match', b.mechanismField || '', ['single', 'text'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Mechanism "None" Value<input type="text" list="dl-mech-val" value="${escHtml(b.mechanismNoneValue || '')}" oninput="updateSeasonBinding('mechanismNoneValue', this.value)" /></label>
            <label style="font-size:0.82rem; margin:0;">Pit Can Score<select id="bind-pitCanScoreField" onchange="updateSeasonBinding('pitCanScoreField', this.value)">${buildMetricOptionsHtml('pit', b.pitCanScoreField || '', ['single', 'text'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Pit Capabilities<select id="bind-pitCapsField" onchange="updateSeasonBinding('pitCapsField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('pit', b.pitCapsField || '', ['multi', 'single', 'text'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Pit Primary Capability Value<input type="text" list="dl-pitcaps-val" value="${escHtml(b.pitPrimaryCapValue || '')}" oninput="updateSeasonBinding('pitPrimaryCapValue', this.value)" /></label>
          </div>
        </div>
      `;
    } else if (seasonActiveTab === 'tuning') {
      bodyHtml = `
        <div class="card" data-season-section="copr" style="margin-bottom:1rem;">
          <h3 style="margin:0 0 0.25rem 0;">Seasonal TBA COPR Keys${scopeBadge('Season', false)}</h3>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Component OPR keys returned by The Blue Alliance for this game's Auto and Teleop split.</p>
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(240px, 1fr)); gap:0.65rem;">
            <label style="font-size:0.82rem; margin:0;">Auto COPR Keys (comma-sep)<input type="text" value="${escHtml((copr.auto || []).join(', '))}" oninput="updateSeasonCoprKey('auto', this.value)" /></label>
            <label style="font-size:0.82rem; margin:0;">Teleop COPR Keys (comma-sep)<input type="text" value="${escHtml((copr.teleop || []).join(', '))}" oninput="updateSeasonCoprKey('teleop', this.value)" /></label>
            <label style="font-size:0.82rem; margin:0;">Total Tower Fallback Key<input type="text" value="${escHtml(copr.totalTowerFallback || '')}" oninput="updateSeasonCoprKey('totalTowerFallback', this.value)" /></label>
            <label style="font-size:0.82rem; margin:0;">Auto Tower Subtract Key<input type="text" value="${escHtml(copr.autoTowerSubtract || '')}" oninput="updateSeasonCoprKey('autoTowerSubtract', this.value)" /></label>
          </div>
        </div>
        <div class="card" data-season-section="thresholds">
          <h3 style="margin:0 0 0.25rem 0;">Seasonal Picklist Thresholds${scopeBadge('Season', false)}</h3>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Point thresholds that scale with this game's scoring range. Shared blending, reliability, and Auto-DNP settings live in the <strong>Global Config</strong> tab.</p>
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:0.65rem;">
            <label style="font-size:0.82rem; margin:0;">Trend Arrow Threshold (pts)<input type="number" step="0.5" value="${escHtml(ps.trendDeltaThreshold ?? 2)}" oninput="updateSeasonPicklistVal('trendDeltaThreshold', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Diff needed for up/down arrow.</small></label>
            <label style="font-size:0.82rem; margin:0;">Defense Auto-Sort Cutoff<input type="number" step="0.5" value="${escHtml(ps.defScoreCutoff ?? -5)}" oninput="updateSeasonPicklistVal('defScoreCutoff', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Negative = fewer pts allowed than median.</small></label>
          </div>
        </div>
      `;
    } else if (seasonActiveTab === 'leaderboard') {
      const hidden = new Set(Array.isArray(cfg.hiddenLeaderboardCols) ? cfg.hiddenLeaderboardCols : []);
      const bMap = {
        reliability: { prop: 'problemsField', types: ['single', 'text'] },
        driveSkill: { prop: 'driverSkillField', types: _NUMERIC_METRIC_TYPES },
        speedAvg: { prop: 'speedField', types: [..._NUMERIC_METRIC_TYPES, 'single'] }
      };
      const lbRows = getOrderedLeaderboardCols(cfg).map(c => {
        const info = getLeaderboardColBindingInfo(c.key, cfg);
        const lbl = getLeaderboardColDisplayLabel(c, cfg);
        const isVisible = !hidden.has(c.key);
        const statusHtml = !isVisible
          ? '<span class="badge muted">Hidden</span>'
          : (info.isBound
            ? '<span class="badge badge-ok">Active</span>'
            : '<span class="badge badge-warn">Unbound</span>');
        const bindSpec = bMap[c.key];
        const isCustom = Boolean(c.isCustom);
        const isTask = Boolean(c.isRankedTask);
        const bindingCellHtml = isCustom
          ? `<div style="display:flex; flex-wrap:wrap; gap:0.3rem; align-items:center;">
              <select data-col-key="${escHtml(c.key)}" onchange="updateSeasonCustomLeaderboardCol(this.dataset.colKey, 'field', this.value)" style="width:auto; max-width:170px; margin:0; padding:0.25rem 1.85rem 0.25rem 0.4rem; font-size:0.8rem;">${buildMetricOptionsHtml('match', c.field || '')}</select>
              <select data-col-key="${escHtml(c.key)}" onchange="updateSeasonCustomLeaderboardCol(this.dataset.colKey, 'agg', this.value)" style="width:auto; margin:0; padding:0.25rem 1.85rem 0.25rem 0.4rem; font-size:0.8rem;">
                <option value="avg" ${c.agg === 'avg' ? 'selected' : ''}>Avg</option>
                <option value="max" ${c.agg === 'max' ? 'selected' : ''}>Max</option>
                <option value="sum" ${c.agg === 'sum' ? 'selected' : ''}>Sum</option>
                <option value="pct" ${c.agg === 'pct' ? 'selected' : ''}>% Match</option>
              </select>
              ${c.agg === 'pct' ? `<input type="text" data-col-key="${escHtml(c.key)}" value="${escHtml(c.matchValue || '')}" placeholder="value (e.g. Yes)" oninput="updateSeasonCustomLeaderboardCol(this.dataset.colKey, 'matchValue', this.value)" style="width:110px; margin:0; padding:0.25rem 0.4rem; font-size:0.8rem;" />` : ''}
            </div>`
          : (isTask
            ? `<select class="season-lb-bind" data-task-idx="${c.taskIdx}" onchange="updateSeasonRankedTask(Number(this.dataset.taskIdx), 'endField', this.value); renderSeasonConfig();" style="width:auto; max-width:210px; margin:0; padding:0.25rem 1.85rem 0.25rem 0.45rem; font-size:0.8rem;">${buildMetricOptionsHtml('match', c.task?.endField || '', ['single', 'text'])}</select>`
            : (bindSpec
              ? `<select class="season-lb-bind" data-col-key="${escHtml(c.key)}" data-bind-prop="${escHtml(bindSpec.prop)}" onchange="updateSeasonBinding(this.dataset.bindProp, this.value); renderSeasonConfig();" style="width:auto; max-width:210px; margin:0; padding:0.25rem 1.85rem 0.25rem 0.45rem; font-size:0.8rem;">${buildMetricOptionsHtml('match', b[bindSpec.prop] || '', bindSpec.types)}</select>`
              : escHtml(info.sourceLabel)));
        const labelCellHtml = isCustom
          ? `<input type="text" data-col-key="${escHtml(c.key)}" value="${escHtml(c.label || '')}" placeholder="Column name" oninput="updateSeasonCustomLeaderboardCol(this.dataset.colKey, 'label', this.value)" style="width:130px; margin:0; padding:0.25rem 0.4rem; font-size:0.82rem;" /> <span class="badge" style="font-size:0.68rem;">Custom</span>`
          : (isTask
            ? `<strong>${escHtml(lbl)}</strong> <span class="badge" style="font-size:0.68rem;">Task</span>`
            : `<strong>${escHtml(lbl)}</strong> <span class="muted" style="font-size:0.75rem;">(${escHtml(c.key)})</span>`);
        const isCore = c.key === 'num' || c.key === 'name';
        const actionBtn = isCore
          ? '<span class="muted" style="font-size:0.75rem;">Core</span>'
          : (isCustom
            ? `<button type="button" class="btn btn-secondary btn-sm" data-col-key="${escHtml(c.key)}" onclick="deleteSeasonCustomLeaderboardCol(this.dataset.colKey)">Delete</button>`
            : (isTask
              ? `<button type="button" class="btn btn-secondary btn-sm" data-task-idx="${c.taskIdx}" onclick="deleteSeasonRankedTask(Number(this.dataset.taskIdx))">Delete</button>`
              : '<span class="muted" style="font-size:0.75rem;">Built-in</span>'));
        return `
          <tr style="border-bottom:1px solid var(--border); ${isVisible ? '' : 'opacity:0.65;'}">
            <td style="padding:0.45rem 0.5rem;">${labelCellHtml}</td>
            <td style="padding:0.45rem 0.5rem; font-size:0.82rem;">${bindingCellHtml}</td>
            <td style="padding:0.45rem 0.5rem;">${statusHtml}</td>
            <td style="padding:0.45rem 0.5rem; text-align:center;">
              <input type="checkbox" class="season-lb-toggle" data-col-key="${escHtml(c.key)}" ${(isVisible && info.isBound) ? 'checked' : ''} ${(isCore || !info.isBound) ? 'disabled' : ''} onchange="toggleSeasonLeaderboardCol(this.dataset.colKey, this.checked)" style="width:auto; margin:0; cursor:${(isCore || !info.isBound) ? 'not-allowed' : 'pointer'};" />
            </td>
            <td style="padding:0.45rem 0.5rem; text-align:right;">${actionBtn}</td>
          </tr>
        `;
      }).join('');
      bodyHtml = `
        <div class="card" data-season-section="leaderboard">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.65rem;">
            <div>
              <h3 style="margin:0 0 0.2rem 0;">Leaderboard Columns &amp; Bindings${scopeBadge('Season', false)}</h3>
              <p class="muted" style="font-size:0.82rem; margin:0;">Bind scouting/optional columns directly to Form Builder questions, add custom columns (appended last by default), or toggle visibility using the checkboxes.</p>
            </div>
            <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
              <button type="button" class="btn btn-sm" onclick="addSeasonCustomLeaderboardCol()">+ Add Column</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="autoHideUnboundLeaderboardCols()">Auto-Hide Unbound Columns</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="showAllSeasonLeaderboardCols()">Show All Columns</button>
            </div>
          </div>
          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:0.84rem; min-width:600px;">
              <thead>
                <tr class="muted" style="text-align:left; border-bottom:1px solid var(--border); font-size:0.75rem; text-transform:uppercase; letter-spacing:0.04em;">
                  <th style="padding:0.4rem 0.5rem;">Column</th>
                  <th style="padding:0.4rem 0.5rem;">Data Source / Binding</th>
                  <th style="padding:0.4rem 0.5rem;">Status</th>
                  <th style="padding:0.4rem 0.5rem; text-align:center;">Visible</th>
                  <th style="padding:0.4rem 0.5rem; text-align:right;">Type / Action</th>
                </tr>
              </thead>
              <tbody>${lbRows}</tbody>
            </table>
          </div>
        </div>
      `;
    } else {
      const simTaskInputs = getRankedTasks(cfg).map((t, idx) =>
        String(t.autoField || '').trim()
          ? `<label style="font-size:0.82rem; margin:0;">Auto ${escHtml(t.label || t.id)} Chance (0–1)<input type="number" min="0" max="1" step="0.05" value="${escHtml(t.simAutoChance ?? 0.25)}" oninput="updateSeasonRankedTask(${idx}, 'simAutoChance', this.value)" /></label>`
          : ''
      ).join('');
      bodyHtml = `
        <div class="card" data-season-section="sim">
          <h3 style="margin-top:0;">Simulation Mode Tuning${scopeBadge('Season', false)}</h3>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Ranges used when generating synthetic test matches in Sim Mode.</p>
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(200px, 1fr)); gap:0.65rem;">
            ${simTaskInputs}
            <label style="font-size:0.82rem; margin:0;">Auto Primary Min<input type="number" min="0" value="${escHtml(sim.autoPrimaryMin ?? 0)}" oninput="updateSeasonSimVal('autoPrimaryMin', this.value)" /></label>
            <label style="font-size:0.82rem; margin:0;">Auto Primary Max<input type="number" min="0" value="${escHtml(sim.autoPrimaryMax ?? 30)}" oninput="updateSeasonSimVal('autoPrimaryMax', this.value)" /></label>
            <label style="font-size:0.82rem; margin:0;">Teleop Primary Min<input type="number" min="0" value="${escHtml(sim.telePrimaryMin ?? 0)}" oninput="updateSeasonSimVal('telePrimaryMin', this.value)" /></label>
            <label style="font-size:0.82rem; margin:0;">Teleop Primary Max<input type="number" min="0" value="${escHtml(sim.telePrimaryMax ?? 120)}" oninput="updateSeasonSimVal('telePrimaryMax', this.value)" /></label>
          </div>
        </div>
      `;
    }

    root.innerHTML = `
      <div class="card" data-season-section="header" style="margin-bottom:1rem;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.75rem; margin-bottom:0.75rem;">
          <div>
            <h2 style="margin:0 0 0.25rem 0;">Season Config <span id="season-dirty-badge" class="badge badge-warn" style="display:${seasonConfigDirty ? 'inline-block' : 'none'}; font-size:0.72rem; vertical-align:middle; margin-left:0.35rem;">Unsaved changes</span></h2>
            <p class="muted" style="font-size:0.86rem; margin:0;">Customize scoring rules, analytics field bindings, TBA COPR keys, leaderboard columns, and simulation defaults per season. Shared tuning lives in <strong>Global Config</strong>. Press <code>Ctrl+S</code> to save.</p>
          </div>
          <div style="display:flex; gap:0.4rem; flex-wrap:wrap; align-items:center;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="exportSeasonConfigJSON()">Export JSON</button>
            <label class="btn btn-secondary btn-sm" style="cursor:pointer; display:inline-flex; align-items:center; margin:0;">Import JSON <input type="file" id="season-import-file" accept=".json,application/json" onchange="importSeasonConfigJSON(this)" class="sr-only" /></label>
            <button type="button" class="btn btn-sm" onclick="saveSeasonConfigToD1()">Save Season Config</button>
          </div>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center; margin-bottom:0.75rem;">
          <select id="season-select" onchange="switchActiveSeason(this.value)" style="width:auto; min-width:200px; margin:0;">${seasonOpts}</select>
          <input type="text" id="season-label-input" value="${escHtml(cfg.label || activeSeasonKey)}" placeholder="Season label" oninput="updateSeasonLabel(this.value)" style="width:180px; margin:0;" />
          <button type="button" class="btn btn-secondary btn-sm" onclick="createNewSeasonPreset()">+ New Season</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="cloneCurrentSeasonPreset()">Clone Current</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="deleteCurrentSeasonPreset()" ${keys.length <= 1 ? 'disabled' : ''}>Delete Season</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="resetCurrentSeasonTo2026()">Reset to 2026 Default</button>
        </div>
        <div id="season-save-msg" class="muted" style="font-size:0.84rem; margin-bottom:0.65rem;"></div>
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" style="${tabBtnStyle('scoring')}" onclick="setSeasonConfigTab('scoring')">Scoring &amp; Bindings</button>
          <button type="button" class="btn btn-secondary btn-sm" style="${tabBtnStyle('tuning')}" onclick="setSeasonConfigTab('tuning')">TBA &amp; Thresholds</button>
          <button type="button" class="btn btn-secondary btn-sm" style="${tabBtnStyle('leaderboard')}" onclick="setSeasonConfigTab('leaderboard')">Leaderboard Columns</button>
          <button type="button" class="btn btn-secondary btn-sm" style="${tabBtnStyle('sim')}" onclick="setSeasonConfigTab('sim')">Simulation Tuning</button>
        </div>
      </div>
      ${bodyHtml}
    `;
    updateSeasonTestPreview();
    syncDirtyBorders('season');
  }

  function importSeasonConfigJSON(input) {
    const file = input?.files?.[0];
    if (!file) return;
    const msgEl = document.getElementById('season-save-msg');
    const reader = new FileReader();
    reader.onerror = () => {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'Failed to read JSON file.'; }
      input.value = '';
    };
    reader.onload = e => {
      try {
        const raw = JSON.parse(e.target.result);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          throw new Error('Config JSON must be an object.');
        }
        const wrapper = (raw.seasonConfig && typeof raw.seasonConfig === 'object' && !Array.isArray(raw.seasonConfig)) ? raw.seasonConfig : raw;
        const cfgsObj = (wrapper.seasonConfigs && typeof wrapper.seasonConfigs === 'object' && !Array.isArray(wrapper.seasonConfigs))
          ? wrapper.seasonConfigs
          : ((wrapper.season_configs && typeof wrapper.season_configs === 'object' && !Array.isArray(wrapper.season_configs)) ? wrapper.season_configs : null);
        const gtObj = (wrapper.globalTuning && typeof wrapper.globalTuning === 'object' && !Array.isArray(wrapper.globalTuning))
          ? wrapper.globalTuning
          : ((wrapper.global_tuning && typeof wrapper.global_tuning === 'object' && !Array.isArray(wrapper.global_tuning)) ? wrapper.global_tuning : null);
        const activeKey = typeof wrapper.activeSeason === 'string' ? wrapper.activeSeason.trim()
          : (typeof wrapper.active_season === 'string' ? wrapper.active_season.trim() : '');
        const validSeasonKeyRe = /^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,63}$/;
        let summary = '';
        if (cfgsObj && Object.keys(cfgsObj).length) {
          const next = {};
          Object.entries(cfgsObj).forEach(([k, v]) => {
            const tk = typeof k === 'string' ? k.trim() : '';
            if (tk && !_SEASON_FORBIDDEN_KEYS.has(tk) && validSeasonKeyRe.test(tk) && v && typeof v === 'object' && !Array.isArray(v)) {
              next[tk] = mergeSeasonConfig(v);
            }
          });
          if (!Object.keys(next).length) throw new Error('No valid season presets found in seasonConfigs.');
          seasonConfigs = next;
          if (activeKey && seasonConfigs[activeKey]) activeSeasonKey = activeKey;
          else if (!seasonConfigs[activeSeasonKey]) activeSeasonKey = Object.keys(seasonConfigs)[0];
          const gtNote = gtObj ? ' (Global Config unchanged — import in Global Config if needed.)' : '';
          summary = `Imported ${Object.keys(next).length} season preset(s) (active: "${activeSeasonKey}"). Click Save Season Config to persist in D1.${gtNote}`;
        } else if (Array.isArray(wrapper.scoringRules) || wrapper.bindings || wrapper.tbaCoprKeys || wrapper.picklistSeasonal || wrapper.sim) {
          const rawTargetKey = (typeof wrapper.key === 'string' && wrapper.key.trim()) ? wrapper.key.trim() : activeSeasonKey;
          if (_SEASON_FORBIDDEN_KEYS.has(rawTargetKey) || !validSeasonKeyRe.test(rawTargetKey)) {
            throw new Error('Invalid season key in imported JSON.');
          }
          seasonConfigs[rawTargetKey] = mergeSeasonConfig(wrapper);
          activeSeasonKey = rawTargetKey;
          const gtNote = gtObj ? ' (Global Config unchanged — import in Global Config if needed.)' : '';
          summary = `Imported season preset into "${rawTargetKey}". Click Save Season Config to persist in D1.${gtNote}`;
        } else if (gtObj) {
          throw new Error('This file contains Global Config only. Import it in Admin → Global Config.');
        } else {
          throw new Error('Unrecognized JSON format. Expected seasonConfigs or a season preset (scoringRules/bindings).');
        }
        seasonTestSample = {};
        applyLeaderboardColOrder();
        markSeasonConfigDirty(true);
        persistSeasonCache();
        if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
        renderSeasonConfig();
        refreshDependentViews();
        const afterMsg = document.getElementById('season-save-msg');
        if (afterMsg) { afterMsg.style.color = 'var(--green)'; afterMsg.textContent = summary; }
      } catch (err) {
        if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'Import failed: ' + (err?.message || 'Invalid JSON file.'); }
      } finally {
        input.value = '';
      }
    };
    reader.readAsText(file);
  }

  function renderGlobalConfig() {
    const root = document.getElementById('admin-global-content');
    if (!root) return;
    const gt = getGlobalTuning();
    const scopeBadge = (txt, isGlobal) => `<span class="badge" style="font-size:0.68rem; margin-left:0.35rem; vertical-align:middle; ${isGlobal ? 'background:rgba(56,189,248,0.16); color:var(--cyan); border:1px solid rgba(56,189,248,0.35);' : ''}">${txt}</span>`;
    root.innerHTML = `
      <div class="card" style="margin-bottom:1rem;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.75rem; margin-bottom:0.5rem;">
          <div>
            <h2 style="margin:0 0 0.25rem 0;">Global Config <span id="global-dirty-badge" class="badge badge-warn" style="display:${globalConfigDirty ? 'inline-block' : 'none'}; font-size:0.72rem; vertical-align:middle; margin-left:0.35rem;">Unsaved changes</span></h2>
            <p class="muted" style="font-size:0.86rem; margin:0;">Shared math, OPR blending, reliability, Auto-DNP, and default picklist weights that apply across <strong>all</strong> seasons. Press <code>Ctrl+S</code> to save.</p>
          </div>
          <div style="display:flex; gap:0.4rem; flex-wrap:wrap; align-items:center;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="exportGlobalConfigJSON()">Export JSON</button>
            <label class="btn btn-secondary btn-sm" style="cursor:pointer; display:inline-flex; align-items:center; margin:0;">Import JSON <input type="file" id="global-import-file" accept=".json,application/json" onchange="importGlobalConfigJSON(this)" class="sr-only" /></label>
            <button type="button" class="btn btn-secondary btn-sm" onclick="resetGlobalConfigToDefault()">Reset Defaults</button>
            <button type="button" class="btn btn-sm" onclick="saveGlobalConfigToD1()">Save Global Config</button>
          </div>
        </div>
        <div id="global-save-msg" class="muted" style="font-size:0.84rem;"></div>
      </div>

      <div class="card" data-global-section="blend" style="margin-bottom:1rem;">
        <h3 style="margin:0 0 0.25rem 0;">OPR Blend Tuning${scopeBadge('Global', true)}</h3>
        <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Controls how scouted scores blend with external metrics (TBA takes priority over Statbotics by default).</p>
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(195px, 1fr)); gap:0.65rem; margin-bottom:0.75rem;">
          <label style="font-size:0.82rem; margin:0;">Max TBA/SB Blend Share (0–1)<input id="gt-oprBlendMaxWeight" type="number" min="0" max="1" step="0.05" value="${escHtml(gt.oprBlendMaxWeight)}" oninput="updateGlobalTuningVal('oprBlendMaxWeight', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Max fraction from TBA/SB vs scouting.</small></label>
          <label style="font-size:0.82rem; margin:0;">Matches Until Max Blend<input id="gt-oprBlendRampMatches" type="number" min="1" step="1" value="${escHtml(gt.oprBlendRampMatches)}" oninput="updateGlobalTuningVal('oprBlendRampMatches', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Official matches before full external share.</small></label>
          <label style="font-size:0.82rem; margin:0;">External Stats Priority<select id="gt-oprBlendSource" onchange="updateGlobalTuningVal('oprBlendSource', this.value)">
            <option value="tba_or_sb" ${gt.oprBlendSource === 'tba_or_sb' ? 'selected' : ''}>TBA or Statbotics</option>
            <option value="tba_only" ${gt.oprBlendSource === 'tba_only' ? 'selected' : ''}>TBA Only</option>
            <option value="sb_only" ${gt.oprBlendSource === 'sb_only' ? 'selected' : ''}>Statbotics Only</option>
            <option value="scouting_only" ${gt.oprBlendSource === 'scouting_only' ? 'selected' : ''}>Scouting Only</option>
          </select></label>
          <label style="font-size:0.82rem; margin:0;">Blend Ramp Curve<select id="gt-oprBlendCurve" onchange="updateGlobalTuningVal('oprBlendCurve', this.value)">
            <option value="linear" ${gt.oprBlendCurve !== 'sqrt' ? 'selected' : ''}>Linear</option>
            <option value="sqrt" ${gt.oprBlendCurve === 'sqrt' ? 'selected' : ''}>Square Root</option>
          </select><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Square Root ramps faster early on.</small></label>
        </div>
        <div style="background:var(--surface-2); border:1px solid var(--border); border-radius:8px; padding:0.65rem;">
          <strong style="font-size:0.85rem; display:block; margin-bottom:0.35rem;">OPR Blend Preview</strong>
          <div id="global-blend-preview" style="display:flex; flex-wrap:wrap; gap:0.35rem; font-size:0.82rem;"></div>
        </div>
      </div>

      <div class="card" data-global-section="trend" style="margin-bottom:1rem;">
        <h3 style="margin:0 0 0.25rem 0;">Trend &amp; Reliability${scopeBadge('Global', true)}</h3>
        <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">How recent matches are weighted for trend arrows and reliability percentage across all seasons.</p>
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(190px, 1fr)); gap:0.65rem;">
          <label style="font-size:0.82rem; margin:0;">Min Matches for Trend<input type="number" min="2" value="${escHtml(gt.trendMinMatches)}" oninput="updateGlobalTuningVal('trendMinMatches', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Matches before trend arrow shows.</small></label>
          <label style="font-size:0.82rem; margin:0;">Recent Matches in Trend<input type="number" min="1" value="${escHtml(gt.trendWindow)}" oninput="updateGlobalTuningVal('trendWindow', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Window averaged for trend delta.</small></label>
          <label style="font-size:0.82rem; margin:0;">Recent Matches Window<input type="number" min="0" value="${escHtml(gt.reliabilityRecentCount)}" oninput="updateGlobalTuningVal('reliabilityRecentCount', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Used for Reliability % &amp; Auto-DNP.</small></label>
          <label style="font-size:0.82rem; margin:0;">Recent Match Multiplier<input type="number" min="1" value="${escHtml(gt.reliabilityRecentWeight)}" oninput="updateGlobalTuningVal('reliabilityRecentWeight', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Weight multiplier in recent window.</small></label>
          <label style="font-size:0.82rem; margin:0;">Max Reliability Slider Bonus<input type="number" min="0" value="${escHtml(gt.reliabilityBonusMax)}" oninput="updateGlobalTuningVal('reliabilityBonusMax', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Max pts at 100% reliability.</small></label>
        </div>
      </div>

      <div class="card" data-global-section="cutoffs" style="margin-bottom:1rem;">
        <h3 style="margin:0 0 0.25rem 0;">Picklist Cutoffs &amp; Auto-DNP Rules${scopeBadge('Global', true)}</h3>
        <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Rank and reliability thresholds for auto-sorting teams into Defense and flagging Do Not Pick.</p>
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(200px, 1fr)); gap:0.65rem;">
          <label style="font-size:0.82rem; margin:0;">Recent Problems for Auto-DNP<input type="number" min="1" value="${escHtml(gt.dnpProblemThreshold)}" oninput="updateGlobalTuningVal('dnpProblemThreshold', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Problem matches in recent window.</small></label>
          <label style="font-size:0.82rem; margin:0;">Min Reliability % (Auto-DNP)<input type="number" min="0" max="100" value="${escHtml(gt.dnpReliabilityThreshold)}" oninput="updateGlobalTuningVal('dnpReliabilityThreshold', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Below this % flags Auto-DNP.</small></label>
          <label style="font-size:0.82rem; margin:0;">Defense-Exempt Top Rank<input type="number" min="1" value="${escHtml(gt.top16Cutoff)}" oninput="updateGlobalTuningVal('top16Cutoff', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Protected from stat-only Defense sort.</small></label>
          <label style="font-size:0.82rem; margin:0;">Auto-DNP Rank Cutoff<input type="number" min="1" value="${escHtml(gt.top32Cutoff)}" oninput="updateGlobalTuningVal('top32Cutoff', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Non-defense teams below rank = DNP.</small></label>
        </div>
      </div>

      <div class="card" data-global-section="weights">
        <h3 style="margin:0 0 0.25rem 0;">Default Picklist Slider Weights${scopeBadge('Global', true)}</h3>
        <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Starting values for the Picklist sliders and Reset button (clamped 0.0–2.0).</p>
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(180px, 1fr)); gap:0.65rem;">
          <label style="font-size:0.82rem; margin:0;">Default Scoring Weight<input type="number" min="0" max="2" step="0.1" value="${escHtml(gt.defaultWeights?.opr ?? 1)}" oninput="updateGlobalTuningVal('defaultWeights.opr', this.value)" /></label>
          <label style="font-size:0.82rem; margin:0;">Default Auto Weight<input type="number" min="0" max="2" step="0.1" value="${escHtml(gt.defaultWeights?.auto ?? 0)}" oninput="updateGlobalTuningVal('defaultWeights.auto', this.value)" /></label>
          <label style="font-size:0.82rem; margin:0;">Default Reliability Weight<input type="number" min="0" max="2" step="0.1" value="${escHtml(gt.defaultWeights?.rel ?? 0)}" oninput="updateGlobalTuningVal('defaultWeights.rel', this.value)" /></label>
        </div>
      </div>
    `;
    updateSeasonBlendPreview();
    syncDirtyBorders('global');
  }

  function resetGlobalConfigToDefault() {
    if (!confirm('Reset all Global Config tuning settings to defaults? (Season configs will NOT be changed.)')) return;
    globalTuning = deepClone(DEFAULT_GLOBAL_TUNING);
    markGlobalConfigDirty(false);
    persistSeasonCache();
    if (typeof applyDefaultPicklistSliders === 'function') applyDefaultPicklistSliders();
    renderGlobalConfig();
    refreshDependentViews();
    const msg = document.getElementById('global-save-msg');
    if (msg) { msg.style.color = 'var(--muted)'; msg.textContent = 'Reset to defaults. Click Save Global Config to persist in D1.'; }
  }

  function exportGlobalConfigJSON() {
    const payload = {
      exportedAt: new Date().toISOString(),
      globalTuning
    };
    const fname = `frc806_global_config_${new Date().toISOString().slice(0, 10)}.json`;
    downloadBlob(JSON.stringify(payload, null, 2), fname, 'application/json');
    const msg = document.getElementById('global-save-msg');
    if (msg) { msg.style.color = 'var(--green)'; msg.textContent = `Exported ${fname}.`; }
  }

  function importGlobalConfigJSON(input) {
    const file = input?.files?.[0];
    if (!file) return;
    const msgEl = document.getElementById('global-save-msg');
    const reader = new FileReader();
    reader.onerror = () => {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'Failed to read JSON file.'; }
      input.value = '';
    };
    reader.onload = e => {
      try {
        const raw = JSON.parse(e.target.result);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          throw new Error('Config JSON must be an object.');
        }
        const isPlainObj = v => Boolean(v && typeof v === 'object' && !Array.isArray(v));
        const scWrap = isPlainObj(raw.seasonConfig) ? raw.seasonConfig : null;
        let gtObj = null;
        if (isPlainObj(raw.globalTuning)) gtObj = raw.globalTuning;
        else if (isPlainObj(raw.global_tuning)) gtObj = raw.global_tuning;
        else if (scWrap && isPlainObj(scWrap.globalTuning)) gtObj = scWrap.globalTuning;
        else if (scWrap && isPlainObj(scWrap.global_tuning)) gtObj = scWrap.global_tuning;
        else if (Object.keys(DEFAULT_GLOBAL_TUNING).some(k => Object.prototype.hasOwnProperty.call(raw, k))) gtObj = raw;
        if (!gtObj) {
          throw new Error('Unrecognized JSON format. Expected a Global Config JSON object.');
        }
        globalTuning = mergeGlobalTuning(gtObj);
        markGlobalConfigDirty(true);
        persistSeasonCache();
        if (typeof applyDefaultPicklistSliders === 'function') applyDefaultPicklistSliders();
        renderGlobalConfig();
        refreshDependentViews();
        const afterMsg = document.getElementById('global-save-msg');
        if (afterMsg) { afterMsg.style.color = 'var(--green)'; afterMsg.textContent = 'Imported global config. Click Save Global Config to persist in D1.'; }
      } catch (err) {
        if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'Import failed: ' + (err?.message || 'Invalid JSON file.'); }
      } finally {
        input.value = '';
      }
    };
    reader.readAsText(file);
  }


