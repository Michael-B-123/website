// FRC 806 Scouting PWA — RBAC, Theme, Form Builder, Audit Log, Scheduler, Events, Backup/Restore, API Tests, D1 Loader, Users, Sim Mode & Bulk CSV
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
    const applyStyle = () => {
      ctx.strokeStyle = '#f97316';
      ctx.fillStyle = '#f97316';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    };
    canvas._resetDrawing = () => {
      if (activePointerId !== null) {
        try { canvas.releasePointerCapture?.(activePointerId); } catch (_) {}
      }
      drawing = false;
      activePointerId = null;
    };
    canvas.addEventListener('pointerdown', e =>{
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (drawing && activePointerId !== null && e.pointerId !== activePointerId) return;
      const pos = getPos(e);
      if (!pos) return;
      const [x, y] = pos;
      drawing = true;
      activePointerId = e.pointerId;
      try { canvas.setPointerCapture?.(e.pointerId); } catch (_) {}
      canvas.dataset.marked = 'true';
      if (!canvas._strokes) canvas._strokes = [];
      canvas._strokes.push([[x / canvas.width, y / canvas.height]]);
      applyStyle();
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
      if (typeof onMark === 'function') onMark();
    });
    canvas.addEventListener('pointermove', e =>{
      if (!drawing || (activePointerId !== null && e.pointerId !== activePointerId)) return;
      const pos = getPos(e);
      if (!pos) return;
      const [x, y] = pos;
      const curStroke = (canvas._strokes && canvas._strokes.length) ? canvas._strokes[canvas._strokes.length - 1] : null;
      const prevNorm = curStroke && curStroke.length ? curStroke[curStroke.length - 1] : null;
      applyStyle();
      ctx.beginPath();
      if (prevNorm) ctx.moveTo(prevNorm[0] * canvas.width, prevNorm[1] * canvas.height);
      else ctx.moveTo(x, y);
      ctx.lineTo(x, y);
      ctx.stroke();
      if (curStroke) curStroke.push([x / canvas.width, y / canvas.height]);
    });
    const stop = e =>{
      if (activePointerId !== null && e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
      if (activePointerId !== null) {
        try { canvas.releasePointerCapture?.(activePointerId); } catch (_) {}
      }
      drawing = false;
      activePointerId = null;
    };
    const onWindowPointerUp = e => {
      if (!canvas.isConnected) {
        window.removeEventListener('pointerup', onWindowPointerUp);
        drawing = false;
        activePointerId = null;
        return;
      }
      stop(e);
    };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    canvas.addEventListener('lostpointercapture', stop);
    window.addEventListener('pointerup', onWindowPointerUp);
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
          <button type="button" class="btn btn-secondary btn-sm" onclick="const c=this.closest('.scout-field').querySelector('canvas');if(c){c._resetDrawing?.();c._strokes=[];c.dataset.marked='false';drawRebuiltField(c);}updateConditionalFields('${cid}');">Clear</button>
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

  function renderAdminMetricsLists() {
    const renderList = (target) =>{
      const items = scoutingMetrics.map((m, i) =>({ m, i })).filter(x =>x.m.target === target);
      return items.map(({ m, i }, pos) =>{
        const reasons = getFieldBindingReasons(m.target, m.name);
        const locked = reasons.length > 0;
        const lockTitle = locked ? `Locked by Season Config (${reasons.join(', ')})` : '';
        return `
        <div id="metric-row-${i}" style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; background:var(--surface-2); padding:0.35rem 0.6rem; border-radius:6px; font-size:0.82rem; flex-wrap:wrap;">
          <span style="flex:1;">${escHtml(m.name)} <span class="muted">(${escHtml(m.type)})</span>${locked ? ` <span class="badge" title="${escHtml(lockTitle)}">🔒</span>` : ''} ${m.showIf ? '<span class="badge badge-warn">if prev="' + escHtml(m.showIf) + '"</span>' : ''}</span>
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
    const mEl = document.getElementById('admin-metrics-match');
    const pEl = document.getElementById('admin-metrics-pit');
    if (mEl) mEl.innerHTML = renderList('match');
    if (pEl) pEl.innerHTML = renderList('pit');
    updateFormUndoBtn();
  }

  function renderScoutingMetrics() {
    document.getElementById('custom-scouting-metrics').innerHTML =
      scoutingMetrics.map((m, i) =>m.target === 'match' ? renderFieldHTML(m, i) : '').join('');
    document.getElementById('custom-pit-metrics').innerHTML =
      scoutingMetrics.map((m, i) =>m.target === 'pit' ? renderFieldHTML(m, i) : '').join('');
    renderAdminMetricsLists();
    clearCanvas();
    initFieldDrawCanvases();
    updateConditionalFields('custom-scouting-metrics');
    updateConditionalFields('custom-pit-metrics');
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
          <input type="number" id="edit-min-${idx}" value="${esc(m.min ?? 1)}" placeholder="Min" style="margin:0;" />
          <input type="number" id="edit-max-${idx}" value="${esc(m.max ?? 10)}" placeholder="Max" style="margin:0;" />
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
      <select class="sched-cell-select" onchange="updateRowBusyStates(this.closest('tr'))" style="margin:0;">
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
      const prevEv = sel.value;
      let addedOpt = null;
      if (![...sel.options].some(o => o.value === key)) {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = key + (data.name ? ' (' + data.name + ')' : '');
        sel.appendChild(opt);
        addedOpt = opt;
      }
      sel.value = key;
      try {
        await onEventChange(false, cleanTeams, { throwOnSaveError: true });
      } catch (saveErr) {
        if (addedOpt) addedOpt.remove();
        sel.value = prevEv;
        throw saveErr;
      }
      input.value = '';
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
  async function onEventChange(skipSave, preloadedTeams, opts) {
    const myEventSeq = ++eventChangeSeq;
    const cachedOnly = Boolean(opts?.cachedOnly)
      || (typeof isCachedOfflineSession !== 'undefined' && isCachedOfflineSession && typeof authSessionExpired !== 'undefined' && authSessionExpired);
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
          body: JSON.stringify({ active_event: ev, events }),
          silent: Boolean(opts?.throwOnSaveError)
        });
      } catch (err) {
        if (opts?.throwOnSaveError) throw err;
      }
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
      if (!isOffline && !cachedOnly && typeof fetchTbaMatchesCached === 'function') {
        fetchTbaMatchesCached(ev).then(() => {
          if (myEventSeq === eventChangeSeq && typeof syncMatchTeamFromTBA === 'function') syncMatchTeamFromTBA();
        }).catch(() => {});
      }
      let loadedTeams = false;
      let tbaErrMsg = '';
      let tbaSilentFallback = cachedOnly;
      if (Array.isArray(preloadedTeams)) {
        teams.length = 0;
        teams.push(...preloadedTeams);
        loadedTeams = true;
        if (typeof renderTeams === 'function') renderTeams();
      } else if (!cachedOnly) try {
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
        if (err?.isAuthExpired || err?.status === 401) {
          authSessionExpired = true;
          if (typeof updateNetworkStatus === 'function') updateNetworkStatus(isOffline);
        }
        tbaSilentFallback = Boolean(err?.isNetworkError || (typeof isCachedOfflineSession !== 'undefined' && isCachedOfflineSession && (err?.isAuthExpired || err?.status === 401)));
        tbaErrMsg = err?.message || 'Failed to reach TBA.';
      }
      if (myEventSeq !== eventChangeSeq) return;
      if (!loadedTeams) {
        const cachedTeams = lsGetJson('frc806_cache_teams_' + ev, null);
        if (Array.isArray(cachedTeams) && cachedTeams.length) {
          teams.length = 0;
          teams.push(...cachedTeams);
          if (typeof renderTeams === 'function') renderTeams();
          if (!tbaSilentFallback) {
            showGlobalError(`Failed to load TBA teams for ${ev} (${tbaErrMsg}). Showing cached team list.`);
          }
        } else {
          teams.length = 0;
          if (typeof renderTeams === 'function') renderTeams();
          if (!tbaSilentFallback) {
            showGlobalError(`Failed to load TBA teams for ${ev} (${tbaErrMsg}). No cached teams available.`);
          }
        }
      }
    } else {
      teams.length = 0;
      if (typeof renderTeams === 'function') renderTeams();
    }

    if (typeof loadD1ScoutingData === 'function') await loadD1ScoutingData(ev, cachedOnly ? { cachedOnly: true } : undefined);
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
      data.seasonConfig = { activeSeason: activeSeasonKey, seasonConfigs };
      included.push('Season Config');
    }
    if (inc('bk-global')) {
      data.globalTuning = globalTuning;
      included.push('Global Config');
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
        const hasSeasonConfig = Boolean(d.seasonConfig && typeof d.seasonConfig === 'object' && !Array.isArray(d.seasonConfig) && ((d.seasonConfig.seasonConfigs && typeof d.seasonConfig.seasonConfigs === 'object' && !Array.isArray(d.seasonConfig.seasonConfigs) && Object.keys(d.seasonConfig.seasonConfigs).length) || typeof d.seasonConfig.activeSeason === 'string'));
        const hasGlobalConfig = Boolean((d.globalTuning && typeof d.globalTuning === 'object' && !Array.isArray(d.globalTuning)) || (d.seasonConfig && typeof d.seasonConfig === 'object' && !Array.isArray(d.seasonConfig) && d.seasonConfig.globalTuning && typeof d.seasonConfig.globalTuning === 'object' && !Array.isArray(d.seasonConfig.globalTuning)));
        const found = [];
        if (hasEvents) found.push(`Events (${d.events.length})`);
        if (hasLocks) found.push(`Locks (${d.lockedEvents.length})`);
        if (hasSeasonConfig) found.push('Season Config');
        if (hasGlobalConfig) found.push('Global Config');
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
        let eventsSavedOk = !hasEvents;
        if (hasEvents) {
          const validEvents = d.events.filter(x => x && typeof x.key === 'string' && x.key.trim()).map(x => ({ key: x.key.trim(), label: String(x.label || x.name || x.key).trim() }));
          if (validEvents.length) {
            try {
              const payload = { events: validEvents };
              if (ev) payload.active_event = ev;
              await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), silent: true });
              eventsSavedOk = true;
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
              eventsSavedOk = false;
              sectionErrors.push('Events: ' + (err?.message || 'Error'));
            }
          }
        }
        if (ev && evChooser && eventsSavedOk) {
          if (![...evChooser.options].some(o => o.value === ev)) {
            const opt = document.createElement('option');
            opt.value = ev;
            opt.textContent = ev;
            evChooser.appendChild(opt);
          }
          evChooser.value = ev;
          if (ev !== currentEv) {
            try { localStorage.setItem('frc806_active_event', ev); } catch (_) {}
            if (!hasEvents) {
              const eventsList = [...evChooser.options].filter(o => o.value).map(o => ({ key: o.value, label: o.textContent }));
              await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active_event: ev, events: eventsList }), silent: true }).catch(() => {});
            }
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
        const restoredTeams = Array.isArray(d.teams) && d.teams.length > 0;
        if (restoredTeams) {
          const validTeams = d.teams.filter(t => t && toFiniteNonNeg(t.num) > 0).map(t => ({ num: String(t.num).trim(), name: String(t.name || ('Team ' + t.num)) }));
          if (validTeams.length) {
            teams.length = 0;
            teams.push(...validTeams);
            if (ev) lsSetJson('frc806_cache_teams_' + ev, teams);
            renderTeams();
          }
        } else if (ev && ev !== currentEv && eventsSavedOk) {
          if (typeof tbaMatchLookup === 'object') Object.keys(tbaMatchLookup).forEach(k => delete tbaMatchLookup[k]);
          if (typeof resetTbaStatsAttempt === 'function') resetTbaStatsAttempt(ev);
          try {
            const tList = await apiFetch('/api/tba?event=' + encodeURIComponent(ev) + '&endpoint=teams/simple', { silent: true });
            if (Array.isArray(tList)) {
              teams.length = 0;
              tList
                .filter(t => t && toFiniteNonNeg(t.team_number) > 0)
                .sort((a, b) => toFiniteNonNeg(a.team_number) - toFiniteNonNeg(b.team_number))
                .forEach(t => {
                  const num = String(toFiniteNonNeg(t.team_number));
                  teams.push({ num, name: t.nickname || t.name || ('Team ' + num) });
                });
              lsSetJson('frc806_cache_teams_' + ev, teams);
              renderTeams();
            }
          } catch (_) {
            const cachedT = lsGetJson('frc806_cache_teams_' + ev, null);
            teams.length = 0;
            if (Array.isArray(cachedT)) teams.push(...cachedT);
            renderTeams();
          }
        }
        if (Array.isArray(d.scoutingMetrics) && d.scoutingMetrics.length) {
          const allowedMetricTypes = new Set(['slider', 'range', 'multi', 'single', 'field', 'text', 'pos_int', 'pos_dec']);
          const validMetrics = d.scoutingMetrics
            .filter(m => m && typeof m === 'object' && !Array.isArray(m) && typeof m.name === 'string' && m.name.trim() && (m.target === 'match' || m.target === 'pit') && allowedMetricTypes.has(m.type))
            .map(m => {
              const out = {
                target: m.target,
                name: m.name.trim(),
                type: m.type,
                required: m.required !== false
              };
              if (typeof m.subtitle === 'string' && m.subtitle.trim()) out.subtitle = m.subtitle.trim();
              if (typeof m.showIf === 'string' && m.showIf.trim()) out.showIf = m.showIf.trim();
              if (m.type === 'slider') {
                const v = Number(m.val);
                out.val = Number.isFinite(v) ? Math.max(1, Math.min(5, v)) : 3;
              } else if (m.type === 'range') {
                const mn = Number(m.min);
                const mx = Number(m.max);
                out.min = Number.isFinite(mn) ? mn : 1;
                out.max = Number.isFinite(mx) ? mx : 10;
              } else if (m.type === 'multi' || m.type === 'single') {
                out.opts = Array.isArray(m.opts) ? m.opts.map(o => String(o ?? '').trim()).filter(Boolean) : [];
                if (!out.opts.length) out.opts = m.type === 'single' ? ['Yes', 'No'] : ['Option 1', 'Option 2'];
              }
              return out;
            });
          if (validMetrics.length) {
            try {
              const mRes = await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scouting_metrics: validMetrics, scouting_metrics_updated_at: new Date().toISOString() }), silent: true });
              if (Number.isFinite(Number(mRes?.form_version)) && Number(mRes.form_version) >= 1) {
                currentFormVersion = Math.floor(Number(mRes.form_version));
              }
              scoutingMetrics.length = 0;
              scoutingMetrics.push(...validMetrics);
              formUndoStack.length = 0;
              formDirty = false;
              renderScoutingMetrics();
            } catch (err) {
              sectionErrors.push('Forms: ' + (err?.message || 'Error'));
            }
          }
        }
        if (hasSeasonConfig || hasGlobalConfig) {
          const prevSeasonConfigs = deepClone(seasonConfigs);
          const prevActiveSeasonKey = activeSeasonKey;
          const prevGlobalTuning = deepClone(globalTuning);
          try {
            const settingsPayload = {};
            const scObj = (d.seasonConfig && typeof d.seasonConfig === 'object' && !Array.isArray(d.seasonConfig)) ? d.seasonConfig : null;
            if (hasSeasonConfig && scObj) {
              if (scObj.seasonConfigs && typeof scObj.seasonConfigs === 'object' && !Array.isArray(scObj.seasonConfigs) && Object.keys(scObj.seasonConfigs).length) {
                const nextCfgs = {};
                Object.entries(scObj.seasonConfigs).forEach(([k, v]) => {
                  if (typeof k === 'string' && k.trim() && !['__proto__', 'constructor', 'prototype'].includes(k.trim())) {
                    nextCfgs[k.trim()] = mergeSeasonConfig(v);
                  }
                });
                if (Object.keys(nextCfgs).length) seasonConfigs = nextCfgs;
              }
              if (typeof scObj.activeSeason === 'string' && Object.hasOwn(seasonConfigs, scObj.activeSeason.trim())) {
                activeSeasonKey = scObj.activeSeason.trim();
              } else if (!Object.hasOwn(seasonConfigs, activeSeasonKey)) {
                activeSeasonKey = Object.keys(seasonConfigs)[0] || '2026';
              }
              settingsPayload.active_season = activeSeasonKey;
              settingsPayload.season_configs = seasonConfigs;
            }
            const gtSource = (d.globalTuning && typeof d.globalTuning === 'object' && !Array.isArray(d.globalTuning))
              ? d.globalTuning
              : (scObj && scObj.globalTuning && typeof scObj.globalTuning === 'object' && !Array.isArray(scObj.globalTuning) ? scObj.globalTuning : null);
            if (hasGlobalConfig && gtSource) {
              globalTuning = mergeGlobalTuning(gtSource);
              settingsPayload.global_tuning = globalTuning;
            }
            await apiFetch('/api/settings', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(settingsPayload),
              silent: true
            });
            persistSeasonCache();
            if (hasSeasonConfig && typeof markSeasonConfigDirty === 'function') markSeasonConfigDirty(false);
            if (hasGlobalConfig && typeof markGlobalConfigDirty === 'function') markGlobalConfigDirty(false);
            if (hasGlobalConfig && typeof applyDefaultPicklistSliders === 'function') applyDefaultPicklistSliders();
            if (hasSeasonConfig && typeof renderAdminMetricsLists === 'function') renderAdminMetricsLists();
            if (hasSeasonConfig && typeof renderSeasonConfig === 'function' && isViewActive('admin-season')) renderSeasonConfig();
            if (hasGlobalConfig && typeof renderGlobalConfig === 'function' && isViewActive('admin-global')) renderGlobalConfig();
            if (hasSeasonConfig) notesParts.push('Season Config restored');
            if (hasGlobalConfig) notesParts.push('Global Config restored');
          } catch (err) {
            seasonConfigs = prevSeasonConfigs;
            activeSeasonKey = prevActiveSeasonKey;
            globalTuning = prevGlobalTuning;
            sectionErrors.push((hasSeasonConfig && hasGlobalConfig ? 'Season/Global Config: ' : (hasGlobalConfig ? 'Global Config: ' : 'Season Config: ')) + (err?.message || 'Error'));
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
          let locksRestored = false;
          if (hasLocks) {
            const cleanLocks = [...new Set(d.lockedEvents.filter(k => typeof k === 'string' && k.trim()).map(k => k.trim().toLowerCase()))];
            try {
              await apiFetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ locked_events: cleanLocks }), silent: true });
              lockedEventsSet.clear();
              cleanLocks.forEach(k => lockedEventsSet.add(k));
              if (typeof updateLockEventBtn === 'function') updateLockEventBtn(ev);
              locksRestored = true;
            } catch (err) {
              sectionErrors.push('Locks: ' + (err?.message || 'Error'));
            }
          }
          if (!locksRestored && tempUnlocked && wasEventLocked) {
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
        if (typeof logAudit === 'function') logAudit(`Restored JSON backup (${mOk} match, ${pOk} pit)`);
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
    else if (kind === 'r2') url = '/api/r2-status';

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
        const d1Ok = Boolean(res.ok && data && data.counts);
        if (statusEl) {
          statusEl.textContent = `D1 — HTTP ${res.status}`;
          statusEl.style.color = d1Ok ? 'var(--green)' : 'var(--red)';
        }
        if (outEl) {
          if (d1Ok) {
            const lines = Object.entries(data.counts).map(([tbl, cnt]) =>`${tbl.padEnd(20)} ${cnt} row(s)`);
            outEl.textContent = [
              `Endpoint:          /api/d1-stats`,
              `HTTP Code:         ${res.status}`,
              `API Key / Binding: ✓ DB Binding Connected`,
              '',
              ...lines
            ].join('\n');
          } else {
            const detail = (data && (data.error || data.Error)) || (res.ok ? 'Unexpected non-JSON or missing counts response' : 'Failed to load table counts');
            outEl.textContent = `Endpoint:          /api/d1-stats\nHTTP Code:         ${res.status}\nAPI Key / Binding: ${res.status === 503 ? '✗ DB Binding Not Configured' : '✗ Error'}\nQuery Status:      ${detail}`;
          }
        }
        return;
      }

      if (kind === 'r2') {
        const r2Valid = Boolean(res.ok && data && typeof data.bound === 'boolean');
        if (statusEl) {
          statusEl.textContent = `R2 — HTTP ${res.status}`;
          statusEl.style.color = (r2Valid && data.bound) ? 'var(--green)' : (r2Valid ? 'var(--yellow)' : 'var(--red)');
        }
        if (outEl) {
          if (r2Valid) {
            const bindLine = data.bound
              ? `✓ ${data.bindingName || 'ASSET_BUCKET'} Binding Connected`
              : `○ ${data.bindingName || 'ASSET_BUCKET'} Not Configured (falling back to Pages assets)`;
            let cacheLine = '○ Edge Cache Not Available in This Runtime';
            if (data.edgeCacheAvailable) {
              if (data.edgeCached) {
                cacheLine = `✓ Cached at edge (source: ${data.edgeSource || 'unknown'}${data.etag ? `, ETag: ${data.etag}` : ''})`;
              } else {
                cacheLine = '○ Not cached at this edge PoP yet (skipped live R2 read to use 0 Class B ops)';
              }
            }
            const lines = [
              `Endpoint:          /api/r2-status`,
              `HTTP Code:         ${res.status}`,
              `R2 Binding:        ${bindLine}`,
              `Target Object Key: ${data.targetKey || 'field.png'}`,
              `Edge Cache Status: ${cacheLine}`,
              `Miss Backoff:      ${data.backoffActive ? 'Active (recently missed/errored; serving Pages assets)' : 'Inactive'}`,
              `R2 Usage Cost:     0 Class A / 0 Class B ops`
            ];
            if (data.edgeCached && data.cacheControl) lines.push(`Cache-Control:     ${data.cacheControl}`);
            if (data.edgeCached && data.contentType) lines.push(`Content-Type:      ${data.contentType}`);
            outEl.textContent = lines.join('\n');
          } else {
            const detail = (data && (data.error || data.Error)) || (res.ok ? 'Unexpected non-JSON or malformed R2 status response' : 'Failed to check R2 status');
            outEl.textContent = `Endpoint:          /api/r2-status\nHTTP Code:         ${res.status}\nQuery Status:      ${detail}`;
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
        if (!res.ok && !jv) {
          keyStatus = `✗ Server Error (HTTP ${res.status})`;
          queryStatus = '✗ ' + (errMsg || `HTTP ${res.status}`);
        } else if (res.ok && data === null) {
          keyStatus = '✗ Unexpected Non-JSON Response';
          queryStatus = `✗ HTTP ${res.status} did not return valid JSON`;
        } else {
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
            : ('✗ ' + (errMsg || 'Not authenticated'));
        }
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
  async function loadD1ScoutingData(eventKey, opts) {
    if (simMode) return;
    const seq = ++loadD1Seq;
    const cachedOnly = Boolean(opts?.cachedOnly)
      || (typeof isCachedOfflineSession !== 'undefined' && isCachedOfflineSession && typeof authSessionExpired !== 'undefined' && authSessionExpired);
    const ev = (eventKey !== undefined ? eventKey : (document.getElementById('eventChooser')?.value || '')).trim();
    if (!ev) {
      matchEntries.length = 0;
      pitEntries.length = 0;
      Object.keys(teamAutoHistory).forEach(k => delete teamAutoHistory[k]);
      refreshDependentViews();
      return;
    }
    if (cachedOnly) {
      matchEntries.length = 0;
      const cachedM = lsGetJson('frc806_cache_scout_' + ev, []);
      if (Array.isArray(cachedM)) matchEntries.push(...cachedM);
      pitEntries.length = 0;
      const cachedP = lsGetJson('frc806_cache_pit_' + ev, []);
      if (Array.isArray(cachedP)) pitEntries.push(...cachedP);
      hydrateOfflineQueueIntoEntries(ev);
      rebuildTeamAutoHistory();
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
      const isAuthExp = Boolean(err?.isAuthExpired || err?.status === 401);
      if (isAuthExp) {
        authSessionExpired = true;
        if (typeof updateNetworkStatus === 'function') updateNetworkStatus(isOffline);
      }
      if (!err?.isNetworkError && !(typeof isCachedOfflineSession !== 'undefined' && isCachedOfflineSession && isAuthExp)) {
        hasNonNetworkErr = true;
      }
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
      const isAuthExp = Boolean(err?.isAuthExpired || err?.status === 401);
      if (isAuthExp) {
        authSessionExpired = true;
        if (typeof updateNetworkStatus === 'function') updateNetworkStatus(isOffline);
      }
      if (!err?.isNetworkError && !(typeof isCachedOfflineSession !== 'undefined' && isCachedOfflineSession && isAuthExp)) {
        hasNonNetworkErr = true;
      }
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

  async function restoreActiveEvent(opts) {
    const sel = document.getElementById('eventChooser');
    if (!sel) return;
    const cachedOnly = Boolean(opts?.cachedOnly)
      || (typeof isCachedOfflineSession !== 'undefined' && isCachedOfflineSession && typeof authSessionExpired !== 'undefined' && authSessionExpired);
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
          const prevJson = JSON.stringify(scoutingMetrics);
          const nextJson = JSON.stringify(settings.scouting_metrics);
          if (prevJson !== nextJson) {
            scoutingMetrics.length = 0;
            scoutingMetrics.push(...settings.scouting_metrics);
            formUndoStack.length = 0;
            formDirty = false;
            if (typeof renderScoutingMetrics === 'function') renderScoutingMetrics();
          }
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
          if (typeof k === 'string' && k.trim() && !['__proto__', 'constructor', 'prototype'].includes(k.trim())) {
            nextCfgs[k.trim()] = mergeSeasonConfig(v);
          }
        });
        if (Object.keys(nextCfgs).length) {
          seasonConfigs = nextCfgs;
          seasonChanged = true;
        }
      }
      if (typeof settings.active_season === 'string' && settings.active_season.trim() && Object.hasOwn(seasonConfigs, settings.active_season.trim())) {
        activeSeasonKey = settings.active_season.trim();
        seasonChanged = true;
      } else if (!Object.hasOwn(seasonConfigs, activeSeasonKey)) {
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
        if (typeof renderAdminMetricsLists === 'function') renderAdminMetricsLists();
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
    if (cachedOnly) {
      const cached = lsGetJson('frc806_cache_settings', null);
      if (cached) applySettingsObj(cached);
    } else {
      try {
        const settings = await apiFetch('/api/settings', { silent: true });
        settingsOk = true;
        lsSetJson('frc806_cache_settings', settings);
        applySettingsObj(settings);
        if (settings && settings.active_event) activeEv = String(settings.active_event).trim();
      } catch (err) {
        if (err?.isAuthExpired || err?.status === 401) {
          authSessionExpired = true;
          if (typeof updateNetworkStatus === 'function') updateNetworkStatus(isOffline);
        }
        const cached = lsGetJson('frc806_cache_settings', null);
        if (cached) applySettingsObj(cached);
      }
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
    await onEventChange(true, undefined, cachedOnly ? { cachedOnly: true } : undefined);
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
      if (typeof logAudit === 'function') logAudit(`Saved user ${email} (${role})`);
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
      if (typeof logAudit === 'function') logAudit(`Imported ${totalImported} user(s) from CSV`);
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
      if (typeof logAudit === 'function') logAudit(`Removed user ${email}`);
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

  async function loadPublishedSchedule(opts) {
    const container = document.getElementById('published-schedule-container');
    if (!container) return;
    const cachedOnly = Boolean(opts?.cachedOnly)
      || (typeof isCachedOfflineSession !== 'undefined' && isCachedOfflineSession && typeof authSessionExpired !== 'undefined' && authSessionExpired);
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
    if (cachedOnly) {
      const cached = lsGetJson('frc806_cache_schedule', null);
      renderRows(Array.isArray(cached) ? cached : []);
      return;
    }
    try {
      const data = await apiFetch('/api/schedule', { silent: true });
      const rows = Array.isArray(data?.results) ? data.results : [];
      if (rows.length) lsSetJson('frc806_cache_schedule', rows);
      else lsRemove('frc806_cache_schedule');
      renderRows(rows);
    } catch (err) {
      const isAuthExp = Boolean(err?.isAuthExpired || err?.status === 401);
      if (isAuthExp) {
        authSessionExpired = true;
        if (typeof updateNetworkStatus === 'function') updateNetworkStatus(isOffline);
      }
      const silentFallback = Boolean(err?.isNetworkError || (typeof isCachedOfflineSession !== 'undefined' && isCachedOfflineSession && isAuthExp));
      const cached = silentFallback ? lsGetJson('frc806_cache_schedule', null) : null;
      if (Array.isArray(cached) && cached.length) {
        renderRows(cached);
      } else if (!silentFallback) {
        const msg = `Failed to load scouting schedule: ${err?.message || 'Error'}`;
        container.innerHTML = `<p style="color:var(--red);">${escHtml(msg)}</p>`;
        if (typeof showGlobalError === 'function') showGlobalError(msg);
      }
    }
  }

// --- Simulation Mode (Local-only synthetic scouting data) ---
  async function enterSimMode() {
    const msgEl = document.getElementById('addEventMsg');
    if (simMode) return;
    if (!teams.length) {
      if (msgEl) { msgEl.style.color = 'var(--red)'; msgEl.textContent = 'Select or add an event with teams first.'; }
      return;
    }
    const ev = (document.getElementById('eventChooser')?.value || '').trim();
    if (ev && !tbaStatsCache[ev] && typeof loadTBAInsightsForTeam === 'function') {
      if (msgEl) { msgEl.style.color = 'var(--muted)'; msgEl.textContent = 'Loading TBA stats for simulation...'; }
      await loadTBAInsightsForTeam(false);
    }
    if ((document.getElementById('eventChooser')?.value || '').trim() !== ev || simMode || !teams.length) return;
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

