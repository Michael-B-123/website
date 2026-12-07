export async function onRequestGet(context) {
  try {
    const email = (context.request.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase().trim();
    if (!email) {
      return Response.json(
        { ok: true, authenticated: false, email: null, name: null, role: 'guest' },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const admins = (context.env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    const leads = (context.env.LEAD_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    const programmers = (context.env.PROGRAMMER_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);

    let role = 'scout';
    let name = email.split('@')[0];

    if (admins.includes(email)) {
      role = 'admin';
    } else if (leads.includes(email)) {
      role = 'scouting_lead';
    } else if (programmers.includes(email)) {
      role = 'programmer';
    } else if (context.env.DB) {
      try {
        const row = await context.env.DB
          .prepare('SELECT name, role FROM team_users WHERE LOWER(email) = ?')
          .bind(email)
          .first();
        if (row) {
          if (row.name) name = row.name;
          if (['scout', 'programmer', 'scouting_lead', 'admin'].includes(row.role)) {
            role = row.role;
          }
        }
      } catch (_) {
        // Ignore D1 errors if team_users table is not initialized yet
      }
    }

    return Response.json(
      { ok: true, authenticated: true, email, name, role },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return Response.json(
      { ok: false, authenticated: false, error: err instanceof Error ? err.message : 'Auth check failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
