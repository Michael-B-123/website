export async function onRequestGet(context) {
  const email = (context.request.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase().trim();
  if (!email) {
    return Response.json({ authenticated: false, email: null, role: 'guest' });
  }
  const admins = (context.env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  const leads = (context.env.LEAD_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  let role = 'scout';
  if (admins.includes(email)) role = 'admin';
  else if (leads.includes(email)) role = 'scouting_lead';
  return Response.json({ authenticated: true, email, role });
}
