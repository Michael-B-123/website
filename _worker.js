function decodeJwtEmail(jwt) {
  if (!jwt || typeof jwt !== 'string') return '';
  const parts = jwt.split('.');
  if (parts.length < 2) return '';
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return (payload && payload.email ? String(payload.email) : '').toLowerCase().trim();
  } catch (_) {
    return '';
  }
}

function getCookie(cookieHeader, name) {
  if (!cookieHeader) return '';
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return rest.join('=').trim();
  }
  return '';
}

function extractAccessEmail(request) {
  const headerEmail = (request.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase().trim();
  if (headerEmail) return headerEmail;
  const jwtEmail = decodeJwtEmail(request.headers.get('Cf-Access-Jwt-Assertion') || '');
  if (jwtEmail) return jwtEmail;
  const cookieEmail = decodeJwtEmail(getCookie(request.headers.get('Cookie') || '', 'CF_Authorization'));
  if (cookieEmail) return cookieEmail;
  return '';
}

function jsonErr(message, status = 500) {
  return Response.json({ ok: false, error: message, Error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

let schemaInitialized = false;
async function ensureSchema(db) {
  if (!db || schemaInitialized) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS team_users (email TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('scout','scouting_lead','admin')))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS scouting_matches (id INTEGER PRIMARY KEY AUTOINCREMENT, event_key TEXT DEFAULT '', match_num TEXT, team_num TEXT, position TEXT, scout_email TEXT, data_json TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS pit_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, event_key TEXT DEFAULT '', team_num TEXT, scout_email TEXT, data_json TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS scout_schedule (id INTEGER PRIMARY KEY AUTOINCREMENT, time_slot TEXT, red1 TEXT, red2 TEXT, red3 TEXT, blue1 TEXT, blue2 TEXT, blue3 TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, action TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_scouting_matches_event ON scouting_matches(event_key)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_pit_reports_event ON pit_reports(event_key)`)
  ]);
  try { await db.prepare(`ALTER TABLE scouting_matches ADD COLUMN event_key TEXT DEFAULT ''`).run(); } catch (_) {}
  try { await db.prepare(`ALTER TABLE pit_reports ADD COLUMN event_key TEXT DEFAULT ''`).run(); } catch (_) {}
  schemaInitialized = true;
}

function parseEmailList(raw) {
  return (raw || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
}

async function parseJsonBody(request) {
  try { return { body: await request.json(), error: null }; }
  catch (_) { return { body: null, error: jsonErr('Invalid JSON request body.', 400) }; }
}

async function deleteOwnedRow(table, url, email, env, label) {
  const id = url.searchParams.get('id');
  if (!id || !/^\d+$/.test(id)) return jsonErr('Valid numeric ?id= parameter is required.', 400);
  const existing = await env.DB.prepare(`SELECT event_key FROM ${table} WHERE id = ?`).bind(Number(id)).first();
  if (!existing) return jsonErr('Entry not found.', 404);
  if (await isEventLocked(env.DB, existing.event_key)) return jsonErr(`Event "${existing.event_key}" is archived/locked (read-only).`, 423);
  if (await isLeadOrAdminEmail(email, env)) {
    await env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(Number(id)).run();
  } else {
    const info = await env.DB.prepare(`DELETE FROM ${table} WHERE id = ? AND LOWER(scout_email) = ?`).bind(Number(id), email).run();
    if (!info.meta?.changes) return jsonErr(`You can only delete your own ${label} submissions.`, 403);
  }
  return Response.json({ ok: true });
}

async function updateEntryData(table, request, email, env) {
  if (!(await isLeadOrAdminEmail(email, env))) return jsonErr('Scouting Lead or Admin access required to edit entries.', 403);
  const { body, error } = await parseJsonBody(request);
  if (error) return error;
  const id = body.id;
  if (!id || !/^\d+$/.test(String(id))) return jsonErr('Valid numeric id is required.', 400);
  const existing = await env.DB.prepare(`SELECT event_key FROM ${table} WHERE id = ?`).bind(Number(id)).first();
  if (!existing) return jsonErr('Entry not found.', 404);
  if (await isEventLocked(env.DB, existing.event_key)) return jsonErr(`Event "${existing.event_key}" is archived/locked (read-only).`, 423);
  const dataJson = typeof body.data_json === 'string' ? body.data_json : JSON.stringify(body.data || {});
  const info = await env.DB.prepare(`UPDATE ${table} SET data_json = ? WHERE id = ?`).bind(dataJson, Number(id)).run();
  if (!info.meta?.changes) return jsonErr('Entry not found.', 404);
  return Response.json({ ok: true });
}

async function insertAuditRow(db, actor, action) {
  await db.batch([
    db.prepare("DELETE FROM audit_log WHERE created_at < datetime('now', '-1 hour')"),
    db.prepare('DELETE FROM audit_log WHERE id = (SELECT id FROM audit_log ORDER BY id DESC LIMIT 1) AND actor = ? AND action = ?').bind(actor, action),
    db.prepare('INSERT INTO audit_log (actor, action) VALUES (?, ?)').bind(actor, action),
    db.prepare('DELETE FROM audit_log WHERE id NOT IN (SELECT id FROM audit_log ORDER BY id DESC LIMIT 50)')
  ]);
}

async function getUserRole(email, env) {
  if (!email) return 'guest';
  if (parseEmailList(env.ADMIN_EMAILS).includes(email)) return 'admin';
  const isLeadEnv = parseEmailList(env.LEAD_EMAILS).includes(email);
  if (env.DB) {
    try {
      const row = await env.DB.prepare('SELECT role FROM team_users WHERE LOWER(email) = ?').bind(email).first();
      if (row && row.role === 'admin') return 'admin';
      if (isLeadEnv || (row && row.role === 'scouting_lead')) return 'scouting_lead';
    } catch (_) {
      if (isLeadEnv) return 'scouting_lead';
    }
  } else if (isLeadEnv) {
    return 'scouting_lead';
  }
  return 'scout';
}

async function isAdminEmail(email, env) {
  return (await getUserRole(email, env)) === 'admin';
}

async function isLeadOrAdminEmail(email, env) {
  return ['admin', 'scouting_lead'].includes(await getUserRole(email, env));
}

async function handleAuth(request, env) {
  const email = extractAccessEmail(request);
  if (!email) {
    return Response.json({ ok: true, authenticated: false, email: null, name: null, role: 'guest' }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const admins = parseEmailList(env.ADMIN_EMAILS);
  const leads = parseEmailList(env.LEAD_EMAILS);
  let role = 'scout';
  let name = email.split('@')[0];

  if (env.DB) {
    try {
      await ensureSchema(env.DB);
      const row = await env.DB.prepare('SELECT name, role FROM team_users WHERE LOWER(email) = ?').bind(email).first();
      if (row) {
        if (row.name) name = row.name;
        if (['scout', 'scouting_lead', 'admin'].includes(row.role)) role = row.role;
        if (admins.includes(email) && row.role !== 'admin') {
          await env.DB.prepare('UPDATE team_users SET role = ? WHERE LOWER(email) = ?').bind('admin', email).run();
        } else if (leads.includes(email) && row.role === 'scout') {
          await env.DB.prepare('UPDATE team_users SET role = ? WHERE LOWER(email) = ?').bind('scouting_lead', email).run();
        }
      } else {
        const initRole = admins.includes(email) ? 'admin' : (leads.includes(email) ? 'scouting_lead' : 'scout');
        await env.DB.prepare('INSERT OR IGNORE INTO team_users (email, name, role) VALUES (?, ?, ?)').bind(email, name, initRole).run();
      }
    } catch (_) {}
  }
  if (admins.includes(email)) {
    role = 'admin';
  } else if (leads.includes(email) && role !== 'admin') {
    role = 'scouting_lead';
  }

  return Response.json({ ok: true, authenticated: true, email, name, role }, { headers: { 'Cache-Control': 'no-store' } });
}

async function proxyJsonApi({ apiKey, requireKey = true, missingMsg, url, headers = {}, label, cacheControl }) {
  if (requireKey && !apiKey) return jsonErr(missingMsg, 500);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  let res;
  try {
    res = await fetch(url, { headers: { ...headers, Accept: 'application/json', 'User-Agent': 'FRC806-Scouting-Platform/1.0' }, signal: ctrl.signal });
  } catch (err) {
    clearTimeout(timer);
    const reason = err && err.name === 'AbortError' ? 'timed out after 10s' : (err?.message || 'network error');
    return jsonErr(`${label} upstream request failed (${reason}).`, 502);
  }
  clearTimeout(timer);
  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch (_) {
    return jsonErr(`${label} returned a non-JSON response (HTTP ${res.status}).`, res.ok ? 502 : res.status);
  }
  if (!res.ok) {
    return jsonErr((parsed && (parsed.Error || parsed.error || parsed.detail || parsed.message)) || `${label} API error (HTTP ${res.status})`, res.status);
  }
  return Response.json(parsed, { status: 200, headers: { 'Cache-Control': cacheControl } });
}

async function handleTba(url, env) {
  const event = (url.searchParams.get('event') || '').trim();
  const endpoint = (url.searchParams.get('endpoint') || '').trim().replace(/^\/+/, '');
  if (!event) return jsonErr('Missing ?event= parameter.', 400);
  if (!/^[a-zA-Z0-9_-]{4,24}$/.test(event)) return jsonErr('Invalid TBA event key format.', 400);
  if (endpoint && (!/^[a-zA-Z0-9_/-]+$/.test(endpoint) || endpoint.includes('//'))) return jsonErr('Invalid TBA endpoint parameter.', 400);
  const path = endpoint ? `/event/${encodeURIComponent(event)}/${endpoint}` : `/event/${encodeURIComponent(event)}`;
  const fresh = url.searchParams.has('test') || url.searchParams.has('fresh');
  return proxyJsonApi({
    apiKey: env.TBA_API_KEY,
    missingMsg: 'TBA_API_KEY environment variable is not configured in Cloudflare Pages.',
    url: `https://www.thebluealliance.com/api/v3${path}`,
    headers: { 'X-TBA-Auth-Key': env.TBA_API_KEY },
    label: 'TBA',
    cacheControl: fresh ? 'no-store' : 'private, max-age=30'
  });
}

async function handleNexus(url, env) {
  const event = (url.searchParams.get('event') || '').trim();
  if (!event) return jsonErr('Missing ?event= parameter.', 400);
  if (!/^[a-zA-Z0-9_-]{4,24}$/.test(event)) return jsonErr('Invalid Nexus event key format.', 400);
  return proxyJsonApi({
    apiKey: env.NEXUS_API_KEY,
    missingMsg: 'NEXUS_API_KEY environment variable is not configured in Cloudflare Pages.',
    url: `https://frc.nexus/api/v1/event/${encodeURIComponent(event)}`,
    headers: { 'Nexus-Api-Key': env.NEXUS_API_KEY },
    label: 'FRC Nexus',
    cacheControl: 'no-store'
  });
}

async function handleStatbotics(url) {
  const event = (url.searchParams.get('event') || '').trim();
  const endpoint = (url.searchParams.get('endpoint') || 'team_events').trim();
  if (!event) return jsonErr('Missing ?event= parameter.', 400);
  if (!/^[a-zA-Z0-9_-]{4,24}$/.test(event)) return jsonErr('Invalid Statbotics event key format.', 400);
  if (!['team_events', 'matches'].includes(endpoint)) return jsonErr('Invalid Statbotics endpoint.', 400);
  const sbUrl = endpoint === 'matches'
    ? `https://api.statbotics.io/v3/matches?event=${encodeURIComponent(event)}&limit=200`
    : `https://api.statbotics.io/v3/team_events?event=${encodeURIComponent(event)}&limit=100`;
  const fresh = url.searchParams.has('test') || url.searchParams.has('fresh');
  return proxyJsonApi({
    requireKey: false,
    url: sbUrl,
    label: 'Statbotics',
    cacheControl: fresh ? 'no-store' : 'private, max-age=60'
  });
}

async function isEventLocked(db, eventKey) {
  if (!db || !eventKey) return false;
  try {
    const row = await db.prepare("SELECT value FROM app_settings WHERE key = 'locked_events'").first();
    const list = row && row.value ? JSON.parse(row.value) : [];
    return Array.isArray(list) && list.includes(eventKey);
  } catch (_) {
    return false;
  }
}

async function handleScout(request, url, env) {
  if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
  const email = extractAccessEmail(request);
  if (!email) return jsonErr('Authentication required via Cloudflare Access.', 401);
  if (request.method === 'GET') {
    const ev = (url.searchParams.get('event') || '').trim();
    const baseSql = 'SELECT s.id, s.event_key, s.match_num, s.team_num, s.position, s.scout_email, COALESCE(NULLIF(u.name, \'\'), s.scout_email) AS scout_name, s.data_json, s.created_at FROM scouting_matches s LEFT JOIN team_users u ON LOWER(s.scout_email) = LOWER(u.email)';
    const stmt = ev
      ? env.DB.prepare(baseSql + ' WHERE s.event_key = ? ORDER BY s.id DESC').bind(ev)
      : env.DB.prepare(baseSql + ' ORDER BY s.id DESC');
    const { results } = await stmt.all();
    return Response.json({ ok: true, results: results || [] }, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (request.method === 'POST') {
    const { body, error } = await parseJsonBody(request);
    if (error) return error;
    const eventKey = String(body.event_key || body.event || '').trim();
    const matchNum = String(body.match_num || body.match || '').trim();
    const teamNum = String(body.team_num || body.team || '').trim();
    const position = String(body.position || '').trim();
    if (!eventKey) return jsonErr('event_key is required.', 400);
    if (await isEventLocked(env.DB, eventKey)) return jsonErr(`Event "${eventKey}" is archived/locked (read-only).`, 423);
    if (!matchNum || !teamNum) return jsonErr('match_num and team_num are required.', 400);
    if (position) {
      const dup = await env.DB.prepare('SELECT id FROM scouting_matches WHERE event_key = ? AND UPPER(match_num) = UPPER(?) AND position = ?').bind(eventKey, matchNum, position).first();
      if (dup) return jsonErr(`Duplicate blocked: ${matchNum} (${position}) has already been scouted for ${eventKey}.`, 409);
    }
    const dataJson = typeof body.data_json === 'string' ? body.data_json : JSON.stringify(body.data || body);
    const info = await env.DB.prepare('INSERT INTO scouting_matches (event_key, match_num, team_num, position, scout_email, data_json) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(eventKey, matchNum, teamNum, position, email, dataJson).run();
    return Response.json({ ok: true, id: info.meta?.last_row_id || null }, { status: 201 });
  }
  if (request.method === 'PUT') return updateEntryData('scouting_matches', request, email, env);
  if (request.method === 'DELETE') return deleteOwnedRow('scouting_matches', url, email, env, 'scouting');
  return jsonErr('Method not allowed.', 405);
}

async function handlePit(request, url, env) {
  if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
  const email = extractAccessEmail(request);
  if (!email) return jsonErr('Authentication required via Cloudflare Access.', 401);
  if (request.method === 'GET') {
    const ev = (url.searchParams.get('event') || '').trim();
    const baseSql = 'SELECT p.id, p.event_key, p.team_num, p.scout_email, COALESCE(NULLIF(u.name, \'\'), p.scout_email) AS scout_name, p.data_json, p.created_at FROM pit_reports p LEFT JOIN team_users u ON LOWER(p.scout_email) = LOWER(u.email)';
    const stmt = ev
      ? env.DB.prepare(baseSql + ' WHERE p.event_key = ? ORDER BY p.id DESC').bind(ev)
      : env.DB.prepare(baseSql + ' ORDER BY p.id DESC');
    const { results } = await stmt.all();
    return Response.json({ ok: true, results: results || [] }, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (request.method === 'POST') {
    const { body, error } = await parseJsonBody(request);
    if (error) return error;
    const eventKey = String(body.event_key || body.event || '').trim();
    const teamNum = String(body.team_num || body.team || '').trim();
    if (!eventKey) return jsonErr('event_key is required.', 400);
    if (await isEventLocked(env.DB, eventKey)) return jsonErr(`Event "${eventKey}" is archived/locked (read-only).`, 423);
    if (!teamNum) return jsonErr('team_num is required.', 400);
    const dup = await env.DB.prepare('SELECT id FROM pit_reports WHERE event_key = ? AND team_num = ?').bind(eventKey, teamNum).first();
    if (dup) return jsonErr(`Duplicate blocked: Team ${teamNum} already has a pit report for ${eventKey}.`, 409);
    const dataJson = typeof body.data_json === 'string' ? body.data_json : JSON.stringify(body.data || body);
    const info = await env.DB.prepare('INSERT INTO pit_reports (event_key, team_num, scout_email, data_json) VALUES (?, ?, ?, ?)')
      .bind(eventKey, teamNum, email, dataJson).run();
    return Response.json({ ok: true, id: info.meta?.last_row_id || null }, { status: 201 });
  }
  if (request.method === 'PUT') return updateEntryData('pit_reports', request, email, env);
  if (request.method === 'DELETE') return deleteOwnedRow('pit_reports', url, email, env, 'pit');
  return jsonErr('Method not allowed.', 405);
}

async function handleSchedule(request, env) {
  if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
  const email = extractAccessEmail(request);
  if (!email) return jsonErr('Authentication required via Cloudflare Access.', 401);
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, time_slot, red1, red2, red3, blue1, blue2, blue3 FROM scout_schedule ORDER BY id ASC').all();
    return Response.json({ ok: true, results: results || [] }, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (request.method === 'POST') {
    if (!(await isLeadOrAdminEmail(email, env))) return jsonErr('Scouting Lead or Admin access required to publish schedules.', 403);
    const { body, error } = await parseJsonBody(request);
    if (error) return error;
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const stmts = [env.DB.prepare('DELETE FROM scout_schedule')];
    for (const r of rows) {
      stmts.push(env.DB.prepare('INSERT INTO scout_schedule (time_slot, red1, red2, red3, blue1, blue2, blue3) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(String(r.time_slot || ''), String(r.red1 || ''), String(r.red2 || ''), String(r.red3 || ''), String(r.blue1 || ''), String(r.blue2 || ''), String(r.blue3 || '')));
    }
    await env.DB.batch(stmts);
    return Response.json({ ok: true, count: rows.length });
  }
  return jsonErr('Method not allowed.', 405);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const isDisabled = String(env.SITE_ENABLED || '').trim().toLowerCase() === 'false';

    if (isDisabled) {
      if (url.pathname.startsWith('/api/')) return jsonErr('Site is currently unavailable.', 503);
      return new Response(
        `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /><title>Site Unavailable</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#94a3b8;font-family:system-ui,sans-serif}.box{text-align:center;padding:2rem}h1{color:#e2e8f0;font-size:1.25rem;margin:0 0 .5rem}</style></head><body><div class="box"><h1>Site Unavailable</h1><p>This service is currently offline.</p></div></body></html>`,
        { status: 503, headers: { 'Content-Type': 'text/html; charset=UTF-8', 'Cache-Control': 'no-store' } }
      );
    }

    try {
      if (url.pathname === '/api/auth') return await handleAuth(request, env);
      if (url.pathname === '/api/users') {
        if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
        const caller = extractAccessEmail(request);
        if (!caller) return jsonErr('Authentication required via Cloudflare Access.', 401);
        await ensureSchema(env.DB);

        if (request.method === 'GET') {
          if (!(await isLeadOrAdminEmail(caller, env))) return jsonErr('Scouting Lead or Admin access required.', 403);
          const { results } = await env.DB.prepare('SELECT email, name, role FROM team_users ORDER BY email ASC').all();
          return Response.json({ ok: true, users: results || [] }, { headers: { 'Cache-Control': 'no-store' } });
        }
        if (!(await isAdminEmail(caller, env))) return jsonErr('Admin access required.', 403);
        if (request.method === 'POST') {
          const { body, error } = await parseJsonBody(request);
          if (error) return error;
          if (Array.isArray(body.users)) {
            const stmts = [];
            for (const u of body.users) {
              const email = String(u?.email || '').toLowerCase().trim();
              if (!email || !email.includes('@')) continue;
              const name = String(u?.name || '').trim() || email.split('@')[0];
              const role = ['scout', 'scouting_lead', 'admin'].includes(u?.role) ? u.role : 'scout';
              if (email === caller && role !== 'admin') {
                return jsonErr('You cannot demote yourself from Admin.', 400);
              }
              stmts.push(env.DB.prepare('INSERT OR REPLACE INTO team_users (email, name, role) VALUES (?, ?, ?)').bind(email, name, role));
            }
            if (stmts.length) await env.DB.batch(stmts);
            return Response.json({ ok: true, count: stmts.length });
          }
          const email = String(body.email || '').toLowerCase().trim();
          const name = String(body.name || '').trim() || (email ? email.split('@')[0] : '');
          const role = ['scout', 'scouting_lead', 'admin'].includes(body.role) ? body.role : 'scout';
          if (!email || !email.includes('@')) return jsonErr('Valid email is required.', 400);
          if (email === caller && role !== 'admin') {
            return jsonErr('You cannot demote yourself from Admin.', 400);
          }
          await env.DB.prepare('INSERT OR REPLACE INTO team_users (email, name, role) VALUES (?, ?, ?)')
            .bind(email, name, role).run();
          return Response.json({ ok: true, user: { email, name, role } });
        }
        if (request.method === 'DELETE') {
          const target = (url.searchParams.get('email') || '').toLowerCase().trim();
          if (!target) return jsonErr('Missing ?email= parameter.', 400);
          if (target === caller) return jsonErr('You cannot delete your own Admin account.', 400);
          await env.DB.prepare('DELETE FROM team_users WHERE LOWER(email) = ?').bind(target).run();
          return Response.json({ ok: true });
        }
        return jsonErr('Method not allowed.', 405);
      }
      if (url.pathname === '/api/audit') {
        if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
        const caller = extractAccessEmail(request);
        if (!caller) return jsonErr('Authentication required via Cloudflare Access.', 401);
        await ensureSchema(env.DB);
        if (request.method === 'GET') {
          if (!(await isAdminEmail(caller, env))) return jsonErr('Admin access required.', 403);
          await env.DB.prepare("DELETE FROM audit_log WHERE created_at < datetime('now', '-1 hour')").run();
          const { results } = await env.DB.prepare('SELECT id, actor, action, created_at FROM audit_log ORDER BY id DESC LIMIT 50').all();
          return Response.json({ ok: true, results: results || [] }, { headers: { 'Cache-Control': 'no-store' } });
        }
        if (request.method === 'POST') {
          const { body, error } = await parseJsonBody(request);
          if (error) return error;
          const action = String(body.action || '').trim();
          if (!action) return jsonErr('action is required.', 400);
          await insertAuditRow(env.DB, caller, action);
          return Response.json({ ok: true }, { status: 201 });
        }
        if (request.method === 'DELETE') {
          if (!(await isAdminEmail(caller, env))) return jsonErr('Admin access required.', 403);
          await env.DB.prepare('DELETE FROM audit_log').run();
          return Response.json({ ok: true });
        }
        return jsonErr('Method not allowed.', 405);
      }
      if (url.pathname === '/api/settings') {
        if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
        const email = extractAccessEmail(request);
        if (!email) return jsonErr('Authentication required via Cloudflare Access.', 401);
        await ensureSchema(env.DB);
        if (request.method === 'GET') {
          const { results } = await env.DB.prepare('SELECT key, value FROM app_settings').all();
          const map = {};
          (results || []).forEach(r => { map[r.key] = r.value; });
          let events = [];
          let scoutingMetrics = null;
          let leaderboardCols = null;
          let lockedEvents = [];
          try { events = JSON.parse(map.events || '[]'); } catch (_) {}
          try { if (map.scouting_metrics) scoutingMetrics = JSON.parse(map.scouting_metrics); } catch (_) {}
          try { if (map.leaderboard_cols) leaderboardCols = JSON.parse(map.leaderboard_cols); } catch (_) {}
          try { if (map.locked_events) lockedEvents = JSON.parse(map.locked_events); } catch (_) {}
          return Response.json({
            ok: true,
            active_event: map.active_event || '',
            events,
            theme_color: map.theme_color || '',
            theme_mode: map.theme_mode || '',
            scouting_metrics: scoutingMetrics,
            scouting_metrics_updated_at: map.scouting_metrics_updated_at || '',
            leaderboard_cols: leaderboardCols,
            locked_events: Array.isArray(lockedEvents) ? lockedEvents : []
          }, { headers: { 'Cache-Control': 'no-store' } });
        }
        if (request.method === 'POST') {
          const { body, error } = await parseJsonBody(request);
          if (error) return error;
          const onlyLeadSettings = (Array.isArray(body.leaderboard_cols) || Array.isArray(body.scouting_metrics)) && body.active_event === undefined && !Array.isArray(body.events) && body.theme_color === undefined && body.theme_mode === undefined && !Array.isArray(body.locked_events);
          if (onlyLeadSettings) {
            if (!(await isLeadOrAdminEmail(email, env))) return jsonErr('Scouting Lead or Admin access required to update form or leaderboard settings.', 403);
          } else if (!(await isAdminEmail(email, env))) {
            return jsonErr('Admin access required to update settings.', 403);
          }
          const stmts = [];
          if (body.active_event !== undefined) {
            stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('active_event', String(body.active_event || '').trim()));
          }
          if (Array.isArray(body.events)) {
            stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('events', JSON.stringify(body.events)));
          }
          if (typeof body.theme_color === 'string' && body.theme_color.trim()) {
            stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('theme_color', body.theme_color.trim()));
          }
          if (body.theme_mode === 'dark' || body.theme_mode === 'light') {
            stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('theme_mode', body.theme_mode));
          }
          if (Array.isArray(body.scouting_metrics)) {
            const rawUpdatedAt = String(body.scouting_metrics_updated_at || '').trim();
            const parsedMs = rawUpdatedAt ? Date.parse(rawUpdatedAt) : NaN;
            const safeUpdatedAt = Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : new Date().toISOString();
            stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('scouting_metrics', JSON.stringify(body.scouting_metrics)));
            stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('scouting_metrics_updated_at', safeUpdatedAt));
          }
          if (Array.isArray(body.leaderboard_cols)) {
            stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('leaderboard_cols', JSON.stringify(body.leaderboard_cols.map(String))));
          }
          if (Array.isArray(body.locked_events)) {
            stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('locked_events', JSON.stringify(body.locked_events.map(String))));
          }
          if (stmts.length) await env.DB.batch(stmts);
          return Response.json({ ok: true });
        }
        return jsonErr('Method not allowed.', 405);
      }
      if (url.pathname === '/api/tba') {
        if (!extractAccessEmail(request)) return jsonErr('Authentication required via Cloudflare Access.', 401);
        await ensureSchema(env.DB);
        return await handleTba(url, env);
      }
      if (url.pathname === '/api/nexus') {
        if (!extractAccessEmail(request)) return jsonErr('Authentication required via Cloudflare Access.', 401);
        await ensureSchema(env.DB);
        return await handleNexus(url, env);
      }
      if (url.pathname === '/api/statbotics') {
        if (!extractAccessEmail(request)) return jsonErr('Authentication required via Cloudflare Access.', 401);
        return await handleStatbotics(url);
      }
      if (url.pathname === '/api/scout') { await ensureSchema(env.DB); return await handleScout(request, url, env); }
      if (url.pathname === '/api/pit') { await ensureSchema(env.DB); return await handlePit(request, url, env); }
      if (url.pathname === '/api/schedule') { await ensureSchema(env.DB); return await handleSchedule(request, env); }
      if (url.pathname === '/api/picklist') {
        if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
        const caller = extractAccessEmail(request);
        if (!caller) return jsonErr('Authentication required via Cloudflare Access.', 401);
        await ensureSchema(env.DB);
        const ev = (url.searchParams.get('event') || '').trim();
        const parsePicklistVal = rawVal =>{
          let picked = [], notes = {}, overrides = {};
          try {
            if (rawVal) {
              const parsed = JSON.parse(rawVal);
              if (Array.isArray(parsed)) picked = parsed;
              else if (parsed && typeof parsed === 'object') {
                if (Array.isArray(parsed.picked)) picked = parsed.picked;
                if (parsed.notes && typeof parsed.notes === 'object' && !Array.isArray(parsed.notes)) notes = parsed.notes;
                if (parsed.overrides && typeof parsed.overrides === 'object' && !Array.isArray(parsed.overrides)) overrides = parsed.overrides;
              }
            }
          } catch (_) {}
          return { picked, notes, overrides };
        };
        if (request.method === 'GET') {
          if (!ev) return Response.json({ ok: true, picked: [], notes: {}, overrides: {} }, { headers: { 'Cache-Control': 'no-store' } });
          const row = await env.DB.prepare('SELECT value FROM app_settings WHERE key = ?').bind('picklist_picked_' + ev).first();
          const { picked, notes, overrides } = parsePicklistVal(row?.value);
          return Response.json({ ok: true, picked, notes, overrides }, { headers: { 'Cache-Control': 'no-store' } });
        }
        if (request.method === 'POST') {
          const { body, error } = await parseJsonBody(request);
          if (error) return error;
          const eventKey = String(body.event_key || ev || '').trim();
          if (!eventKey) return jsonErr('event_key is required.', 400);
          if (await isEventLocked(env.DB, eventKey)) return jsonErr(`Event "${eventKey}" is archived/locked (read-only).`, 423);
          const existingRow = await env.DB.prepare('SELECT value FROM app_settings WHERE key = ?').bind('picklist_picked_' + eventKey).first();
          const prev = parsePicklistVal(existingRow?.value);
          const isLead = await isLeadOrAdminEmail(caller, env);
          const picked = Array.isArray(body.picked) ? body.picked.map(String) : [];
          const notes = (isLead && body.notes !== undefined && body.notes && typeof body.notes === 'object' && !Array.isArray(body.notes))
            ? body.notes
            : prev.notes;
          let overrides = prev.overrides;
          if (isLead && body.overrides !== undefined && body.overrides && typeof body.overrides === 'object' && !Array.isArray(body.overrides)) {
            const cleanOverrides = {};
            for (const [k, v] of Object.entries(body.overrides)) {
              if (!v || typeof v !== 'object') continue;
              if (v.mode !== 'un-dnp' && v.mode !== 'force-dnp') continue;
              const reason = String(v.reason || '').trim().slice(0, 200);
              if (!reason) continue;
              cleanOverrides[String(k)] = {
                mode: v.mode,
                reason,
                by: String(v.by || caller).slice(0, 120)
              };
            }
            overrides = cleanOverrides;
          }
          await env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)')
            .bind('picklist_picked_' + eventKey, JSON.stringify({ picked, notes, overrides })).run();
          return Response.json({ ok: true, picked, notes, overrides });
        }
        return jsonErr('Method not allowed.', 405);
      }
      if (url.pathname === '/api/d1-stats' && request.method === 'GET') {
        if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
        const caller = extractAccessEmail(request);
        if (!caller) return jsonErr('Authentication required via Cloudflare Access.', 401);
        await ensureSchema(env.DB);
        if (!(await isAdminEmail(caller, env))) return jsonErr('Admin access required.', 403);
        const tables = ['team_users', 'app_settings', 'scouting_matches', 'pit_reports', 'scout_schedule', 'audit_log'];
        const batchRes = await env.DB.batch(tables.map(t => env.DB.prepare(`SELECT COUNT(*) AS count FROM ${t}`)));
        const counts = {};
        tables.forEach((t, idx) => {
          const row = batchRes[idx]?.results?.[0];
          counts[t] = row ? Number(row.count || 0) : 0;
        });
        return Response.json({ ok: true, counts }, { headers: { 'Cache-Control': 'no-store' } });
      }
      if (url.pathname === '/api/reset' && request.method === 'DELETE') {
        if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
        const email = extractAccessEmail(request);
        if (!email) return jsonErr('Authentication required via Cloudflare Access.', 401);
        await ensureSchema(env.DB);
        if (!(await isAdminEmail(email, env))) return jsonErr('Admin access required to delete all D1 data.', 403);
        const ev = (url.searchParams.get('event') || '').trim();
        if (ev) {
          await env.DB.batch([
            env.DB.prepare('DELETE FROM scouting_matches WHERE event_key = ?').bind(ev),
            env.DB.prepare('DELETE FROM pit_reports WHERE event_key = ?').bind(ev),
            env.DB.prepare('DELETE FROM app_settings WHERE key = ?').bind('picklist_picked_' + ev)
          ]);
          return Response.json({ ok: true, deletedEvent: ev });
        }
        await env.DB.batch([
          env.DB.prepare('DELETE FROM scouting_matches'),
          env.DB.prepare('DELETE FROM pit_reports'),
          env.DB.prepare('DELETE FROM scout_schedule'),
          env.DB.prepare("DELETE FROM app_settings WHERE key LIKE 'picklist_picked_%'")
        ]);
        return Response.json({ ok: true, message: 'All D1 scouting data deleted.' });
      }

      const assetRes = await env.ASSETS.fetch(request);
      const isNoCacheAsset = url.pathname === '/' || /\.(html|js|css|json)$/i.test(url.pathname) || url.pathname === '/sw.js';
      if (isNoCacheAsset && assetRes.status === 200) {
        const headers = new Headers(assetRes.headers);
        headers.set('Cache-Control', 'no-cache');
        return new Response(assetRes.body, { status: assetRes.status, statusText: assetRes.statusText, headers });
      }
      return assetRes;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error';
      if (url.pathname.startsWith('/api/')) return jsonErr(`Server error: ${msg}`, 500);
      return new Response(`Unexpected server error: ${msg}`, { status: 500, headers: { 'Content-Type': 'text/plain; charset=UTF-8' } });
    }
  }
};
