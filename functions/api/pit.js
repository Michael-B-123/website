function getAuthEmail(request) {
  return (request.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase().trim();
}

export async function onRequestGet({ env }) {
  try {
    if (!env.DB) {
      return Response.json({ ok: false, error: 'Database binding (DB) is not configured.' }, { status: 503 });
    }
    const { results } = await env.DB
      .prepare('SELECT id, team_num, scout_email, data_json, created_at FROM pit_reports ORDER BY id DESC')
      .all();
    return Response.json({ ok: true, results: results || [] });
  } catch (err) {
    return Response.json({ ok: false, error: `Failed to load pit reports: ${err.message}` }, { status: 500 });
  }
}

export async function onRequestPost({ request, env }) {
  try {
    if (!env.DB) {
      return Response.json({ ok: false, error: 'Database binding (DB) is not configured.' }, { status: 503 });
    }
    const email = getAuthEmail(request);
    if (!email) {
      return Response.json({ ok: false, error: 'Authentication required via Cloudflare Access.' }, { status: 401 });
    }
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return Response.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }
    const teamNum = String(body.team_num || body.team || '').trim();
    if (!teamNum) {
      return Response.json({ ok: false, error: 'team_num is required.' }, { status: 400 });
    }
    const dataJson = typeof body.data_json === 'string' ? body.data_json : JSON.stringify(body.data || body);
    const info = await env.DB
      .prepare('INSERT INTO pit_reports (team_num, scout_email, data_json) VALUES (?, ?, ?)')
      .bind(teamNum, email, dataJson)
      .run();
    return Response.json({ ok: true, id: info.meta?.last_row_id || null }, { status: 201 });
  } catch (err) {
    return Response.json({ ok: false, error: `Failed to save pit report: ${err.message}` }, { status: 500 });
  }
}

export async function onRequestDelete({ request, env }) {
  try {
    if (!env.DB) {
      return Response.json({ ok: false, error: 'Database binding (DB) is not configured.' }, { status: 503 });
    }
    const email = getAuthEmail(request);
    if (!email) {
      return Response.json({ ok: false, error: 'Authentication required via Cloudflare Access.' }, { status: 401 });
    }
    const id = new URL(request.url).searchParams.get('id');
    if (!id || !/^\d+$/.test(id)) {
      return Response.json({ ok: false, error: 'Valid numeric ?id= parameter is required.' }, { status: 400 });
    }
    await env.DB.prepare('DELETE FROM pit_reports WHERE id = ?').bind(Number(id)).run();
    return Response.json({ ok: true });
  } catch (err) {
    return Response.json({ ok: false, error: `Failed to delete pit report: ${err.message}` }, { status: 500 });
  }
}
