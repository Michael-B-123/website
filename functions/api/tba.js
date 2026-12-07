export async function onRequestGet(context) {
  const apiKey = context.env.TBA_API_KEY;
  if (!apiKey) {
    return Response.json({ Error: 'TBA_API_KEY environment variable is not configured.' }, { status: 500 });
  }
  const url = new URL(context.request.url);
  const event = url.searchParams.get('event');
  const endpoint = url.searchParams.get('endpoint') || '';
  if (!event) {
    return Response.json({ Error: 'Missing ?event= parameter.' }, { status: 400 });
  }
  const path = endpoint ? `/event/${encodeURIComponent(event)}/${endpoint}` : `/event/${encodeURIComponent(event)}`;
  const res = await fetch(`https://www.thebluealliance.com/api/v3${path}`, {
    headers: { 'X-TBA-Auth-Key': apiKey }
  });
  const data = await res.text();
  return new Response(data, {
    status: res.status,
    headers: { 'Content-Type': 'application/json' }
  });
}
