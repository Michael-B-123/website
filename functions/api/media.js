function getAuthEmail(request) {
  return (request.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase().trim();
}

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function onRequestGet({ request, env }) {
  try {
    if (!env.MEDIA_BUCKET) {
      return Response.json({ ok: false, error: 'R2 bucket binding (MEDIA_BUCKET) is not configured.' }, { status: 503 });
    }
    const url = new URL(request.url);
    const key = (url.searchParams.get('key') || '').trim();

    if (!key) {
      const listed = await env.MEDIA_BUCKET.list({ limit: 100 });
      const files = (listed.objects || []).map(o => ({
        key: o.key,
        size: o.size,
        uploaded: o.uploaded,
        url: `/api/media?key=${encodeURIComponent(o.key)}`
      }));
      return Response.json({ ok: true, files });
    }

    const obj = await env.MEDIA_BUCKET.get(key);
    if (!obj) {
      return Response.json({ ok: false, error: 'File not found in R2.' }, { status: 404 });
    }
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set('ETag', obj.httpEtag);
    headers.set('Cache-Control', 'private, max-age=3600');
    return new Response(obj.body, { headers });
  } catch (err) {
    return Response.json({ ok: false, error: `Failed to read R2 media: ${err.message}` }, { status: 500 });
  }
}

export async function onRequestPost({ request, env }) {
  try {
    if (!env.MEDIA_BUCKET) {
      return Response.json({ ok: false, error: 'R2 bucket binding (MEDIA_BUCKET) is not configured.' }, { status: 503 });
    }
    const email = getAuthEmail(request);
    if (!email) {
      return Response.json({ ok: false, error: 'Authentication required via Cloudflare Access.' }, { status: 401 });
    }
    const contentType = request.headers.get('Content-Type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return Response.json({ ok: false, error: 'Expected multipart/form-data upload.' }, { status: 400 });
    }
    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || typeof file === 'string') {
      return Response.json({ ok: false, error: 'Missing file field in upload.' }, { status: 400 });
    }
    if (file.size > MAX_FILE_BYTES) {
      return Response.json({ ok: false, error: 'File exceeds 10 MB limit.' }, { status: 413 });
    }
    const safeName = (file.name || 'upload').replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `${Date.now()}-${safeName}`;
    await env.MEDIA_BUCKET.put(key, file.stream(), {
      httpMetadata: { contentType: file.type || 'application/octet-stream' },
      customMetadata: { uploadedBy: email }
    });
    return Response.json({ ok: true, key, url: `/api/media?key=${encodeURIComponent(key)}` }, { status: 201 });
  } catch (err) {
    return Response.json({ ok: false, error: `Failed to upload file to R2: ${err.message}` }, { status: 500 });
  }
}

export async function onRequestDelete({ request, env }) {
  try {
    if (!env.MEDIA_BUCKET) {
      return Response.json({ ok: false, error: 'R2 bucket binding (MEDIA_BUCKET) is not configured.' }, { status: 503 });
    }
    if (!getAuthEmail(request)) {
      return Response.json({ ok: false, error: 'Authentication required via Cloudflare Access.' }, { status: 401 });
    }
    const key = (new URL(request.url).searchParams.get('key') || '').trim();
    if (!key) {
      return Response.json({ ok: false, error: 'Missing ?key= parameter.' }, { status: 400 });
    }
    await env.MEDIA_BUCKET.delete(key);
    return Response.json({ ok: true });
  } catch (err) {
    return Response.json({ ok: false, error: `Failed to delete file from R2: ${err.message}` }, { status: 500 });
  }
}
