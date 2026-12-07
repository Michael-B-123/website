export async function onRequest(context) {
  const { request, env, next } = context;
  const raw = env.SITE_ENABLED;
  const isDisabled = String(raw || '').trim().toLowerCase() === 'false';

  if (isDisabled) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return Response.json(
        { ok: false, error: 'Site is currently unavailable.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Site Unavailable</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0f172a; color: #94a3b8; font-family: system-ui, -apple-system, sans-serif; }
    .box { text-align: center; padding: 2rem; }
    h1 { color: #e2e8f0; font-size: 1.25rem; margin: 0 0 0.5rem; font-weight: 600; }
    p { margin: 0; font-size: 0.9rem; }
  </style>
</head>
<body>
  <div class="box">
    <h1>Site Unavailable</h1>
    <p>This service is currently offline.</p>
  </div>
</body>
</html>`;
    return new Response(html, {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=UTF-8', 'Cache-Control': 'no-store' }
    });
  }

  try {
    return await next();
  } catch (err) {
    const url = new URL(request.url);
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    if (url.pathname.startsWith('/api/')) {
      return Response.json(
        { ok: false, error: `Server error: ${message}` },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return new Response(`Unexpected server error: ${message}`, {
      status: 500,
      headers: { 'Content-Type': 'text/plain; charset=UTF-8', 'Cache-Control': 'no-store' }
    });
  }
}
