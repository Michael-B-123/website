// FRC 806 Scouting PWA — Season & Global Config models, snapshot dirty tracking & admin config views
  const DEFAULT_SEASON_2026 = {
    label: '2026 REBUILT',
    scoringRules: [
      { id: 'auto_fuel', label: 'Auto Fuel', phase: 'auto', field: 'Balls in auton', type: 'per_unit', weight: 1 },
      { id: 'tele_fuel', label: 'Teleop Fuel', phase: 'teleop', field: 'Balls in teleop', type: 'per_unit', weight: 1 },
      { id: 'auto_climb', label: 'Auto Climb', phase: 'auto', field: 'Auto Climb', type: 'option_map', optionPoints: { 'Level 1': 15 } },
      { id: 'end_climb', label: 'Endgame Climb', phase: 'teleop', field: 'Endgame Climb', type: 'option_map', optionPoints: { 'Level 1': 10, 'Level 2': 20, 'Level 3': 30 } }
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
      general: ['totalTowerPoints']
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

  const _SEASON_FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const _SCORING_NUMERIC_TYPES = ['counter', 'pos_int', 'pos_dec', 'int', 'num', 'number', 'double', 'float', 'slider'];
  const _NUMERIC_METRIC_TYPES = ['pos_int', 'pos_dec', 'int', 'num', 'number', 'double', 'float', 'slider', 'range'];

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }
  function sanitizeObjMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.entries(raw).forEach(([k, v]) => {
      if (typeof k === 'string' && k && !_SEASON_FORBIDDEN_KEYS.has(k)) {
        out[k] = v;
      }
    });
    return out;
  }
  function rankedTaskColKey(id) {
    const raw = String(id || '').trim();
    if (!raw) return '';
    const camel = raw
      .split(/[_-]+/)
      .filter(Boolean)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join('');
    return camel ? `task${camel}` : '';
  }
  function mapLegacyLeaderboardColKey(rawKey, hasClimbTask) {
    const k = String(rawKey || '').trim();
    if (!k) return '';
    if (k === 'maxClimb') return hasClimbTask ? 'taskClimb' : '';
    const m = /^task_([a-zA-Z0-9_-]+)$/.exec(k);
    if (m) return rankedTaskColKey(m[1]);
    return k;
  }
  function normalizeRankedTask(t, idx) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
    const rawId = String(t.id || `task_${idx + 1}`).trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const id = (rawId && !_SEASON_FORBIDDEN_KEYS.has(rawId) && /^[a-zA-Z0-9_-]{1,40}$/.test(rawId)) ? rawId : `task_${idx + 1}`;
    const ranks = {};
    if (t.ranks && typeof t.ranks === 'object' && !Array.isArray(t.ranks)) {
      Object.entries(t.ranks).forEach(([k, v]) => {
        const cleanK = String(k || '').trim();
        const n = Number(v);
        if (cleanK && !_SEASON_FORBIDDEN_KEYS.has(cleanK) && Number.isFinite(n)) {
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
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
    if (typeof raw.label === 'string' && raw.label.trim()) base.label = raw.label.trim();
    if (Array.isArray(raw.scoringRules)) {
      base.scoringRules = raw.scoringRules.map((r, i) => {
        const cleanOpts = {};
        if (r?.optionPoints && typeof r.optionPoints === 'object' && !Array.isArray(r.optionPoints)) {
          Object.entries(r.optionPoints).forEach(([k, v]) => {
            const cleanK = String(k || '').trim();
            const n = Number(v);
            if (cleanK && !_SEASON_FORBIDDEN_KEYS.has(cleanK) && Number.isFinite(n)) cleanOpts[cleanK] = n;
          });
        }
        return {
          id: String(r?.id || `rule_${i + 1}`),
          label: String(r?.label || r?.field || `Rule ${i + 1}`),
          phase: r?.phase === 'auto' ? 'auto' : 'teleop',
          field: String(r?.field || ''),
          type: r?.type === 'option_map' ? 'option_map' : 'per_unit',
          weight: Number.isFinite(Number(r?.weight)) ? Number(r.weight) : 1,
          optionPoints: cleanOpts
        };
      });
    }
    const rawB = (raw.bindings && typeof raw.bindings === 'object' && !Array.isArray(raw.bindings)) ? sanitizeObjMap(raw.bindings) : null;
    if (rawB) {
      base.bindings = { ...base.bindings, ...rawB };
    }
    // Migrate legacy single climb/endgame bindings into rankedTasks[] when absent.
    if (Array.isArray(raw.rankedTasks)) {
      const seenIds = new Set();
      base.rankedTasks = [];
      raw.rankedTasks.forEach((t, i) => {
        const norm = normalizeRankedTask(t, i);
        if (!norm) return;
        let uniqueId = norm.id;
        let suffix = 2;
        while (seenIds.has(uniqueId)) {
          const suffixStr = `_${suffix++}`;
          uniqueId = norm.id.slice(0, Math.max(1, 40 - suffixStr.length)) + suffixStr;
        }
        norm.id = uniqueId;
        seenIds.add(uniqueId);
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
    if (raw.tbaCoprKeys && typeof raw.tbaCoprKeys === 'object' && !Array.isArray(raw.tbaCoprKeys)) {
      base.tbaCoprKeys = { ...base.tbaCoprKeys, ...sanitizeObjMap(raw.tbaCoprKeys) };
      if (Array.isArray(raw.tbaCoprKeys.auto)) base.tbaCoprKeys.auto = raw.tbaCoprKeys.auto.map(k => String(k || '').trim()).filter(Boolean);
      if (Array.isArray(raw.tbaCoprKeys.teleop)) base.tbaCoprKeys.teleop = raw.tbaCoprKeys.teleop.map(k => String(k || '').trim()).filter(Boolean);
      if (Array.isArray(raw.tbaCoprKeys.general)) base.tbaCoprKeys.general = raw.tbaCoprKeys.general.map(k => String(k || '').trim()).filter(Boolean);
    }
    delete base.tbaCoprKeys.totalTowerFallback;
    delete base.tbaCoprKeys.autoTowerSubtract;
    if (raw.picklistSeasonal && typeof raw.picklistSeasonal === 'object' && !Array.isArray(raw.picklistSeasonal)) {
      base.picklistSeasonal = { ...base.picklistSeasonal, ...sanitizeObjMap(raw.picklistSeasonal) };
    }
    delete base.picklistSeasonal.climbBonusPerRank;
    if (raw.sim && typeof raw.sim === 'object' && !Array.isArray(raw.sim)) {
      base.sim = { ...base.sim, ...sanitizeObjMap(raw.sim) };
    }
    delete base.sim.autoClimbChance;
    delete base.sim.pitThroughputDivisor;
    if (Array.isArray(raw.hiddenLeaderboardCols)) {
      const hasClimbTask = base.rankedTasks.some(t => t && t.id === 'climb');
      const mapped = raw.hiddenLeaderboardCols
        .map(k => mapLegacyLeaderboardColKey(k, hasClimbTask))
        .filter(k => k && !_SEASON_FORBIDDEN_KEYS.has(k));
      base.hiddenLeaderboardCols = [...new Set(mapped)];
    }
    if (Array.isArray(raw.customLeaderboardCols)) {
      base.customLeaderboardCols = raw.customLeaderboardCols
        .filter(c => c && typeof c === 'object' && !Array.isArray(c) && typeof c.key === 'string' && c.key.trim() && !_SEASON_FORBIDDEN_KEYS.has(c.key.trim()))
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
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
    Object.keys(base).forEach(k => {
      if (k === 'defaultWeights') return;
      if (Object.hasOwn(raw, k) && raw[k] !== undefined && raw[k] !== null && raw[k] !== '') {
        if (typeof base[k] === 'number') {
          const n = Number(raw[k]);
          if (Number.isFinite(n)) base[k] = n;
        } else {
          base[k] = String(raw[k]);
        }
      }
    });
    if (raw.defaultWeights && typeof raw.defaultWeights === 'object' && !Array.isArray(raw.defaultWeights)) {
      ['opr', 'auto', 'rel'].forEach(wk => {
        if (!Object.hasOwn(raw.defaultWeights, wk)) return;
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
    if (cachedCfg && typeof cachedCfg === 'object' && !Array.isArray(cachedCfg) && Object.keys(cachedCfg).length) {
      const next = {};
      Object.entries(cachedCfg).forEach(([k, v]) => {
        const tk = typeof k === 'string' ? k.trim() : '';
        if (tk && !_SEASON_FORBIDDEN_KEYS.has(tk)) next[tk] = mergeSeasonConfig(v);
      });
      if (Object.keys(next).length) seasonConfigs = next;
    }
    if (cachedKey && Object.hasOwn(seasonConfigs, cachedKey)) activeSeasonKey = cachedKey;
    else if (!Object.hasOwn(seasonConfigs, activeSeasonKey)) activeSeasonKey = Object.keys(seasonConfigs)[0] || '2026';
    if (cachedGt && typeof cachedGt === 'object' && !Array.isArray(cachedGt)) globalTuning = mergeGlobalTuning(cachedGt);
  } catch (_) {}

  function persistSeasonCache() {
    try {
      localStorage.setItem('frc806_active_season', activeSeasonKey);
      lsSetJson('frc806_season_configs', seasonConfigs);
      lsSetJson('frc806_global_tuning', globalTuning);
    } catch (_) {}
  }
  function getActiveSeasonConfig() {
    if (!seasonConfigs || typeof seasonConfigs !== 'object' || Array.isArray(seasonConfigs)) seasonConfigs = { '2026': deepClone(DEFAULT_SEASON_2026) };
    if (!Object.hasOwn(seasonConfigs, activeSeasonKey)) {
      const firstKey = Object.keys(seasonConfigs)[0];
      if (firstKey) activeSeasonKey = firstKey;
      else {
        activeSeasonKey = '2026';
        seasonConfigs['2026'] = deepClone(DEFAULT_SEASON_2026);
      }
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
  // --- Admin Season Config UI ---
  let seasonActiveTab = 'scoring';
  let seasonTestSample = {};
  let seasonConfigDirty = false;
  let globalConfigDirty = false;
  let _savedSeasonSnap = null;
  let _savedSeasonSnapJson = '';
  let _savedGlobalSnap = null;
  let _savedGlobalSnapJson = '';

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
    const savedCfgs = _savedSeasonSnap?.seasonConfigs || {};
    const savedCfg = Object.hasOwn(savedCfgs, activeSeasonKey) ? savedCfgs[activeSeasonKey] : null;
    const curKeys = Object.keys(seasonConfigs || {});
    const savedKeys = Object.keys(savedCfgs);
    const curB = curCfg.bindings || {};
    const savedB = savedCfg?.bindings || {};
    const curTasks = getRankedTasks(curCfg);
    const savedTasks = Array.isArray(savedCfg?.rankedTasks) ? savedCfg.rankedTasks : [];
    const curTaskChances = curTasks.map(t => ({ id: t?.id, simAutoChance: t?.simAutoChance ?? 0.25 }));
    const savedTaskChances = savedTasks.map(t => ({ id: t?.id, simAutoChance: t?.simAutoChance ?? 0.25 }));
    const curTaskColSig = curTasks.map(t => ({ id: t?.id || '', label: t?.label || '' }));
    const savedTaskColSig = savedTasks.map(t => ({ id: t?.id || '', label: t?.label || '' }));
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
        || _stableJson(curCfg.customLeaderboardCols || []) !== _stableJson(savedCfg?.customLeaderboardCols || [])
        || _stableJson(curTaskColSig) !== _stableJson(savedTaskColSig),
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
    const undoBtn = document.getElementById('global-undo-btn');
    if (undoBtn) undoBtn.style.display = globalConfigDirty ? 'inline-block' : 'none';
    syncDirtyBorders('global');
  }
  captureSeasonSnapshot();
  captureGlobalSnapshot();
  function getFirstNumericMatchMetric() {
    const numSet = new Set(_SCORING_NUMERIC_TYPES);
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
  applyDefaultPicklistSliders();
  function getFieldOptions(target, fieldName) {
    if (!fieldName) return [];
    const metric = scoutingMetrics.find(m => m && m.target === target && m.name === fieldName);
    const raw = Array.isArray(metric?.opts) ? metric.opts : (Array.isArray(metric?.options) ? metric.options : []);
    return [...new Set(raw.map(o => String(o ?? '').trim()).filter(Boolean))];
  }
  function toggleSeasonBindingMultiValue(prop, optVal, checked) {
    const cfg = getActiveSeasonConfig();
    if (!cfg.bindings) cfg.bindings = {};
    const cur = String(cfg.bindings[prop] || '').split(',').map(s => s.trim()).filter(Boolean);
    const set = new Set(cur);
    if (checked) set.add(optVal);
    else set.delete(optVal);
    updateSeasonBinding(prop, [...set].join(', '));
  }
  function buildBindingSingleSelectHtml(prop, target, fieldName, currentVal, fallbackPlaceholder = '', allowNone = true) {
    const cur = String(currentVal ?? '').trim();
    const opts = getFieldOptions(target, fieldName);
    if (!opts.length) {
      return `<input type="text" id="bind-val-${escHtml(prop)}" value="${escHtml(currentVal ?? '')}" placeholder="${escHtml(fallbackPlaceholder)}" oninput="updateSeasonBinding('${escHtml(prop)}', this.value)" />`;
    }
    const items = [...opts];
    const hasLegacy = cur && !items.includes(cur);
    const optionsHtml = (allowNone ? `<option value="">None</option>` : '')
      + items.map(o => `<option value="${escHtml(o)}" ${o === cur ? 'selected' : ''}>${escHtml(o)}</option>`).join('')
      + (hasLegacy ? `<option value="${escHtml(cur)}" selected>${escHtml(cur)} (custom)</option>` : '');
    return `<select id="bind-val-${escHtml(prop)}" onchange="updateSeasonBinding('${escHtml(prop)}', this.value)">${optionsHtml}</select>`;
  }
  function buildBindingMultiSelectHtml(prop, target, fieldName, currentCsv, fallbackPlaceholder = '') {
    const selected = String(currentCsv ?? '').split(',').map(s => s.trim()).filter(Boolean);
    const selSet = new Set(selected);
    const opts = getFieldOptions(target, fieldName);
    if (!opts.length) {
      return `<input type="text" id="bind-val-${escHtml(prop)}" value="${escHtml(currentCsv ?? '')}" placeholder="${escHtml(fallbackPlaceholder)}" oninput="updateSeasonBinding('${escHtml(prop)}', this.value)" />`;
    }
    const allOpts = [...new Set([...opts, ...selected])];
    return `<div id="bind-val-${escHtml(prop)}" data-binding-multi="${escHtml(prop)}" style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-top:0.3rem; padding:0.4rem 0.5rem; background:var(--bg); border:1px solid var(--border); border-radius:8px; min-height:38px;">`
      + allOpts.map(o => {
        const isChecked = selSet.has(o);
        const isLegacy = !opts.includes(o);
        return `<label style="display:inline-flex; align-items:center; gap:0.3rem; margin:0; font-size:0.78rem; font-weight:500; color:var(--text); background:var(--surface-2); border:1px solid var(--border); border-radius:6px; padding:0.2rem 0.45rem; cursor:pointer;"><input type="checkbox" value="${escHtml(o)}" ${isChecked ? 'checked' : ''} onchange="toggleSeasonBindingMultiValue('${escHtml(prop)}', this.value, this.checked)" style="width:auto; margin:0;" /><span>${escHtml(o)}${isLegacy ? ' (custom)' : ''}</span></label>`;
      }).join('')
      + `</div>`;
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
  function toggleSeasonCustomLeaderboardMatchValue(key, optVal, checked) {
    const cfg = getActiveSeasonConfig();
    const col = (Array.isArray(cfg.customLeaderboardCols) ? cfg.customLeaderboardCols : []).find(c => c && c.key === key);
    if (!col) return;
    const cur = String(col.matchValue || '').split(',').map(s => s.trim()).filter(Boolean);
    const set = new Set(cur);
    if (checked) set.add(optVal);
    else set.delete(optVal);
    updateSeasonCustomLeaderboardCol(key, 'matchValue', [...set].join(', '));
  }
  function buildCustomColMatchValueHtml(col) {
    const curCsv = String(col?.matchValue ?? '');
    const opts = getFieldOptions('match', col?.field || '');
    if (!opts.length) {
      return `<input type="text" data-col-key="${escHtml(col.key)}" value="${escHtml(curCsv)}" placeholder="value (e.g. Yes)" oninput="updateSeasonCustomLeaderboardCol(this.dataset.colKey, 'matchValue', this.value)" style="width:110px; margin:0; padding:0.25rem 0.4rem; font-size:0.8rem;" />`;
    }
    const selected = curCsv.split(',').map(s => s.trim()).filter(Boolean);
    const selSet = new Set(selected);
    const allOpts = [...new Set([...opts, ...selected])];
    return `<div data-col-match-multi="${escHtml(col.key)}" style="display:flex; flex-wrap:wrap; gap:0.25rem; align-items:center; padding:0.2rem 0.35rem; background:var(--bg); border:1px solid var(--border); border-radius:6px;">`
      + allOpts.map(o => {
        const isChecked = selSet.has(o);
        const isLegacy = !opts.includes(o);
        return `<label style="display:inline-flex; align-items:center; gap:0.25rem; margin:0; font-size:0.75rem; font-weight:500; color:var(--text); background:var(--surface-2); border:1px solid var(--border); border-radius:5px; padding:0.15rem 0.4rem; cursor:pointer;"><input type="checkbox" value="${escHtml(o)}" ${isChecked ? 'checked' : ''} data-col-key="${escHtml(col.key)}" onchange="toggleSeasonCustomLeaderboardMatchValue(this.dataset.colKey, this.value, this.checked)" style="width:auto; margin:0;" /><span>${escHtml(o)}${isLegacy ? ' (custom)' : ''}</span></label>`;
      }).join('')
      + `</div>`;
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
    if (!newKey || !Object.hasOwn(seasonConfigs, newKey)) return;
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
    if (Object.hasOwn(seasonConfigs, key)) {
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
    if (Object.hasOwn(seasonConfigs, key)) {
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
    seasonConfigs[activeSeasonKey] = deepClone(DEFAULT_SEASON_2026);
    seasonTestSample = {};
    applyLeaderboardColOrder();
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    renderSeasonConfig();
    refreshDependentViews();
    const msg = document.getElementById('season-save-msg');
    if (msg) { msg.style.color = 'var(--muted)'; msg.textContent = 'Reset to defaults. Click Save Season Config to persist in D1.'; }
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
      if (prop === 'type' && rule.field) {
        delete seasonTestSample[rule.field];
      }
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
    if (prop === 'label') {
      const titleEl = document.querySelector(`.season-task-card[data-task-idx="${idx}"] .season-task-title`);
      if (titleEl) titleEl.textContent = task.label || task.id;
    }
    markSeasonConfigDirty(true);
    persistSeasonCache();
    if (prop === 'autoField' || prop === 'endField' || prop === 'pitField' || prop === 'label') {
      if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
    }
    refreshDependentViews();
  }
  function deleteSeasonRankedTask(idx) {
    const cfg = getActiveSeasonConfig();
    if (!Array.isArray(cfg.rankedTasks) || !cfg.rankedTasks[idx]) return;
    const [removed] = cfg.rankedTasks.splice(idx, 1);
    const colKey = removed?.id ? rankedTaskColKey(removed.id) : '';
    const legacyColKey = removed?.id ? `task_${removed.id}` : '';
    if (colKey) {
      if (Array.isArray(cfg.hiddenLeaderboardCols)) {
        cfg.hiddenLeaderboardCols = cfg.hiddenLeaderboardCols.filter(k => k !== colKey && k !== legacyColKey);
      }
      leaderboardColOrder = leaderboardColOrder.filter(k => k !== colKey && k !== legacyColKey);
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
    if (!cfg.tbaCoprKeys) cfg.tbaCoprKeys = { auto: [], teleop: [], general: [] };
    if (prop === 'auto' || prop === 'teleop' || prop === 'general') {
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
      if (typeof logAudit === 'function') logAudit(`Saved season config "${activeSeasonKey}"`);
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
      if (typeof logAudit === 'function') logAudit('Saved global config');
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
    const copr = cfg.tbaCoprKeys || { auto: [], teleop: [], general: [] };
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
    let bodyHtml = '';
    if (seasonActiveTab === 'scoring') {
      const rulesHtml = rules.length ? `
        <div style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:0.82rem; min-width:720px;">
            <thead>
              <tr class="muted" style="text-align:left; border-bottom:1px solid var(--border); font-size:0.75rem; text-transform:uppercase; letter-spacing:0.04em;">
                <th style="padding:0.4rem 0.35rem;">Rule Label</th>
                <th style="padding:0.4rem 0.35rem;">Phase</th>
                <th style="padding:0.4rem 0.35rem;">Form Question</th>
                <th style="padding:0.4rem 0.35rem;">Type</th>
                <th style="padding:0.4rem 0.35rem;">Weight / Option=Pts</th>
                <th style="padding:0.4rem 0.35rem; text-align:right;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${rules.map((r, i) => `
                <tr class="season-rule-row" data-rule-idx="${i}" style="border-bottom:1px solid var(--border);">
                  <td style="padding:0.4rem 0.3rem;"><input type="text" value="${escHtml(r.label || '')}" placeholder="Rule label" oninput="updateSeasonScoringRule(${i}, 'label', this.value)" style="width:130px; margin:0;" /></td>
                  <td style="padding:0.4rem 0.3rem;"><select onchange="updateSeasonScoringRule(${i}, 'phase', this.value)" style="width:auto; margin:0;">
                    <option value="auto" ${r.phase === 'auto' ? 'selected' : ''}>Auto</option>
                    <option value="teleop" ${r.phase !== 'auto' ? 'selected' : ''}>Teleop</option>
                  </select></td>
                  <td style="padding:0.4rem 0.3rem;"><select onchange="updateSeasonScoringRule(${i}, 'field', this.value)" style="width:auto; max-width:190px; margin:0;">${buildMetricOptionsHtml('match', r.field || '', r.type === 'option_map' ? ['single', 'multi', 'text'] : _SCORING_NUMERIC_TYPES)}</select></td>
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
              <strong style="font-size:0.88rem;"><span class="season-task-title">${escHtml(t.label || t.id)}</span> <span class="muted" style="font-weight:400; font-size:0.76rem;">(${escHtml(t.id)})</span></strong>
              <button type="button" class="btn btn-secondary btn-sm" onclick="deleteSeasonRankedTask(${idx})">Delete Task</button>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(210px, 1fr)); gap:0.65rem;">
              <label style="font-size:0.82rem; margin:0;">Task Label<input type="text" value="${escHtml(t.label || '')}" placeholder="Climb, Hang, Barge, Trap" oninput="updateSeasonRankedTask(${idx}, 'label', this.value)" onchange="renderSeasonConfig();" /></label>
              <label style="font-size:0.82rem; margin:0;">Endgame / Match Field<select onchange="updateSeasonRankedTask(${idx}, 'endField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('match', t.endField || '', ['single', 'text'])}</select></label>
              <label style="font-size:0.82rem; margin:0;">Auto Field (optional)<select onchange="updateSeasonRankedTask(${idx}, 'autoField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('match', t.autoField || '', ['single', 'text'])}</select></label>
              <label style="font-size:0.82rem; margin:0;">Pit Max Field (optional)<select onchange="updateSeasonRankedTask(${idx}, 'pitField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('pit', t.pitField || '', ['single', 'text'])}</select></label>
              <label style="font-size:0.82rem; margin:0;">Option Ranks (Option=Rank)<input type="text" value="${escHtml(formatKvMap(t.ranks))}" placeholder="None=0, Level 1=1" oninput="updateSeasonRankedTask(${idx}, 'ranks', this.value)" /></label>
            </div>
          </div>
        `).join('')
        : '<p class="muted" style="font-size:0.84rem; margin:0;">No ranked tasks configured. Click <strong>+ Add Ranked Task</strong> to track an optional endgame or special task (e.g. Climb, Barge, Trap).</p>';
      bodyHtml = `
        <div class="card" data-season-section="scoring" style="margin-bottom:1rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.5rem;">
            <h3 style="margin:0;">Scouting OPR Scoring Rules</h3>
            <button type="button" class="btn btn-secondary btn-sm" onclick="addSeasonScoringRule()">+ Add Rule</button>
          </div>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.65rem 0;">Add one rule per scored action (e.g. Auto Fuel, Teleop Fuel, Endgame Climb). Option Map supports both single-choice and multi-select checkboxes (sums all selected options).</p>
          <div style="margin-bottom:0.85rem;">${rulesHtml}</div>
          <div style="background:var(--surface-2); border:1px solid var(--border); border-radius:8px; padding:0.75rem;">
            <strong style="font-size:0.88rem;">Test Calculation Preview</strong>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(150px, 1fr)); gap:0.5rem; margin:0.5rem 0;">${sampleInputsHtml}</div>
            <div id="season-test-preview" style="font-size:0.9rem;"></div>
          </div>
        </div>

        <div class="card" data-season-section="roles" style="margin-bottom:1rem;">
          <h3 style="margin:0 0 0.25rem 0;">Match Analytics &amp; Roles</h3>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Select <code>None (Disabled)</code> to unlock a question in the Form Builder and skip that metric gracefully.</p>
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:0.65rem;">
            <label style="font-size:0.82rem; margin:0;">Problems / Reliability (Match)<select id="bind-problemsField" onchange="updateSeasonBinding('problemsField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('match', b.problemsField || '', ['single', 'text'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Problem "Yes" Value${buildBindingSingleSelectHtml('problemsYesValue', 'match', b.problemsField, b.problemsYesValue || 'Yes', 'Yes', false)}</label>
            <label style="font-size:0.82rem; margin:0;">Primary Role (Match)<select id="bind-mainRoleField" onchange="updateSeasonBinding('mainRoleField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('match', b.mainRoleField || '', ['single', 'text'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Offense Role Values${buildBindingMultiSelectHtml('offenseRoleValue', 'match', b.mainRoleField, b.offenseRoleValue || '', 'Shooting, Coral, Algae')}</label>
            <label style="font-size:0.82rem; margin:0;">Defense Role Values${buildBindingMultiSelectHtml('defenseRoleValue', 'match', b.mainRoleField, b.defenseRoleValue || '', 'Defense/Ferry')}</label>
            <label style="font-size:0.82rem; margin:0;">Speed Rating (Match)<select id="bind-speedField" onchange="updateSeasonBinding('speedField', this.value)">${buildMetricOptionsHtml('match', b.speedField || '', [..._NUMERIC_METRIC_TYPES, 'single'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Driver Skill (Match)<select id="bind-driverSkillField" onchange="updateSeasonBinding('driverSkillField', this.value)">${buildMetricOptionsHtml('match', b.driverSkillField || '', _NUMERIC_METRIC_TYPES)}</select></label>
          </div>
        </div>

        <div class="card" data-season-section="tasks" style="margin-bottom:1rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.35rem;">
            <h3 style="margin:0;">Optional Ranked Tasks</h3>
            <button type="button" class="btn btn-secondary btn-sm" onclick="addSeasonRankedTask()">+ Add Ranked Task</button>
          </div>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Track zero, one, or multiple ranked tasks (e.g. Climb, Barge, Trap). Deleting a task removes its column and badge everywhere and unlocks its Form Builder fields.</p>
          ${rankedTasksHtml}
        </div>

        <div class="card" data-season-section="auto" style="margin-bottom:1rem;">
          <h3 style="margin:0 0 0.25rem 0;">Auto Path &amp; Check</h3>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Bindings for autonomous field path drawing and checking whether a team ran an auto.</p>
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:0.65rem;">
            <label style="font-size:0.82rem; margin:0;">Auto Path Drawing (Match)<select id="bind-autoPathField" onchange="updateSeasonBinding('autoPathField', this.value)">${buildMetricOptionsHtml('match', b.autoPathField || '', ['field'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Has Auto Check (Match)<select id="bind-hasAutoField" onchange="updateSeasonBinding('hasAutoField', this.value)">${buildMetricOptionsHtml('match', b.hasAutoField || '', ['single', 'text'])}</select></label>
          </div>
        </div>

        <div class="card" data-season-section="pit" style="margin-bottom:1rem;">
          <h3 style="margin:0 0 0.25rem 0;">Pit vs. Match Consistency</h3>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Fields compared between Pit Scouting and Match Scouting to flag mismatches in Insights.</p>
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:0.65rem;">
            <label style="font-size:0.82rem; margin:0;">Drivetrain Type (Match/Pit)<select id="bind-drivetrainField" onchange="updateSeasonBinding('drivetrainField', this.value)">${buildMetricOptionsHtml('match', b.drivetrainField || '', ['single', 'text'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Mechanism / Shooter (Match/Pit)<select id="bind-mechanismField" onchange="updateSeasonBinding('mechanismField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('match', b.mechanismField || '', ['single', 'text'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Mechanism "None" Value${buildBindingSingleSelectHtml('mechanismNoneValue', 'match', b.mechanismField, b.mechanismNoneValue || '', 'No shooter')}</label>
            <label style="font-size:0.82rem; margin:0;">Pit Can Score<select id="bind-pitCanScoreField" onchange="updateSeasonBinding('pitCanScoreField', this.value)">${buildMetricOptionsHtml('pit', b.pitCanScoreField || '', ['single', 'text'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Pit Capabilities<select id="bind-pitCapsField" onchange="updateSeasonBinding('pitCapsField', this.value); renderSeasonConfig();">${buildMetricOptionsHtml('pit', b.pitCapsField || '', ['multi', 'single', 'text'])}</select></label>
            <label style="font-size:0.82rem; margin:0;">Pit Primary Capability Value${buildBindingSingleSelectHtml('pitPrimaryCapValue', 'pit', b.pitCapsField, b.pitPrimaryCapValue || '', 'Shooting')}</label>
          </div>
        </div>
      `;
    } else if (seasonActiveTab === 'tuning') {
      bodyHtml = `
        <div class="card" data-season-section="copr" style="margin-bottom:1rem;">
          <h3 style="margin:0 0 0.25rem 0;">Seasonal TBA COPR Keys</h3>
          <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Component OPR keys returned by The Blue Alliance. Auto and Teleop feed the phase split math; all three display as badges in Team Insights.</p>
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(240px, 1fr)); gap:0.65rem;">
            <label style="font-size:0.82rem; margin:0;">Auto COPR Keys (comma-sep)<input type="text" value="${escHtml((copr.auto || []).join(', '))}" oninput="updateSeasonCoprKey('auto', this.value)" /></label>
            <label style="font-size:0.82rem; margin:0;">Teleop COPR Keys (comma-sep)<input type="text" value="${escHtml((copr.teleop || []).join(', '))}" oninput="updateSeasonCoprKey('teleop', this.value)" /></label>
            <label style="font-size:0.82rem; margin:0;">General COPR Keys (comma-sep)<input type="text" value="${escHtml((copr.general || []).join(', '))}" oninput="updateSeasonCoprKey('general', this.value)" /></label>
          </div>
        </div>
        <div class="card" data-season-section="thresholds">
          <h3 style="margin:0 0 0.25rem 0;">Seasonal Picklist Thresholds</h3>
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
              ${c.agg === 'pct' ? buildCustomColMatchValueHtml(c) : ''}
            </div>`
          : (isTask
            ? escHtml(`Ranked Task (${c.task?.label || c.task?.id || 'Task'})`)
            : (bindSpec
              ? `<select class="season-lb-bind" data-col-key="${escHtml(c.key)}" data-bind-prop="${escHtml(bindSpec.prop)}" onchange="updateSeasonBinding(this.dataset.bindProp, this.value); renderSeasonConfig();" style="width:auto; max-width:210px; margin:0; padding:0.25rem 1.85rem 0.25rem 0.45rem; font-size:0.8rem;">${buildMetricOptionsHtml('match', b[bindSpec.prop] || '', bindSpec.types)}</select>`
              : escHtml(info.sourceLabel)));
        const labelCellHtml = isCustom
          ? `<input type="text" data-col-key="${escHtml(c.key)}" value="${escHtml(c.label || '')}" placeholder="Column name" oninput="this.style.width = Math.max(8, Math.min(28, (this.value || this.placeholder).length + 2)) + 'ch'; updateSeasonCustomLeaderboardCol(this.dataset.colKey, 'label', this.value)" style="width:${Math.max(8, Math.min(28, ((c.label || 'Column name').length + 2)))}ch; min-width:8ch; max-width:28ch; margin:0; padding:0.25rem 0.4rem; font-size:0.82rem;" /> <span class="badge" style="font-size:0.68rem;">Custom</span>`
          : `<strong>${escHtml(lbl)}</strong> <span class="muted" style="font-size:0.75rem;">(${escHtml(c.key)})</span>`;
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
              <h3 style="margin:0 0 0.2rem 0;">Leaderboard Columns &amp; Bindings</h3>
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
          <h3 style="margin-top:0;">Simulation Mode Tuning</h3>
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
          <div style="display:flex; gap:0.4rem; flex-wrap:nowrap; align-items:center; overflow-x:auto; max-width:100%;">
            <button type="button" class="btn btn-secondary btn-sm" style="white-space:nowrap;" onclick="exportSeasonConfigJSON()">Export JSON</button>
            <label class="btn btn-secondary btn-sm" style="cursor:pointer; display:inline-flex; align-items:center; margin:0; white-space:nowrap;">Import JSON <input type="file" id="season-import-file" accept=".json,application/json" onchange="importSeasonConfigJSON(this)" class="sr-only" /></label>
            <button type="button" class="btn btn-secondary btn-sm" style="white-space:nowrap;" onclick="resetCurrentSeasonTo2026()">Reset to 2026 Default</button>
            <button type="button" class="btn btn-sm" style="white-space:nowrap;" onclick="saveSeasonConfigToD1()">Save Season Config</button>
          </div>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center; margin-bottom:0.75rem;">
          <select id="season-select" onchange="switchActiveSeason(this.value)" style="width:auto; min-width:200px; margin:0;">${seasonOpts}</select>
          <input type="text" id="season-label-input" value="${escHtml(cfg.label || activeSeasonKey)}" placeholder="Season label" oninput="updateSeasonLabel(this.value)" style="width:180px; margin:0;" />
          <button type="button" class="btn btn-secondary btn-sm" onclick="createNewSeasonPreset()">+ New Season</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="cloneCurrentSeasonPreset()">Clone Current</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="deleteCurrentSeasonPreset()" ${keys.length <= 1 ? 'disabled' : ''}>Delete Season</button>
        </div>
        <div id="season-save-msg" class="muted" style="font-size:0.84rem; margin-bottom:0.65rem;"></div>
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" style="${tabBtnStyle('scoring')}" onclick="setSeasonConfigTab('scoring')">Scoring &amp; Bindings</button>
          <button type="button" class="btn btn-secondary btn-sm" style="${tabBtnStyle('leaderboard')}" onclick="setSeasonConfigTab('leaderboard')">Leaderboard Columns</button>
          <button type="button" class="btn btn-secondary btn-sm" style="${tabBtnStyle('tuning')}" onclick="setSeasonConfigTab('tuning')">TBA &amp; Thresholds</button>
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
        const isPlainObj = v => Boolean(v && typeof v === 'object' && !Array.isArray(v));
        const wrapper = isPlainObj(raw.seasonConfig) ? raw.seasonConfig : raw;
        const cfgsObj = isPlainObj(wrapper.seasonConfigs)
          ? wrapper.seasonConfigs
          : (isPlainObj(wrapper.season_configs) ? wrapper.season_configs : null);
        const gtObj = isPlainObj(wrapper.globalTuning)
          ? wrapper.globalTuning
          : (isPlainObj(wrapper.global_tuning)
            ? wrapper.global_tuning
            : (isPlainObj(raw.globalTuning) ? raw.globalTuning : (isPlainObj(raw.global_tuning) ? raw.global_tuning : null)));
        const activeKey = typeof wrapper.activeSeason === 'string' ? wrapper.activeSeason.trim()
          : (typeof wrapper.active_season === 'string' ? wrapper.active_season.trim() : '');
        const validSeasonKeyRe = /^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,63}$/;
        let summary = '';
        if (cfgsObj && Object.keys(cfgsObj).length) {
          const next = {};
          Object.entries(cfgsObj).forEach(([k, v]) => {
            const tk = typeof k === 'string' ? k.trim() : '';
            if (tk && !_SEASON_FORBIDDEN_KEYS.has(tk) && validSeasonKeyRe.test(tk) && isPlainObj(v)) {
              next[tk] = mergeSeasonConfig(v);
            }
          });
          if (!Object.keys(next).length) throw new Error('No valid season presets found in seasonConfigs.');
          seasonConfigs = next;
          if (activeKey && Object.hasOwn(seasonConfigs, activeKey)) activeSeasonKey = activeKey;
          else if (!Object.hasOwn(seasonConfigs, activeSeasonKey)) activeSeasonKey = Object.keys(seasonConfigs)[0];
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
    root.innerHTML = `
      <div class="card" style="margin-bottom:1rem;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.75rem; margin-bottom:0.5rem;">
          <div>
            <h2 style="margin:0 0 0.25rem 0;">Global Config <span id="global-dirty-badge" class="badge badge-warn" style="display:${globalConfigDirty ? 'inline-block' : 'none'}; font-size:0.72rem; vertical-align:middle; margin-left:0.35rem;">Unsaved changes</span></h2>
            <p class="muted" style="font-size:0.86rem; margin:0;">Shared math, OPR blending, reliability, Auto-DNP, and default picklist weights that apply across <strong>all</strong> seasons. Press <code>Ctrl+S</code> to save.</p>
          </div>
          <div style="display:flex; gap:0.4rem; flex-wrap:nowrap; align-items:center; overflow-x:auto; max-width:100%;">
            <button type="button" class="btn btn-secondary btn-sm" style="white-space:nowrap;" onclick="exportGlobalConfigJSON()">Export JSON</button>
            <label class="btn btn-secondary btn-sm" style="cursor:pointer; display:inline-flex; align-items:center; margin:0; white-space:nowrap;">Import JSON <input type="file" id="global-import-file" accept=".json,application/json" onchange="importGlobalConfigJSON(this)" class="sr-only" /></label>
            <button type="button" class="btn btn-secondary btn-sm" style="white-space:nowrap;" onclick="resetGlobalConfigToDefault()">Reset Defaults</button>
            <button type="button" id="global-undo-btn" class="btn btn-secondary btn-sm" style="white-space:nowrap; display:${globalConfigDirty ? 'inline-block' : 'none'};" onclick="undoGlobalConfigChanges()">Undo Changes</button>
            <button type="button" class="btn btn-sm" style="white-space:nowrap;" onclick="saveGlobalConfigToD1()">Save Global Config</button>
          </div>
        </div>
        <div id="global-save-msg" class="muted" style="font-size:0.84rem;"></div>
      </div>

      <div class="card" data-global-section="blend" style="margin-bottom:1rem;">
        <h3 style="margin:0 0 0.25rem 0;">OPR Blend Tuning</h3>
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
        <h3 style="margin:0 0 0.25rem 0;">Trend &amp; Reliability</h3>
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
        <h3 style="margin:0 0 0.25rem 0;">Picklist Cutoffs &amp; Auto-DNP Rules</h3>
        <p class="muted" style="font-size:0.82rem; margin:0 0 0.75rem 0;">Rank and reliability thresholds for auto-sorting teams into Defense and flagging Do Not Pick.</p>
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(200px, 1fr)); gap:0.65rem;">
          <label style="font-size:0.82rem; margin:0;">Recent Problems for Auto-DNP<input type="number" min="1" value="${escHtml(gt.dnpProblemThreshold)}" oninput="updateGlobalTuningVal('dnpProblemThreshold', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Problem matches in recent window.</small></label>
          <label style="font-size:0.82rem; margin:0;">Min Reliability % (Auto-DNP)<input type="number" min="0" max="100" value="${escHtml(gt.dnpReliabilityThreshold)}" oninput="updateGlobalTuningVal('dnpReliabilityThreshold', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Below this % flags Auto-DNP.</small></label>
          <label style="font-size:0.82rem; margin:0;">Defense-Exempt Top Rank<input type="number" min="1" value="${escHtml(gt.top16Cutoff)}" oninput="updateGlobalTuningVal('top16Cutoff', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Protected from stat-only Defense sort.</small></label>
          <label style="font-size:0.82rem; margin:0;">Auto-DNP Rank Cutoff<input type="number" min="1" value="${escHtml(gt.top32Cutoff)}" oninput="updateGlobalTuningVal('top32Cutoff', this.value)" /><small class="muted" style="font-weight:400; display:block; margin-top:-0.5rem;">Non-defense teams below rank = DNP.</small></label>
        </div>
      </div>

      <div class="card" data-global-section="weights">
        <h3 style="margin:0 0 0.25rem 0;">Default Picklist Slider Weights</h3>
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
    globalTuning = deepClone(DEFAULT_GLOBAL_TUNING);
    markGlobalConfigDirty(true);
    persistSeasonCache();
    if (typeof applyDefaultPicklistSliders === 'function') applyDefaultPicklistSliders();
    renderGlobalConfig();
    refreshDependentViews();
    const msg = document.getElementById('global-save-msg');
    if (msg) { msg.style.color = 'var(--muted)'; msg.textContent = 'Reset to defaults. Click Save Global Config to persist in D1.'; }
  }

  function undoGlobalConfigChanges() {
    if (!_savedGlobalSnap) return;
    globalTuning = deepClone(_savedGlobalSnap);
    markGlobalConfigDirty(false);
    persistSeasonCache();
    if (typeof applyDefaultPicklistSliders === 'function') applyDefaultPicklistSliders();
    renderGlobalConfig();
    refreshDependentViews();
    const msg = document.getElementById('global-save-msg');
    if (msg) { msg.style.color = 'var(--muted)'; msg.textContent = 'Reverted unsaved changes.'; }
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


