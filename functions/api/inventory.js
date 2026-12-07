function getAuthEmail(request) {
  return (request.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase().trim();
}

export async function onRequestGet({ env }) {
  try {
    if (!env.DB) {
      return Response.json({ ok: false, error: 'Database binding (DB) is not configured.' }, { status: 503 });
    }
    const { results } = await env.DB
      .prepare('SELECT id, name, stock FROM inventory_items ORDER BY id ASC')
      .all();
    return Response.json({ ok: true, results: results || [] });
  } catch (err) {
    return Response.json({ ok: false, error: `Failed to load inventory: ${err.message}` }, { status: 500 });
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
    const name = String(body.name || '').trim();
    const stock = Number.isFinite(Number(body.stock)) ? Math.max(0, Math.trunc(Number(body.stock))) : 0;
    if (!name) {
      return Response.json({ ok: false, error: 'Item name is required.' }, { status: 400 });
    }
    if (body.id && /^\d+$/.test(String(body.id))) {
      await env.DB.prepare('UPDATE inventory_items SET name = ?, stock = ? WHERE id = ?')
        .bind(name, stock, Number(body.id))
        .run();
      return Response.json({ ok: true, id: Number(body.id) });
    }
    const info = await env.DB.prepare('INSERT INTO inventory_items (name, stock) VALUES (?, ?)')
      .bind(name, stock)
      .run();
    return Response.json({ ok: true, id: info.meta?.last_row_id || null }, { status: 201 });
  } catch (err) {
    return Response.json({ ok: false, error: `Failed to save inventory item: ${err.message}` }, { status: 500 });
  }
}
