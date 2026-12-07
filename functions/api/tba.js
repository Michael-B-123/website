export async function onRequestGet(context) {
  try {
    const apiKey = context.env.TBA_API_KEY;
    if (!apiKey) {
      return Response.json(
        { ok: false, Error: 'TBA_API_KEY environment variable is not configured in Cloudflare Pages.' },
        { status: 500 }
      );
    }

    const url = new URL(context.request.url);
    const event = (url.searchParams.get('event') || '').trim();
    const endpoint = (url.searchParams.get('endpoint') || '').trim().replace(/^\/+/, '');

    if (!event) {
      return Response.json({ ok: false, Error: 'Missing ?event= parameter.' }, { status: 400 });
    }
    if (!/^[a-zA-Z0-9_-]{4,24}$/.test(event)) {
      return Response.json({ ok: false, Error: 'Invalid TBA event key format.' }, { status: 400 });
    }
    if (endpoint && !/^[a-zA-Z0-9_/-]+$/.test(endpoint)) {
      return Response.json({ ok: false, Error: 'Invalid TBA endpoint parameter.' }, { status: 400 });
    }

    const path = endpoint ? `/event/${encodeURIComponent(event)}/${endpoint}` : `/event/${encodeURIComponent(event)}`;
    const res = await fetch(`https://www.thebluealliance.com/api/v3${path}`, {
      headers: { 'X-TBA-Auth-Key': apiKey, 'Accept': 'application/json' }
    });

    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (_) {
      return Response.json(
        { ok: false, Error: `TBA returned a non-JSON response (HTTP ${res.status}).` },
        { status: res.ok ? 502 : res.status }
      );
    }

    if (!res.ok) {
      const msg = (parsed && (parsed.Error || parsed.error || parsed.message)) || `TBA API error (HTTP ${res.status})`;
      return Response.json({ ok: false, Error: msg }, { status: res.status });
    }

    return Response.json(parsed, {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=60' }
    });
  } catch (err) {
    return Response.json(
      { ok: false, Error: `TBA proxy request failed: ${err instanceof Error ? err.message : 'Unknown error'}` },
      { status: 502 }
    );
  }
}
