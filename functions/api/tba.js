export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const eventKey = url.searchParams.get('event') || '2026nyny';
  const res = await fetch(`https://www.thebluealliance.com/api/v3/event/${eventKey}/teams/simple`, {
    headers: { 'X-TBA-Auth-Key': env.TBA_API_KEY }
  });
  return new Response(res.body, { headers: { 'Content-Type': 'application/json' } });
}
