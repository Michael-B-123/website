function getAuthEmail(request) {
  return (request.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase().trim();
}

export async function onRequestGet({ env }) {
  try {
    if (!env.DB) {
      return Response.json({ ok: false, error: 'Database binding (DB) is not configured.' }, { status: 503 });
    }
    const { results } = await env.DB
      .prepare('SELECT id, title, url, type FROM resources ORDER BY id DESC')
      .all();
    return Response.json({ ok: true, results: results || [] });
  } catch (err) {
    return Response.json({ ok: false, error: `Failed to load resources: ${err.message}` }, { status: 500 });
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
    const title = String(body.title || '').trim();
    const url = String(body.url || '').trim();
    const type = String(body.type || 'link').trim();
    if (!title || !url) {
      return Response.json({ ok: false, error: 'title and url are required.' }, { status: 400 });
    }
    const info = await env.DB.prepare('INSERT INTO resources (title, url, type) VALUES (?, ?, ?)')
      .bind(title, url, type)
      .run();
    return Response.json({ ok: true, id: info.meta?.last_row_id || null }, { status: 201 });
  } catch (err) {
    return Response.json({ ok: false, error: `Failed to save resource: ${err.message}` }, { status: 500 });
  }
}
