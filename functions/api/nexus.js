export async function onRequestGet(context) {
  try {
    const apiKey = context.env.NEXUS_API_KEY;
    if (!apiKey) {
      return Response.json(
        { ok: false, Error: 'NEXUS_API_KEY environment variable is not configured in Cloudflare Pages.' },
        { status: 500 }
      );
    }

    const url = new URL(context.request.url);
    const event = (url.searchParams.get('event') || '').trim();
    if (!event) {
      return Response.json({ ok: false, Error: 'Missing ?event= parameter.' }, { status: 400 });
    }
    if (!/^[a-zA-Z0-9_-]{4,24}$/.test(event)) {
      return Response.json({ ok: false, Error: 'Invalid Nexus event key format.' }, { status: 400 });
    }

    const res = await fetch(`https://frc.nexus/api/v1/event/${encodeURIComponent(event)}`, {
      headers: { 'Nexus-Api-Key': apiKey, 'Accept': 'application/json' }
    });

    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (_) {
      return Response.json(
        { ok: false, Error: `FRC Nexus returned a non-JSON response (HTTP ${res.status}).` },
        { status: res.ok ? 502 : res.status }
      );
    }

    if (!res.ok) {
      const msg = (parsed && (parsed.Error || parsed.error || parsed.message)) || `FRC Nexus API error (HTTP ${res.status})`;
      return Response.json({ ok: false, Error: msg }, { status: res.status });
    }

    return Response.json(parsed, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' }
    });
  } catch (err) {
    return Response.json(
      { ok: false, Error: `Nexus proxy request failed: ${err instanceof Error ? err.message : 'Unknown error'}` },
      { status: 502 }
    );
  }
}
