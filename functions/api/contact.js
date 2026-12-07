export async function onRequestPost({ request, env }) {
  const body = await request.json();
  // Verify Turnstile token with env.TURNSTILE_SECRET before inserting
  await env.DB.prepare('INSERT INTO contact_submissions (name, email, message) VALUES (?, ?, ?)')
    .bind(body.name, body.email, body.message).run();
  return Response.json({ ok: true });
}
