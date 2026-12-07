function getAuthEmail(request) {
  return (request.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase().trim();
}

export async function onRequestGet({ env }) {
  try {
    if (!env.DB) {
      return Response.json({ ok: false, error: 'Database binding (DB) is not configured.' }, { status: 503 });
    }
    const { results } = await env.DB
      .prepare('SELECT id, time_slot, red1, red2, red3, blue1, blue2, blue3 FROM scout_schedule ORDER BY id ASC')
      .all();
    return Response.json({ ok: true, results: results || [] });
  } catch (err) {
    return Response.json({ ok: false, error: `Failed to load scouting schedule: ${err.message}` }, { status: 500 });
  }
}

export async function onRequestPost({ request, env }) {
  try {
    if (!env.DB) {
      return Response.json({ ok: false, error: 'Database binding (DB) is not configured.' }, { status: 503 });
    }
    if (!getAuthEmail(request)) {
      return Response.json({ ok: false, error: 'Authentication required via Cloudflare Access.' }, { status: 401 });
    }
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return Response.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const stmts = [env.DB.prepare('DELETE FROM scout_schedule')];
    for (const r of rows) {
      stmts.push(
        env.DB.prepare(
          'INSERT INTO scout_schedule (time_slot, red1, red2, red3, blue1, blue2, blue3) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).bind(
          String(r.time_slot || ''),
          String(r.red1 || ''),
          String(r.red2 || ''),
          String(r.red3 || ''),
          String(r.blue1 || ''),
          String(r.blue2 || ''),
          String(r.blue3 || '')
        )
      );
    }
    await env.DB.batch(stmts);
    return Response.json({ ok: true, count: rows.length });
  } catch (err) {
    return Response.json({ ok: false, error: `Failed to save scouting schedule: ${err.message}` }, { status: 500 });
  }
}
