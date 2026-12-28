// FRC 806 Scouting PWA — Scoring/OPR/EPA math, Insights, Leaderboard, Picklist, Alliance Sim, Pit Display, Schedule, Heatmap & Whiteboard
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
      breakdown.push({ label: rule.label || rule.field, phase: rule.phase || 'teleop', points: pts });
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
    const rawRec = Number(gt.reliabilityRecentCount);
    const recentCount = Number.isFinite(rawRec) ? Math.max(0, Math.floor(rawRec)) : 4;
    const recentW = Math.max(1, Number(gt.reliabilityRecentWeight) || 2);
    const rows = getTeamOfficialMatches(teamNum);
    if (!rows.length) return null;
    const sorted = [...rows].sort((a, bRow) => matchSortKey(a.match) - matchSortKey(bRow.match));
    let okW = 0, totW = 0;
    sorted.forEach((m, idx) =>{
      const w = (recentCount > 0 && idx >= sorted.length - recentCount) ? recentW : 1;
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
      if (hasAny) coprTele = sum;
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
  const _tbaStatsByEv = {};
  function ensureTbaStats(ev, key, onDone) {
    if (!ev || typeof loadTBAInsightsForTeam !== 'function') return;
    if (isStatsCacheFresh(tbaStatsCache[ev])) return;
    if (!_tbaStatsByEv[ev]) _tbaStatsByEv[ev] = { fetching: false, attemptedAt: 0, callbacks: new Map() };
    const evSt = _tbaStatsByEv[ev];
    if (typeof onDone === 'function') evSt.callbacks.set(key || '_anon', onDone);
    if (evSt.fetching) return;
    const canTry = !evSt.attemptedAt || (Date.now() - evSt.attemptedAt) > 30000;
    if (!canTry) return;
    evSt.fetching = true;
    evSt.attemptedAt = Date.now();
    loadTBAInsightsForTeam(false).finally(() => {
      evSt.fetching = false;
      const cbs = Array.from(evSt.callbacks.values());
      evSt.callbacks.clear();
      if ((document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
      cbs.forEach(fn => { try { fn(); } catch (_) {} });
    });
  }
  function resetTbaStatsAttempt(ev) {
    if (ev && _tbaStatsByEv[ev]) _tbaStatsByEv[ev].attemptedAt = 0;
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
      getActiveRankedTasks(cfg).forEach(task => {
        if (!task.pitField) return;
        const pitVal = readFieldVal(pitD, task.pitField);
        const ranks = task.ranks || {};
        if (typeof pitVal !== 'string' || !Object.hasOwn(ranks, pitVal)) return;
        const pitRank = Number(ranks[pitVal]);
        if (!Number.isFinite(pitRank)) return;
        const matchMax = getTeamTaskMax(teamNum, task);
        if (matchMax.rank > pitRank) {
          flags.push(`Pit lists ${task.pitField} "${pitVal}", but match scouting achieved "${matchMax.label}"`);
        }
      });
      if (matches.length >= 2) {
        if (canScoreKey || capsKey) {
          const capRaw = capsKey ? readFieldVal(pitD, capsKey) : '';
          const capList = Array.isArray(capRaw)
            ? capRaw.map(c => String(c ?? '').trim()).filter(Boolean)
            : String(capRaw ?? '').split(/\s*[;,]\s*/).map(c => c.trim()).filter(Boolean);
          const canScoreField = canScoreKey ? String(readFieldVal(pitD, canScoreKey) || '').trim().toLowerCase() : '';
          const hasCaps = capList.length > 0;
          const capMatchesPrimary = Boolean(capsKey && primaryCapVal && capList.includes(primaryCapVal));
          const canShoot = (capsKey && primaryCapVal && hasCaps)
            ? (canScoreField !== 'no' && capMatchesPrimary)
            : (canScoreField === 'yes' || (canScoreField !== 'no' && capMatchesPrimary));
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
// --- 4. Role-Gated Team Insights (Pit + Match) ---
  function renderInsightsTrendSvg(series, fallbackLabels = [], approxMax = 0) {
    const hasData = Array.isArray(series) && series.length > 0;
    const labels = hasData
      ? series.map(p => p.match)
      : (Array.isArray(fallbackLabels) ? fallbackLabels : []);
    const padL = 40, padR = 16, padT = 16, padB = 34, W = 504, H = 165;
    const rawMax = hasData
      ? Math.max(10, ...series.map(p => Number.isFinite(p.total) ? p.total : 0))
      : Math.max(10, Number.isFinite(approxMax) && approxMax > 0 ? approxMax : 50);
    const yMax = Math.ceil(rawMax / 10) * 10;
    const count = labels.length;
    const xFor = idx => count <= 1 ? (padL + W / 2) : (padL + (idx / (count - 1)) * W);
    const yFor = v => padT + H - (Math.max(0, Number(v) || 0) / yMax) * H;
    const gridVals = [0, yMax / 2, yMax];
    const gridSvg = gridVals.map(v =>{
      const y = yFor(v).toFixed(1);
      return `<line x1="${padL}" y1="${y}" x2="${padL + W}" y2="${y}" stroke="var(--border)" stroke-dasharray="${v === 0 ? '' : '3 3'}" stroke-width="1" />` +
        `<text x="${padL - 6}" y="${y}" text-anchor="end" dominant-baseline="middle" font-size="11" fill="var(--muted)">${Math.round(v)}</text>`;
    }).join('');
    const ptsFor = key => series.map((p, i) => `${xFor(i).toFixed(1)},${yFor(p[key]).toFixed(1)}`).join(' ');
    const linesSvg = (hasData && series.length > 1)
      ? `<polyline points="${ptsFor('auto')}" fill="none" stroke="#f59e0b" stroke-width="2" />` +
        `<polyline points="${ptsFor('tele')}" fill="none" stroke="#10b981" stroke-width="2" />` +
        `<polyline points="${ptsFor('total')}" fill="none" stroke="#38bdf8" stroke-width="2.5" />`
      : '';
    const dotsSvg = hasData
      ? series.map((p, i) =>{
          const x = xFor(i).toFixed(1);
          const yA = yFor(p.auto).toFixed(1);
          const yT = yFor(p.tele).toFixed(1);
          const yTot = yFor(p.total).toFixed(1);
          const tip = escHtml(`${p.match} — Total: ${p.total} (Auto: ${p.auto}, Teleop: ${p.tele})${p.hadProblem ? ' [Problem]' : ''}`);
          return `<circle cx="${x}" cy="${yA}" r="3" fill="#f59e0b"><title>${tip}</title></circle>` +
            `<circle cx="${x}" cy="${yT}" r="3" fill="#10b981"><title>${tip}</title></circle>` +
            `<circle cx="${x}" cy="${yTot}" r="4" fill="#38bdf8"><title>${tip}</title></circle>` +
            (p.hadProblem ? `<circle cx="${x}" cy="${yTot}" r="7" fill="none" stroke="#ef4444" stroke-width="2"><title>${tip}</title></circle>` : '');
        }).join('')
      : `<text x="${padL + W / 2}" y="${padT + H / 2}" text-anchor="middle" dominant-baseline="middle" font-size="12" fill="var(--muted)">No match scouting data yet</text>`;
    const step = Math.max(1, Math.ceil(count / 10));
    const labelsSvg = labels.map((lbl, i) =>{
      const isLast = i === count - 1;
      const isStep = (i % step === 0) && (isLast || (count - 1 - i) >= step / 2);
      if (!isLast && !isStep) return '';
      return `<text x="${xFor(i).toFixed(1)}" y="${padT + H + 20}" text-anchor="middle" font-size="10.5" fill="var(--muted)">${escHtml(lbl)}</text>`;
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
    const teamKey = team ? 'frc' + team : '';
    const rawEventMatches = (ev && Array.isArray(tbaMatchesCache[ev])) ? tbaMatchesCache[ev] : [];
    const teamScheduleLabels = teamKey
      ? rawEventMatches
          .filter(m => {
            const red = Array.isArray(m?.alliances?.red?.team_keys) ? m.alliances.red.team_keys : [];
            const blue = Array.isArray(m?.alliances?.blue?.team_keys) ? m.alliances.blue.team_keys : [];
            return red.includes(teamKey) || blue.includes(teamKey);
          })
          .sort(compareTbaMatches)
          .map(m => formatTbaMatchLabel(m))
          .filter(Boolean)
      : [];
    const sbTot = tbaStatsCache[ev]?.statbotics?.[String(team)]?.total;
    const approxMax = Math.max(
      Number.isFinite(derived) ? derived : 0,
      Number.isFinite(oprNum) ? oprNum : 0,
      Number.isFinite(sbTot) ? sbTot : 0,
      50
    );
    const trendChartCard = `<div class="card" style="margin-top:1.25rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.5rem;">
            <h3 style="margin:0;">Match-by-Match Score Progression — Team ${escHtml(team || '—')}</h3>
            <div style="display:flex; gap:0.7rem; flex-wrap:wrap; font-size:0.78rem; align-items:center;">
              <span style="display:inline-flex; align-items:center; gap:0.25rem;"><span style="width:12px; height:3px; background:#38bdf8; display:inline-block;"></span>Total</span>
              <span style="display:inline-flex; align-items:center; gap:0.25rem;"><span style="width:12px; height:3px; background:#10b981; display:inline-block;"></span>Teleop</span>
              <span style="display:inline-flex; align-items:center; gap:0.25rem;"><span style="width:12px; height:3px; background:#f59e0b; display:inline-block;"></span>Auto</span>
              <span style="display:inline-flex; align-items:center; gap:0.25rem;"><span style="width:9px; height:9px; border-radius:50%; border:2px solid #ef4444; display:inline-block;"></span>Problem</span>
            </div>
          </div>
          ${renderInsightsTrendSvg(st.series, teamScheduleLabels, approxMax)}
        </div>`;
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
            return `<tr style="cursor:pointer;" onclick="toggleEntryDetail('ins-det-${globalIdx}')"><td data-ins-match="${escHtml(m.match)}">${matchCell}</td><td>${escHtml(evSc.auto)}</td><td>${escHtml(evSc.tele)}</td>${taskCells}<td>${escHtml(drvCell)}</td><td>${escHtml(spdCell)}</td><td>${escHtml(prob)}</td><td class="muted">${escHtml(m.scout || '')}</td><td onclick="event.stopPropagation()">${editBtn}${delBtnM}</td></tr>` +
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
      key: typeof rankedTaskColKey === 'function' ? rankedTaskColKey(t.id) : `task${String(t.id || '').replace(/^./, c => c.toUpperCase())}`,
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
      const targetVals = String(col.matchValue || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
      const targetSet = targetVals.length ? new Set(targetVals) : null;
      let matches = 0;
      let total = 0;
      tm.forEach(m => {
        const d = normalizeDetails(m.details);
        const raw = readFieldVal(d, col.field);
        if (raw === undefined || raw === null || raw === '') return;
        if (Array.isArray(raw)) {
          const clean = raw.map(x => String(x ?? '').trim().toLowerCase()).filter(Boolean);
          if (!clean.length) return;
          total++;
          if (targetSet) {
            if (clean.some(s => targetSet.has(s))) matches++;
          } else {
            if (clean.some(s => s !== 'no' && s !== 'false' && s !== '0' && s !== 'none')) matches++;
          }
          return;
        }
        total++;
        const s = String(raw).trim().toLowerCase();
        if (targetSet) {
          if (targetSet.has(s)) matches++;
        } else {
          if (s && s !== 'no' && s !== 'false' && s !== '0' && s !== 'none') matches++;
        }
      });
      return total > 0 ? (matches / total) * 100 : null;
    }
    const vals = [];
    tm.forEach(m => {
      const d = normalizeDetails(m.details);
      const raw = readFieldVal(d, col.field);
      if (raw === undefined || raw === null || raw === '' || Array.isArray(raw) || typeof raw === 'boolean') return;
      const n = toStrictFiniteNumber(raw);
      if (Number.isFinite(n)) vals.push(n);
    });
    if (!vals.length) return null;
    if (agg === 'max') return Math.max(...vals);
    if (agg === 'sum') return vals.reduce((a, b) => a + b, 0);
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }
  function applyLeaderboardColOrder(order) {
    const activeMeta = getAllLeaderboardColsMeta();
    const valid = new Set(activeMeta.map(c => c.key));
    if (typeof seasonConfigs === 'object' && seasonConfigs) {
      Object.values(seasonConfigs).forEach(sc => {
        if (!sc || typeof sc !== 'object') return;
        getAllLeaderboardColsMeta(sc).forEach(c => valid.add(c.key));
      });
    }
    const seen = new Set();
    const next = [];
    const srcList = Array.isArray(order) ? order : leaderboardColOrder;
    srcList.forEach(rawK => {
      const k = typeof mapLegacyLeaderboardColKey === 'function'
        ? mapLegacyLeaderboardColKey(rawK, true)
        : (rawK === 'maxClimb' ? 'taskClimb' : rawK);
      if (valid.has(k) && !seen.has(k)) { seen.add(k); next.push(k); }
    });
    activeMeta.forEach(c => { if (!seen.has(c.key)) { seen.add(c.key); next.push(c.key); } });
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
    const cols = getOrderedLeaderboardCols();
    const swap = idx + dir;
    if (idx < 0 || idx >= cols.length || swap < 0 || swap >= cols.length) return;
    const posA = leaderboardColOrder.indexOf(cols[idx].key);
    const posB = leaderboardColOrder.indexOf(cols[swap].key);
    if (posA === -1 || posB === -1) return;
    [leaderboardColOrder[posA], leaderboardColOrder[posB]] = [leaderboardColOrder[posB], leaderboardColOrder[posA]];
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
    ensureTbaStats(ev, 'lb', () => { if (isViewActive('leaderboard')) renderLeaderboard(); });
    const cols = getActiveLeaderboardCols();
    if (!cols.some(c => c.key === leaderboardSort.col)) {
      leaderboardSort.col = cols.find(c => c.key === 'derivedOpr')?.key || cols[0]?.key || 'num';
      leaderboardSort.dir = (leaderboardSort.col === 'num' || leaderboardSort.col === 'name') ? 'asc' : 'desc';
    }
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
      if (va == null && vb == null) return a.num - b.num;
      if (va == null) return 1;
      if (vb == null) return -1;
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
  let picklistConfirmedSnap = null;
  function resetPicklistState() {
    pickedTeamsSet.clear();
    picklistNotes = {};
    picklistOverrides = {};
    picklistConfirmedSnap = null;
  }
  let picklistStateSeq = 0;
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
    if (!picklistConfirmedSnap && prevSnap) {
      picklistConfirmedSnap = prevSnap;
    }
    const mySeq = ++picklistStateSeq;
    const payload = { event_key: ev, picked: Array.from(pickedTeamsSet), notes: picklistNotes, overrides: picklistOverrides };
    try {
      const res = await apiFetch('/api/picklist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (mySeq === picklistStateSeq && (document.getElementById('eventChooser')?.value || '').trim() === ev) {
        if (res && Array.isArray(res.picked)) pickedTeamsSet = new Set(res.picked.map(String));
        if (res && res.notes && typeof res.notes === 'object' && !Array.isArray(res.notes)) picklistNotes = { ...res.notes };
        if (res && res.overrides && typeof res.overrides === 'object' && !Array.isArray(res.overrides)) picklistOverrides = { ...res.overrides };
        picklistConfirmedSnap = snapshotPicklistState();
        lsSetJson('frc806_cache_picklist_' + ev, picklistConfirmedSnap);
      }
      return true;
    } catch (err) {
      if (mySeq === picklistStateSeq && (document.getElementById('eventChooser')?.value || '').trim() === ev) {
        const rollback = picklistConfirmedSnap || prevSnap;
        if (rollback) {
          restorePicklistState(rollback);
          renderPicklist();
        }
        if (Number(err?.status) === 409) {
          loadPicklist();
        }
      }
      return false;
    }
  }
  async function loadPicklist() {
    if (simMode) { renderPicklist(); return; }
    const mySeq = ++picklistStateSeq;
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (ev) {
      try {
        const data = await apiFetch('/api/picklist?event=' + encodeURIComponent(ev), { silent: true });
        if (mySeq !== picklistStateSeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
        pickedTeamsSet = new Set((data?.picked || []).map(String));
        picklistNotes = (data?.notes && typeof data.notes === 'object' && !Array.isArray(data.notes)) ? data.notes : {};
        picklistOverrides = (data?.overrides && typeof data.overrides === 'object' && !Array.isArray(data.overrides)) ? data.overrides : {};
        picklistConfirmedSnap = snapshotPicklistState();
        lsSetJson('frc806_cache_picklist_' + ev, picklistConfirmedSnap);
      } catch (err) {
        if (mySeq !== picklistStateSeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
        if (err?.isNetworkError || (typeof isCachedOfflineSession !== 'undefined' && isCachedOfflineSession && err?.isAuthExpired)) {
          const cached = lsGetJson('frc806_cache_picklist_' + ev, null);
          if (cached) {
            pickedTeamsSet = new Set((cached.picked || []).map(String));
            picklistNotes = (cached.notes && typeof cached.notes === 'object' && !Array.isArray(cached.notes)) ? cached.notes : {};
            picklistOverrides = (cached.overrides && typeof cached.overrides === 'object' && !Array.isArray(cached.overrides)) ? cached.overrides : {};
            picklistConfirmedSnap = snapshotPicklistState();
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
    ensureTbaStats(ev, 'pl', () => { if (isViewActive('picklist')) renderPicklist(); });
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
    const rawRelRec = Number(gt.reliabilityRecentCount);
    const relRecentCount = Number.isFinite(rawRelRec) ? Math.max(0, Math.floor(rawRelRec)) : 4;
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
    const dwOpr = Number.isFinite(Number(dw.opr)) ? Math.max(0, Math.min(2, Number(dw.opr))) : 1;
    const dwAuto = Number.isFinite(Number(dw.auto)) ? Math.max(0, Math.min(2, Number(dw.auto))) : 0;
    const dwRel = Number.isFinite(Number(dw.rel)) ? Math.max(0, Math.min(2, Number(dw.rel))) : 0;
    const wOpr = safeWeight('pw-opr', dwOpr);
    const wAuto = safeWeight('pw-auto', dwAuto);
    const wRel = safeWeight('pw-rel', dwRel);
    const setWVal = (id, v) =>{ const el = document.getElementById(id); if (el) el.textContent = v.toFixed(1); };
    setWVal('pw-opr-val', wOpr); setWVal('pw-auto-val', wAuto); setWVal('pw-rel-val', wRel);
    const customWeightsActive = (Math.abs(wOpr - 1) > 1e-6 || Math.abs(wAuto) > 1e-6 || Math.abs(wRel) > 1e-6);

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
      const recentProbCount = (probField && relRecentCount > 0)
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
        ? `<button class="btn btn-secondary btn-sm" style="padding:0.1rem 0.35rem; font-size:0.72rem; ${item.manualOverride ? 'border-color:var(--yellow); color:var(--yellow);' : ''}" onclick="togglePicklistDnpOverride('${escJsAttr(item.num)}', ${isInDnp}, event)" title="${item.manualOverride ? 'Clear manual DNP override' : (isInDnp ? 'Restore team from DNP' : 'Force team into DNP')}">${item.manualOverride ? 'Clear Override' : (isInDnp ? 'Un-DNP' : 'DNP')}</button>`
        : '';
      return `<div${canNote ? ` onclick="togglePicklistTeam('${escJsAttr(item.num)}')"` : ''} style="${canNote ? 'cursor:pointer; ' : ''}background:var(--surface); border:1px solid var(--border); border-radius:6px; padding:0.5rem 0.65rem; ${isPicked ? 'opacity:0.45; text-decoration:line-through;' : ''}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
          <strong>#${idx + 1} Team ${escHtml(item.num)} — ${escHtml(item.name)}</strong>
          <div style="display:flex; gap:0.25rem; align-items:center; flex-wrap:wrap;">
            ${overrideBtn}
            ${canNote ? `<button class="btn btn-secondary btn-sm" style="padding:0.1rem 0.35rem; font-size:0.72rem;" onclick="editPicklistNote('${escJsAttr(item.num)}', event)" title="Add/edit note">Note</button>` : ''}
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
    if (typeof applyDefaultPicklistSliders === 'function') {
      applyDefaultPicklistSliders();
    } else {
      const dw = getGlobalTuning().defaultWeights || { opr: 1, auto: 0, rel: 0 };
      const clampW = (v, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(2, n)) : fb; };
      const defaults = {
        'pw-opr': String(clampW(dw.opr, 1)),
        'pw-auto': String(clampW(dw.auto, 0)),
        'pw-rel': String(clampW(dw.rel, 0))
      };
      Object.entries(defaults).forEach(([id, v]) =>{ const el = document.getElementById(id); if (el) el.value = v; });
    }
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
    if (mySeq !== pitDisplaySeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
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
    if (needSbMatches && (forceRefresh || Date.now() >= _statboticsCooldownUntil)) {
      const sbCtrl = new AbortController();
      const sbTimer = setTimeout(() => sbCtrl.abort(), 4000);
      tasks.push(
        fetch('/api/statbotics?event=' + encodeURIComponent(ev) + '&endpoint=matches' + (forceRefresh ? '&fresh=1' : ''), { credentials: 'same-origin', signal: sbCtrl.signal, ...(forceRefresh ? { cache: 'no-store' } : {}) })
          .then(async sbRes => {
            if (!sbRes.ok) {
              if (sbRes.status >= 500) _statboticsCooldownUntil = Date.now() + 120000;
              return;
            }
            _statboticsCooldownUntil = 0;
            if (mySeq !== matchScheduleSeq) return;
            const sbList = await sbRes.json().catch(() => null);
            if (mySeq !== matchScheduleSeq) return;
            const sbMap = {};
            if (Array.isArray(sbList)) sbList.forEach(sm => { if (sm?.key) sbMap[sm.key] = sm; });
            sbMatchesCache[ev] = sbMap;
            tbaCacheMeta[ev] = { ...(tbaCacheMeta[ev] || {}), sbMatchesAt: Date.now() };
          })
          .catch(() => { _statboticsCooldownUntil = Date.now() + 120000; })
          .finally(() => clearTimeout(sbTimer))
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
      return `<tr style="cursor:pointer;" onclick="selectMatchForOverlay('${escJsAttr(m.key || lbl)}')" title="Click to preview auto paths in overlay">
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
        <input type="checkbox" ${en.enabled ? 'checked' : ''} onchange="toggleMatchOverlayTeam('${escJsAttr(en.team)}', this.checked)" style="width:auto; margin:0;" />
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
    const lookupKey = /^\d+$/.test(rawMatch)
      ? ('Q' + String(parseInt(rawMatch, 10)))
      : (typeof normalizeMatchLabel === 'function' ? normalizeMatchLabel(rawMatch) : rawMatch);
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
    const w = c.width, h = c.height;
    if (wbMatchOverlay) {
      ctx.save();
      const boxW = Math.min(210, Math.max(110, Math.floor((w - 30) / 2)));
      const fontSize = boxW < 155 ? 12 : 16;
      const lineStep = boxW < 155 ? 16 : 20;
      const boxH = 18 + lineStep * 3 + 14;
      ctx.font = `bold ${fontSize}px system-ui, sans-serif`;
      ctx.textBaseline = 'top';
      const { label, redTeams, blueTeams } = wbMatchOverlay;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(10, 10, boxW, boxH);
      ctx.fillRect(w - boxW - 10, 10, boxW, boxH);
      ctx.fillStyle = '#f87171';
      ctx.fillText(`RED (${label || 'Next'})`, 18, 16, boxW - 16);
      redTeams.slice(0, 3).forEach((t, i) =>{
        ctx.fillStyle = String(t) === '806' ? '#fde047' : '#ffffff';
        ctx.fillText(`R${i + 1}: ${t}`, 18, 16 + (i + 1) * lineStep, boxW - 16);
      });
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`BLUE (${label || 'Next'})`, w - boxW - 2, 16, boxW - 16);
      blueTeams.slice(0, 3).forEach((t, i) =>{
        ctx.fillStyle = String(t) === '806' ? '#fde047' : '#ffffff';
        ctx.fillText(`B${i + 1}: ${t}`, w - boxW - 2, 16 + (i + 1) * lineStep, boxW - 16);
      });
      ctx.restore();
    }
    wbStrokes.forEach(s =>{
      if (!Array.isArray(s.pts) || !s.pts.length) return;
      const isNorm = Boolean(s.norm);
      const toPx = pt => isNorm ? [pt[0] * w, pt[1] * h] : [pt[0], pt[1]];
      const p0 = toPx(s.pts[0]);
      if (s.pts.length === 1) {
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(p0[0], p0[1], 2.5, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      for (let i = 1; i < s.pts.length; i++) {
        const pi = toPx(s.pts[i]);
        ctx.lineTo(pi[0], pi[1]);
      }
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
    const getNormPos = e => {
      const r = c.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
      return [nx, ny];
    };
    c.addEventListener('pointerdown', e => {
      if (wbPointerId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const pos = getNormPos(e);
      if (!pos) return;
      wbPointerId = e.pointerId;
      try { c.setPointerCapture?.(e.pointerId); } catch (_) {}
      wbDrawing = true;
      wbCurrent = { color: wbColor, norm: true, pts: [pos] };
      wbStrokes.push(wbCurrent);
      ctx.fillStyle = wbColor;
      ctx.beginPath();
      ctx.arc(pos[0] * c.width, pos[1] * c.height, 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
    c.addEventListener('pointermove', e => {
      if (!wbDrawing || !wbCurrent || e.pointerId !== wbPointerId) return;
      const pos = getNormPos(e);
      if (!pos) return;
      const prev = wbCurrent.pts[wbCurrent.pts.length - 1];
      wbCurrent.pts.push(pos);
      ctx.strokeStyle = wbCurrent.color;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(prev[0] * c.width, prev[1] * c.height);
      ctx.lineTo(pos[0] * c.width, pos[1] * c.height);
      ctx.stroke();
    });
    const endWb = e => {
      if (e && wbPointerId !== null && e.pointerId !== undefined && e.pointerId !== wbPointerId) return;
      if (wbPointerId !== null) {
        try { c.releasePointerCapture?.(wbPointerId); } catch (_) {}
      }
      wbDrawing = false;
      wbCurrent = null;
      wbPointerId = null;
    };
    window.addEventListener('pointerup', endWb);
    c.addEventListener('pointercancel', endWb);
    c.addEventListener('lostpointercapture', endWb);
    rebuiltFieldImg.addEventListener('load', renderWhiteboard);
    renderWhiteboard();
  })();

// --- Cached TBA OPR / DPR / CCWM / COPRs for Team Insights (5-minute cache) ---

  function getMatchVideoInfo(m, ev) {
    const vids = Array.isArray(m?.videos) ? m.videos : [];
    const yt = vids.find(v => v && v.type === 'youtube' && v.key);
    if (yt) return { url: `https://www.youtube.com/watch?v=${encodeURIComponent(yt.key)}`, isVideo: true };
    if (m?.key) return { url: `https://www.thebluealliance.com/match/${encodeURIComponent(m.key)}`, isVideo: false };
    return ev ? { url: `https://www.thebluealliance.com/event/${encodeURIComponent(ev)}#results`, isVideo: false } : { url: '', isVideo: false };
  }

  function refreshInsightsMatchLinks(ev) {
    if (!ev || !Array.isArray(tbaMatchesCache[ev]) || !tbaMatchesCache[ev].length) return;
    const cells = document.querySelectorAll('#insights-content td[data-ins-match]');
    if (!cells.length) return;
    const tbaByLabel = new Map();
    for (let i = 0; i < tbaMatchesCache[ev].length; i++) {
      const tmObj = tbaMatchesCache[ev][i];
      const lbl = normalizeMatchLabel(tmObj);
      if (lbl && !tbaByLabel.has(lbl)) tbaByLabel.set(lbl, tmObj);
    }
    cells.forEach(td => {
      const rawM = td.getAttribute('data-ins-match') || '';
      if (!rawM) return;
      const mNorm = normalizeMatchLabel(rawM);
      const tbaM = tbaByLabel.get(mNorm) || null;
      const vInfo = (isPracticeMatch(rawM) && !tbaM) ? { url: '', isVideo: false } : getMatchVideoInfo(tbaM, ev);
      const linkLabel = vInfo.isVideo ? '▶' : 'TBA';
      td.innerHTML = vInfo.url
        ? `<a href="${escHtml(vInfo.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="color:var(--accent); font-weight:700; text-decoration:none;" title="${vInfo.isVideo ? 'Open match video on YouTube' : 'Open match / event on TBA'}">${escHtml(rawM)} ${linkLabel}</a>`
        : `<strong>${escHtml(rawM)}</strong>`;
    });
  }

  let _statboticsCooldownUntil = 0;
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
    let newlyFetchedMatches = false;
    if (!isFresh || forceRefresh) {
      if (box) box.textContent = 'Loading TBA stats...';
      const qsFresh = forceRefresh ? '&fresh=1' : '';
      const fOpts = forceRefresh ? { credentials: 'same-origin', cache: 'no-store' } : { credentials: 'same-origin' };
      const meta = tbaCacheMeta[ev] || {};
      const needMatches = !(opts && opts.skipMatches) && (!tbaMatchesCache[ev] || !meta.hasVideos || !isTbaCacheFresh(meta.matchesAt) || forceRefresh);
      const fetchPart = async (url, timeoutMs = 0) => {
        let ctrl = null;
        let timer = null;
        try {
          const optsToUse = timeoutMs > 0 ? { ...fOpts, signal: (ctrl = new AbortController()).signal } : fOpts;
          if (timeoutMs > 0) timer = setTimeout(() => ctrl.abort(), timeoutMs);
          const res = await fetch(url, optsToUse);
          const json = await res.json().catch(() => null);
          if (!res.ok) {
            return { ok: false, status: res.status, data: null, error: json?.error || json?.Error || ('HTTP ' + res.status) };
          }
          return { ok: true, status: res.status, data: json, error: '' };
        } catch (err) {
          const msg = err && err.name === 'AbortError' ? `Timed out after ${Math.round(timeoutMs / 1000)}s` : (err?.message || 'Network error');
          return { ok: false, status: 0, data: null, error: msg };
        } finally {
          if (timer) clearTimeout(timer);
        }
      };
      const skipSb = !forceRefresh && Date.now() < _statboticsCooldownUntil;
      const [oprsP, coprsP, rankP, sbP, matchesP] = await Promise.all([
        fetchPart('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=oprs' + qsFresh),
        fetchPart('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=coprs' + qsFresh),
        fetchPart('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=rankings' + qsFresh),
        skipSb
          ? Promise.resolve({ ok: false, status: 503, data: null, error: 'Temporarily skipped (recent timeout/outage)' })
          : fetchPart('/api/statbotics?event=' + encodeURIComponent(ev) + qsFresh, 4000),
        needMatches
          ? fetchPart('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=matches' + qsFresh)
          : Promise.resolve(null)
      ]);
      if (!skipSb) {
        if (sbP.ok || sbP.status === 404) _statboticsCooldownUntil = 0;
        else if (sbP.status === 0 || sbP.status >= 500) _statboticsCooldownUntil = Date.now() + 120000;
      }
      // Race guard: discard stale fetch if event switched or newer request superseded this one
      if (mySeq !== tbaInsightsSeq || (document.getElementById('eventChooser')?.value || '').trim() !== ev) return;
      if (matchesP && matchesP.ok && Array.isArray(matchesP.data)) {
        tbaMatchesCache[ev] = matchesP.data;
        tbaCacheMeta[ev] = { ...(tbaCacheMeta[ev] || {}), matchesAt: Date.now(), hasVideos: true };
        newlyFetchedMatches = true;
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
      if (forceRefresh && tbaError) {
        showGlobalError('Stats refresh issue: TBA (' + tbaError + ')');
      }
      if (newlyFetchedMatches && typeof isViewActive === 'function' && isViewActive('insights')) {
        refreshInsightsMatchLinks(ev);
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
    const coprCfg = (typeof getActiveSeasonConfig === 'function' ? getActiveSeasonConfig()?.tbaCoprKeys : null) || {};
    const buildCoprRow = (label, rawKeys) => {
      const keys = [...new Set((Array.isArray(rawKeys) ? rawKeys : []).map(k => String(k || '').trim()).filter(Boolean))];
      const badges = keys
        .filter(k => coprs[k] && Number.isFinite(coprs[k][tKey]))
        .map(k => `<span class="badge">${escHtml(k)}: ${fmt(coprs[k][tKey])}</span>`)
        .join(' ');
      if (!badges) return '';
      return `<div style="display:flex; gap:0.35rem; flex-wrap:wrap; align-items:center; font-size:0.78rem; margin-bottom:0.25rem;"><span class="muted" style="font-weight:600; min-width:3.4rem;">${escHtml(label)}:</span> ${badges}</div>`;
    };
    const autoCoprRow = buildCoprRow('Auto', coprCfg.auto);
    const teleCoprRow = buildCoprRow('Teleop', coprCfg.teleop);
    const genCoprRow = buildCoprRow('General', (Array.isArray(coprCfg.general) ? coprCfg.general : []).filter(k => String(k || '').trim().toLowerCase() !== 'rp'));
    const coprRowsHtml = autoCoprRow + teleCoprRow + genCoprRow;
    const rpCopr = coprs?.rp?.[tKey];

    const errNotes = [];
    if (entry?.tbaError) errNotes.push('TBA error: ' + entry.tbaError);
    if (entry?.sbError) errNotes.push('Statbotics error: ' + entry.sbError);
    const errHtml = errNotes.length
      ? `<div style="color:var(--red); font-size:0.8rem; margin-top:0.35rem;">${escHtml(errNotes.join(' · '))}</div>`
      : '';

    if (opr === undefined && dpr === undefined && !coprRowsHtml && !sb) {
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
      <span><strong>RP:</strong> ${fmt(rpCopr)}</span>
    </div>
    ${sbHtml}
    ${coprRowsHtml ? `<div style="margin-bottom:0.35rem;">${coprRowsHtml}</div>` : ''}
    ${errHtml}
    <div class="muted" style="font-size:0.76rem;">Cached for 5 mins • Last synced: ${escHtml(syncedAt)}</div>`;
  }

