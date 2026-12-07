export async function onRequestGet(context) {
  const apiKey = context.env.NEXUS_API_KEY;
  if (!apiKey) {
    return Response.json({ Error: 'NEXUS_API_KEY environment variable is not configured.' }, { status: 500 });
  }
  const url = new URL(context.request.url);
  const event = url.searchParams.get('event');
  if (!event) {
    return Response.json({ Error: 'Missing ?event= parameter.' }, { status: 400 });
  }
  const res = await fetch(`https://frc.nexus/api/v1/event/${encodeURIComponent(event)}`, {
    headers: { 'Nexus-Api-Key': apiKey }
  });
  const data = await res.text();
  return new Response(data, {
    status: res.status,
    headers: { 'Content-Type': 'application/json' }
  });
}
