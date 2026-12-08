function decodeJwtEmail(jwt) {
  if (!jwt || typeof jwt !== 'string') return '';
  const parts = jwt.split('.');
  if (parts.length < 2) return '';
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = atob(padded);
    const payload = JSON.parse(json);
    return (payload && payload.email ? String(payload.email) : '').toLowerCase().trim();
  } catch (_) {
    return '';
  }
}

function getCookie(cookieHeader, name) {
  if (!cookieHeader) return '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return rest.join('=').trim();
  }
  return '';
}

export function extractAccessEmail(request) {
  const headerEmail = (request.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase().trim();
  if (headerEmail) return headerEmail;

  const jwtHeader = request.headers.get('Cf-Access-Jwt-Assertion') || '';
  const jwtEmail = decodeJwtEmail(jwtHeader);
  if (jwtEmail) return jwtEmail;

  const cookieJwt = getCookie(request.headers.get('Cookie') || '', 'CF_Authorization');
  const cookieEmail = decodeJwtEmail(cookieJwt);
  if (cookieEmail) return cookieEmail;

  return '';
}

export async function onRequestGet(context) {
  try {
    const email = extractAccessEmail(context.request);
    if (!email) {
      return Response.json(
        { ok: true, authenticated: false, email: null, name: null, role: 'guest' },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const admins = (context.env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    const leads = (context.env.LEAD_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);

    let role = 'scout';
    let name = email.split('@')[0];

    if (context.env.DB) {
      try {
        const row = await context.env.DB
          .prepare('SELECT name, role FROM team_users WHERE LOWER(email) = ?')
          .bind(email)
          .first();
        if (row) {
          if (row.name) name = row.name;
          if (['scout', 'scouting_lead', 'admin'].includes(row.role)) {
            role = row.role;
          }
        }
      } catch (_) {
        // Ignore D1 errors if team_users table is not initialized yet
      }
    }

    if (admins.includes(email)) {
      role = 'admin';
    } else if (leads.includes(email) && role !== 'admin') {
      role = 'scouting_lead';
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
