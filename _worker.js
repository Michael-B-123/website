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
    db.prepare(`CREATE TABLE IF NOT EXISTS team_users (email TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('scout','scouting_lead','admin')), access_level TEXT DEFAULT 'active')`),
    db.prepare(`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS resources (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, url TEXT, type TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS scouting_matches (id INTEGER PRIMARY KEY AUTOINCREMENT, event_key TEXT DEFAULT '', match_num TEXT, team_num TEXT, position TEXT, scout_email TEXT, data_json TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS pit_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, event_key TEXT DEFAULT '', team_num TEXT, scout_email TEXT, data_json TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inventory_items (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, stock INTEGER DEFAULT 0)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS scout_schedule (id INTEGER PRIMARY KEY AUTOINCREMENT, time_slot TEXT, red1 TEXT, red2 TEXT, red3 TEXT, blue1 TEXT, blue2 TEXT, blue3 TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, action TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`)
  ]);
  try { await db.prepare(`ALTER TABLE scouting_matches ADD COLUMN event_key TEXT DEFAULT ''`).run(); } catch (_) {}
  try { await db.prepare(`ALTER TABLE pit_reports ADD COLUMN event_key TEXT DEFAULT ''`).run(); } catch (_) {}
  try { await db.prepare(`ALTER TABLE team_users ADD COLUMN access_level TEXT DEFAULT 'active'`).run(); } catch (_) {}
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
  if (await isLeadOrAdminEmail(email, env)) {
    await env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(Number(id)).run();
  } else {
    const info = await env.DB.prepare(`DELETE FROM ${table} WHERE id = ? AND LOWER(scout_email) = ?`).bind(Number(id), email).run();
    if (!info.meta?.changes) return jsonErr(`You can only delete your own ${label} submissions.`, 403);
  }
  return Response.json({ ok: true });
}

async function recordAudit(env, email, action, isSystem = false) {
  if (!env.DB || !action) return;
  try {
    let actor = 'System';
    if (!isSystem && email) {
      actor = email.split('@')[0];
      const row = await env.DB.prepare('SELECT name FROM team_users WHERE LOWER(email) = ?').bind(email).first();
      if (row && row.name) actor = row.name;
    }
    await env.DB.prepare("DELETE FROM audit_log WHERE created_at < datetime('now', '-6 hours')").run();
    await env.DB.prepare('INSERT INTO audit_log (actor, action) VALUES (?, ?)').bind(actor, action).run();
  } catch (_) {}
}

async function isAdminEmail(email, env) {
  if (!email) return false;
  if (parseEmailList(env.ADMIN_EMAILS).includes(email)) return true;
  if (env.DB) {
    try {
      const row = await env.DB.prepare('SELECT role, access_level FROM team_users WHERE LOWER(email) = ?').bind(email).first();
      if (row && row.role === 'admin' && (row.access_level || 'active') !== 'revoked') return true;
    } catch (_) {}
  }
  return false;
}

async function isLeadOrAdminEmail(email, env) {
  if (await isAdminEmail(email, env)) return true;
  if (parseEmailList(env.LEAD_EMAILS).includes(email)) return true;
  if (env.DB) {
    try {
      const row = await env.DB.prepare('SELECT role, access_level FROM team_users WHERE LOWER(email) = ?').bind(email).first();
      if (row && (row.role === 'admin' || row.role === 'scouting_lead') && (row.access_level || 'active') !== 'revoked') return true;
    } catch (_) {}
  }
  return false;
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
  let accessLevel = 'active';

  if (env.DB) {
    try {
      await ensureSchema(env.DB);
      const row = await env.DB.prepare('SELECT name, role, access_level FROM team_users WHERE LOWER(email) = ?').bind(email).first();
      if (row) {
        if (row.name) name = row.name;
        if (['scout', 'scouting_lead', 'admin'].includes(row.role)) role = row.role;
        if (row.access_level) accessLevel = row.access_level;
        if (admins.includes(email) && (row.role !== 'admin' || row.access_level === 'revoked')) {
          await env.DB.prepare('UPDATE team_users SET role = ?, access_level = ? WHERE LOWER(email) = ?')
            .bind('admin', 'active', email).run();
        }
      } else {
        const initRole = admins.includes(email) ? 'admin' : (leads.includes(email) ? 'scouting_lead' : 'scout');
        await env.DB.prepare('INSERT OR IGNORE INTO team_users (email, name, role, access_level) VALUES (?, ?, ?, ?)').bind(email, name, initRole, 'active').run();
      }
    } catch (_) {}
  }
  if (admins.includes(email)) {
    role = 'admin';
    accessLevel = 'active';
  } else if (leads.includes(email) && role !== 'admin') {
    role = 'scouting_lead';
  }

  if (accessLevel === 'revoked') {
    return Response.json(
      { ok: true, authenticated: false, email, name, role: 'guest', error: 'Your access has been disabled by an admin.' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return Response.json({ ok: true, authenticated: true, email, name, role, access_level: accessLevel }, { headers: { 'Cache-Control': 'no-store' } });
}

async function proxyJsonApi({ apiKey, missingMsg, url, headers, label, cacheControl }) {
  if (!apiKey) return jsonErr(missingMsg, 500);
  const res = await fetch(url, { headers: { ...headers, Accept: 'application/json' } });
  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch (_) {
    return jsonErr(`${label} returned a non-JSON response (HTTP ${res.status}).`, res.ok ? 502 : res.status);
  }
  if (!res.ok) {
    return jsonErr((parsed && (parsed.Error || parsed.error || parsed.message)) || `${label} API error (HTTP ${res.status})`, res.status);
  }
  return Response.json(parsed, { status: 200, headers: { 'Cache-Control': cacheControl } });
}

async function handleTba(request, url, env) {
  const event = (url.searchParams.get('event') || '').trim();
  const endpoint = (url.searchParams.get('endpoint') || '').trim().replace(/^\/+/, '');
  if (!event) return jsonErr('Missing ?event= parameter.', 400);
  if (!/^[a-zA-Z0-9_-]{4,24}$/.test(event)) return jsonErr('Invalid TBA event key format.', 400);
  if (endpoint && !/^[a-zA-Z0-9_/-]+$/.test(endpoint)) return jsonErr('Invalid TBA endpoint parameter.', 400);
  const path = endpoint ? `/event/${encodeURIComponent(event)}/${endpoint}` : `/event/${encodeURIComponent(event)}`;
  const email = extractAccessEmail(request);
  if (url.searchParams.get('test') !== '1') {
    await recordAudit(env, email, `TBA fetch: ${event}${endpoint ? '/' + endpoint : ''}`, !email);
  }
  return proxyJsonApi({
    apiKey: env.TBA_API_KEY,
    missingMsg: 'TBA_API_KEY environment variable is not configured in Cloudflare Pages.',
    url: `https://www.thebluealliance.com/api/v3${path}`,
    headers: { 'X-TBA-Auth-Key': env.TBA_API_KEY },
    label: 'TBA',
    cacheControl: 'public, max-age=60'
  });
}

async function handleNexus(url, env) {
  const event = (url.searchParams.get('event') || '').trim();
  if (!event) return jsonErr('Missing ?event= parameter.', 400);
  if (!/^[a-zA-Z0-9_-]{4,24}$/.test(event)) return jsonErr('Invalid Nexus event key format.', 400);
  if (url.searchParams.get('test') !== '1') {
    await recordAudit(env, '', `Nexus live update: ${event}`, true);
  }
  return proxyJsonApi({
    apiKey: env.NEXUS_API_KEY,
    missingMsg: 'NEXUS_API_KEY environment variable is not configured in Cloudflare Pages.',
    url: `https://frc.nexus/api/v1/event/${encodeURIComponent(event)}`,
    headers: { 'Nexus-Api-Key': env.NEXUS_API_KEY },
    label: 'FRC Nexus',
    cacheControl: 'no-store'
  });
}

async function handleScout(request, url, env) {
  if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
  if (request.method === 'GET') {
    const ev = (url.searchParams.get('event') || '').trim();
    const stmt = ev
      ? env.DB.prepare('SELECT id, event_key, match_num, team_num, position, scout_email, data_json, created_at FROM scouting_matches WHERE event_key = ? ORDER BY id DESC').bind(ev)
      : env.DB.prepare('SELECT id, event_key, match_num, team_num, position, scout_email, data_json, created_at FROM scouting_matches ORDER BY id DESC');
    const { results } = await stmt.all();
    return Response.json({ ok: true, results: results || [] });
  }
  const email = extractAccessEmail(request);
  if (!email) return jsonErr('Authentication required via Cloudflare Access.', 401);
  if (request.method === 'POST') {
    const { body, error } = await parseJsonBody(request);
    if (error) return error;
    const eventKey = String(body.event_key || body.event || '').trim();
    const matchNum = String(body.match_num || body.match || '').trim();
    const teamNum = String(body.team_num || body.team || '').trim();
    const position = String(body.position || '').trim();
    if (!eventKey) return jsonErr('event_key is required.', 400);
    if (!matchNum || !teamNum) return jsonErr('match_num and team_num are required.', 400);
    const dataJson = typeof body.data_json === 'string' ? body.data_json : JSON.stringify(body.data || body);
    const info = await env.DB.prepare('INSERT INTO scouting_matches (event_key, match_num, team_num, position, scout_email, data_json) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(eventKey, matchNum, teamNum, position, email, dataJson).run();
    return Response.json({ ok: true, id: info.meta?.last_row_id || null }, { status: 201 });
  }
  if (request.method === 'DELETE') return deleteOwnedRow('scouting_matches', url, email, env, 'scouting');
  return jsonErr('Method not allowed.', 405);
}

async function handlePit(request, url, env) {
  if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
  if (request.method === 'GET') {
    const ev = (url.searchParams.get('event') || '').trim();
    const stmt = ev
      ? env.DB.prepare('SELECT id, event_key, team_num, scout_email, data_json, created_at FROM pit_reports WHERE event_key = ? ORDER BY id DESC').bind(ev)
      : env.DB.prepare('SELECT id, event_key, team_num, scout_email, data_json, created_at FROM pit_reports ORDER BY id DESC');
    const { results } = await stmt.all();
    return Response.json({ ok: true, results: results || [] });
  }
  const email = extractAccessEmail(request);
  if (!email) return jsonErr('Authentication required via Cloudflare Access.', 401);
  if (request.method === 'POST') {
    const { body, error } = await parseJsonBody(request);
    if (error) return error;
    const eventKey = String(body.event_key || body.event || '').trim();
    const teamNum = String(body.team_num || body.team || '').trim();
    if (!eventKey) return jsonErr('event_key is required.', 400);
    if (!teamNum) return jsonErr('team_num is required.', 400);
    const dataJson = typeof body.data_json === 'string' ? body.data_json : JSON.stringify(body.data || body);
    const info = await env.DB.prepare('INSERT INTO pit_reports (event_key, team_num, scout_email, data_json) VALUES (?, ?, ?, ?)')
      .bind(eventKey, teamNum, email, dataJson).run();
    return Response.json({ ok: true, id: info.meta?.last_row_id || null }, { status: 201 });
  }
  if (request.method === 'DELETE') return deleteOwnedRow('pit_reports', url, email, env, 'pit');
  return jsonErr('Method not allowed.', 405);
}

async function handleInventory(request, env) {
  if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, name, stock FROM inventory_items ORDER BY id ASC').all();
    return Response.json({ ok: true, results: results || [] });
  }
  if (!extractAccessEmail(request)) return jsonErr('Authentication required via Cloudflare Access.', 401);
  if (request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch (_) { return jsonErr('Invalid JSON request body.', 400); }
    const name = String(body.name || '').trim();
    const stock = Number.isFinite(Number(body.stock)) ? Math.max(0, Math.trunc(Number(body.stock))) : 0;
    if (!name) return jsonErr('Item name is required.', 400);
    if (body.id && /^\d+$/.test(String(body.id))) {
      await env.DB.prepare('UPDATE inventory_items SET name = ?, stock = ? WHERE id = ?').bind(name, stock, Number(body.id)).run();
      return Response.json({ ok: true, id: Number(body.id) });
    }
    const info = await env.DB.prepare('INSERT INTO inventory_items (name, stock) VALUES (?, ?)').bind(name, stock).run();
    return Response.json({ ok: true, id: info.meta?.last_row_id || null }, { status: 201 });
  }
  return jsonErr('Method not allowed.', 405);
}

async function handleResources(request, env) {
  if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, title, url, type FROM resources ORDER BY id DESC').all();
    return Response.json({ ok: true, results: results || [] });
  }
  if (!extractAccessEmail(request)) return jsonErr('Authentication required via Cloudflare Access.', 401);
  if (request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch (_) { return jsonErr('Invalid JSON request body.', 400); }
    const title = String(body.title || '').trim();
    const resUrl = String(body.url || '').trim();
    const type = String(body.type || 'link').trim();
    if (!title || !resUrl) return jsonErr('title and url are required.', 400);
    const info = await env.DB.prepare('INSERT INTO resources (title, url, type) VALUES (?, ?, ?)').bind(title, resUrl, type).run();
    return Response.json({ ok: true, id: info.meta?.last_row_id || null }, { status: 201 });
  }
  return jsonErr('Method not allowed.', 405);
}

async function handleSchedule(request, env) {
  if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, time_slot, red1, red2, red3, blue1, blue2, blue3 FROM scout_schedule ORDER BY id ASC').all();
    return Response.json({ ok: true, results: results || [] });
  }
  if (!extractAccessEmail(request)) return jsonErr('Authentication required via Cloudflare Access.', 401);
  if (request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch (_) { return jsonErr('Invalid JSON request body.', 400); }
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

async function handleMedia(request, url, env) {
  if (!env.MEDIA_BUCKET) return jsonErr('R2 bucket binding (MEDIA_BUCKET) is not configured.', 503);
  if (request.method === 'GET') {
    const key = (url.searchParams.get('key') || '').trim();
    if (!key) {
      const listed = await env.MEDIA_BUCKET.list({ limit: 100 });
      const files = (listed.objects || []).map(o => ({ key: o.key, size: o.size, uploaded: o.uploaded, url: `/api/media?key=${encodeURIComponent(o.key)}` }));
      return Response.json({ ok: true, files });
    }
    const obj = await env.MEDIA_BUCKET.get(key);
    if (!obj) return jsonErr('File not found in R2.', 404);
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set('ETag', obj.httpEtag);
    headers.set('Cache-Control', 'private, max-age=3600');
    return new Response(obj.body, { headers });
  }
  const email = extractAccessEmail(request);
  if (!email) return jsonErr('Authentication required via Cloudflare Access.', 401);
  if (request.method === 'POST') {
    const ct = request.headers.get('Content-Type') || '';
    if (!ct.includes('multipart/form-data')) return jsonErr('Expected multipart/form-data upload.', 400);
    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || typeof file === 'string') return jsonErr('Missing file field in upload.', 400);
    if (file.size > 10 * 1024 * 1024) return jsonErr('File exceeds 10 MB limit.', 413);
    const safeName = (file.name || 'upload').replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `${Date.now()}-${safeName}`;
    await env.MEDIA_BUCKET.put(key, file.stream(), {
      httpMetadata: { contentType: file.type || 'application/octet-stream' },
      customMetadata: { uploadedBy: email }
    });
    return Response.json({ ok: true, key, url: `/api/media?key=${encodeURIComponent(key)}` }, { status: 201 });
  }
  if (request.method === 'DELETE') {
    const key = (url.searchParams.get('key') || '').trim();
    if (!key) return jsonErr('Missing ?key= parameter.', 400);
    await env.MEDIA_BUCKET.delete(key);
    return Response.json({ ok: true });
  }
  return jsonErr('Method not allowed.', 405);
}

export default {
  async fetch(request, env) {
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
        if (!(await isAdminEmail(caller, env))) return jsonErr('Admin access required.', 403);

        if (request.method === 'GET') {
          const { results } = await env.DB.prepare('SELECT email, name, role, COALESCE(access_level, \'active\') AS access_level FROM team_users ORDER BY email ASC').all();
          return Response.json({ ok: true, users: results || [] }, { headers: { 'Cache-Control': 'no-store' } });
        }
        if (request.method === 'POST') {
          let body;
          try { body = await request.json(); } catch (_) { return jsonErr('Invalid JSON request body.', 400); }
          const email = String(body.email || '').toLowerCase().trim();
          const name = String(body.name || '').trim() || (email ? email.split('@')[0] : '');
          const role = ['scout', 'scouting_lead', 'admin'].includes(body.role) ? body.role : 'scout';
          const accessLevel = body.access_level === 'revoked' ? 'revoked' : 'active';
          if (!email || !email.includes('@')) return jsonErr('Valid email is required.', 400);
          await env.DB.prepare('INSERT OR REPLACE INTO team_users (email, name, role, access_level) VALUES (?, ?, ?, ?)')
            .bind(email, name, role, accessLevel).run();
          return Response.json({ ok: true, user: { email, name, role, access_level: accessLevel } });
        }
        if (request.method === 'DELETE') {
          const target = (url.searchParams.get('email') || '').toLowerCase().trim();
          if (!target) return jsonErr('Missing ?email= parameter.', 400);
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
          await env.DB.prepare("DELETE FROM audit_log WHERE created_at < datetime('now', '-6 hours')").run();
          const { results } = await env.DB.prepare('SELECT id, actor, action, created_at FROM audit_log ORDER BY id DESC LIMIT 200').all();
          return Response.json({ ok: true, results: results || [] }, { headers: { 'Cache-Control': 'no-store' } });
        }
        if (request.method === 'POST') {
          let body;
          try { body = await request.json(); } catch (_) { return jsonErr('Invalid JSON request body.', 400); }
          const action = String(body.action || '').trim();
          if (!action) return jsonErr('action is required.', 400);
          const actor = body.is_system ? 'System' : (String(body.actor || '').trim() || caller);
          await env.DB.prepare('INSERT INTO audit_log (actor, action) VALUES (?, ?)').bind(actor, action).run();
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
        await ensureSchema(env.DB);
        if (request.method === 'GET') {
          const { results } = await env.DB.prepare('SELECT key, value FROM app_settings').all();
          const map = {};
          (results || []).forEach(r => { map[r.key] = r.value; });
          let events = [];
          let scoutingMetrics = null;
          try { events = JSON.parse(map.events || '[]'); } catch (_) {}
          try { if (map.scouting_metrics) scoutingMetrics = JSON.parse(map.scouting_metrics); } catch (_) {}
          return Response.json({
            ok: true,
            active_event: map.active_event || '',
            events,
            theme_color: map.theme_color || '',
            theme_mode: map.theme_mode || '',
            scouting_metrics: scoutingMetrics
          }, { headers: { 'Cache-Control': 'no-store' } });
        }
        if (request.method === 'POST') {
          const email = extractAccessEmail(request);
          if (!email) return jsonErr('Authentication required via Cloudflare Access.', 401);
          if (!(await isAdminEmail(email, env))) return jsonErr('Admin access required to update settings.', 403);
          let body;
          try { body = await request.json(); } catch (_) { return jsonErr('Invalid JSON request body.', 400); }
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
            stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('scouting_metrics', JSON.stringify(body.scouting_metrics)));
          }
          if (stmts.length) await env.DB.batch(stmts);
          return Response.json({ ok: true });
        }
        return jsonErr('Method not allowed.', 405);
      }
      if (url.pathname === '/api/tba') { await ensureSchema(env.DB); return await handleTba(request, url, env); }
      if (url.pathname === '/api/nexus') { await ensureSchema(env.DB); return await handleNexus(url, env); }
      if (url.pathname === '/api/scout') { await ensureSchema(env.DB); return await handleScout(request, url, env); }
      if (url.pathname === '/api/pit') { await ensureSchema(env.DB); return await handlePit(request, url, env); }
      if (url.pathname === '/api/inventory') { await ensureSchema(env.DB); return await handleInventory(request, env); }
      if (url.pathname === '/api/resources') { await ensureSchema(env.DB); return await handleResources(request, env); }
      if (url.pathname === '/api/schedule') { await ensureSchema(env.DB); return await handleSchedule(request, env); }
      if (url.pathname === '/api/media') return await handleMedia(request, url, env);
      if (url.pathname === '/api/d1-stats' && request.method === 'GET') {
        if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
        const caller = extractAccessEmail(request);
        if (!caller) return jsonErr('Authentication required via Cloudflare Access.', 401);
        await ensureSchema(env.DB);
        if (!(await isAdminEmail(caller, env))) return jsonErr('Admin access required.', 403);
        const tables = ['team_users', 'app_settings', 'scouting_matches', 'pit_reports', 'scout_schedule', 'inventory_items', 'resources', 'audit_log'];
        const counts = {};
        for (const t of tables) {
          const row = await env.DB.prepare(`SELECT COUNT(*) AS count FROM ${t}`).first();
          counts[t] = row ? Number(row.count || 0) : 0;
        }
        return Response.json({ ok: true, counts }, { headers: { 'Cache-Control': 'no-store' } });
      }
      if (url.pathname === '/api/reset' && request.method === 'DELETE') {
        if (!env.DB) return jsonErr('Database binding (DB) is not configured.', 503);
        const email = extractAccessEmail(request);
        if (!email) return jsonErr('Authentication required via Cloudflare Access.', 401);
        const admins = (env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
        let isAdmin = admins.includes(email);
        if (!isAdmin) {
          try {
            const row = await env.DB.prepare('SELECT role FROM team_users WHERE LOWER(email) = ?').bind(email).first();
            if (row && row.role === 'admin') isAdmin = true;
          } catch (_) {}
        }
        if (!isAdmin) return jsonErr('Admin access required to delete all D1 data.', 403);
        await ensureSchema(env.DB);
        const ev = (url.searchParams.get('event') || '').trim();
        if (ev) {
          await env.DB.batch([
            env.DB.prepare('DELETE FROM scouting_matches WHERE event_key = ?').bind(ev),
            env.DB.prepare('DELETE FROM pit_reports WHERE event_key = ?').bind(ev)
          ]);
          return Response.json({ ok: true, deletedEvent: ev });
        }
        await env.DB.batch([
          env.DB.prepare('DELETE FROM scouting_matches'),
          env.DB.prepare('DELETE FROM pit_reports'),
          env.DB.prepare('DELETE FROM inventory_items'),
          env.DB.prepare('DELETE FROM scout_schedule'),
          env.DB.prepare('DELETE FROM resources')
        ]);
        return Response.json({ ok: true, message: 'All D1 scouting data deleted.' });
      }

      return await env.ASSETS.fetch(request);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error';
      if (url.pathname.startsWith('/api/')) return jsonErr(`Server error: ${msg}`, 500);
      return new Response(`Unexpected server error: ${msg}`, { status: 500, headers: { 'Content-Type': 'text/plain; charset=UTF-8' } });
    }
  }
};
