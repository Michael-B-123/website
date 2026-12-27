const VALID_ROLES = ['scout', 'scouting_lead', 'admin'];
const MAX_DATA_JSON_BYTES = 256 * 1024;
const MAX_REQUEST_BODY_BYTES = 512 * 1024;
const MAX_AUDIT_ACTION_LEN = 500;
const EVENT_KEY_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,63}$/;
const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'microphone=(), geolocation=()'
};
const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const FIELD_EDGE_CACHE_SECONDS = 300;
const FIELD_BROWSER_CACHE_SECONDS = 300;
const FIELD_R2_MISS_BACKOFF_MS = 60_000;
const FIELD_MISS_EDGE_CACHE_SECONDS = 60;
const FIELD_MAX_MEMORY_BYTES = 4 * 1024 * 1024;
const _fieldR2Backoff = new WeakMap();
const _fieldR2InFlight = new WeakMap();

function etagMatches(ifNoneMatch, etag) {
  if (!ifNoneMatch || !etag) return false;
  const target = String(etag).trim();
  const norm = v => v.replace(/^W\//i, '').trim();
  return String(ifNoneMatch).split(',').some(part => {
    const p = part.trim();
    return p === '*' || p === target || norm(p) === norm(target);
  });
}

function exceedsMaxBytes(str, max = MAX_DATA_JSON_BYTES) {
  return UTF8_ENCODER.encode(str).byteLength > max;
}

function truncateCodePoints(str, max) {
  const chars = Array.from(str);
  return chars.length > max ? chars.slice(0, max).join('') : str;
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function jsonOk(data, status = 200, extraHeaders = {}) {
  return Response.json(data, {
    status,
    headers: { ...SECURITY_HEADERS, 'Cache-Control': 'no-store', ...extraHeaders }
  });
}

function jsonErr(message, status = 400, extra = {}) {
  return Response.json(
    { ok: false, error: message, Error: message, ...extra },
    { status, headers: { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' } }
  );
}

function withResponseHeaders(res, extraHeaders = {}) {
  if (res.status < 200) return res;
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v);
  const body = (res.status === 204 || res.status === 205 || res.status === 304) ? null : res.body;
  return new Response(body, { status: res.status, statusText: res.statusText, headers });
}

function validateEventKey(ev) {
  return typeof ev === 'string' && EVENT_KEY_RE.test(ev);
}

function parsePositiveIntId(raw) {
  if (typeof raw !== 'number' && typeof raw !== 'string') return null;
  const s = String(raw);
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  if (n <= 0 || !Number.isSafeInteger(n)) return null;
  return n;
}

function parseJsonColumn(raw, label, expectedType = 'any') {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Corrupted JSON in ${label}: ${err?.message || 'parse error'}`);
  }
  if (expectedType === 'array' && !Array.isArray(parsed)) {
    throw new Error(`Corrupted data in ${label}: expected JSON array.`);
  }
  if (expectedType === 'object' && !isPlainObject(parsed)) {
    throw new Error(`Corrupted data in ${label}: expected JSON object.`);
  }
  if (expectedType === 'object-or-array' && !Array.isArray(parsed) && !isPlainObject(parsed)) {
    throw new Error(`Corrupted data in ${label}: expected JSON object or array.`);
  }
  return parsed;
}

function base64UrlToBytes(b64u) {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function normalizeTeamDomain(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')
    .toLowerCase();
  return /^[a-z0-9.-]+$/.test(cleaned) ? cleaned : '';
}

const JWKS_TTL_MS = 10 * 60 * 1000;
const JWKS_REFRESH_COOLDOWN_MS = 60 * 1000;
const JWKS_FAIL_RETRY_MS = 5 * 1000;
const jwksCache = new Map(); // domain -> { keys: Jwk[], fetchedAt: number, lastRefreshMissAt: number }
const jwksFailAt = new Map(); // domain -> timestamp of last failed fetch
const cryptoKeyCache = new Map(); // `${domain}:${kid}` -> { key: CryptoKey, importedAt: number }

async function fetchJwks(teamDomain, { forceRefresh = false } = {}) {
  const now = Date.now();
  const cached = jwksCache.get(teamDomain);
  if (cached) {
    const fresh = (now - cached.fetchedAt) < JWKS_TTL_MS;
    if (fresh && (!forceRefresh || (now - cached.lastRefreshMissAt) <= JWKS_REFRESH_COOLDOWN_MS)) {
      return cached.keys;
    }
  }
  const lastFail = jwksFailAt.get(teamDomain) || 0;
  const hasFreshCache = Boolean(cached && (now - cached.fetchedAt) < JWKS_TTL_MS);
  if (!forceRefresh && lastFail && (now - lastFail) < JWKS_FAIL_RETRY_MS && !hasFreshCache) {
    return null;
  }
  if (forceRefresh && cached) {
    cached.lastRefreshMissAt = now;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`, {
      headers: { Accept: 'application/json' },
      signal: ctrl.signal
    });
    if (!res.ok) {
      cancelResponseBody(res);
      jwksFailAt.set(teamDomain, now);
      return null;
    }
    const data = await res.json();
    const keys = Array.isArray(data?.keys) ? data.keys : [];
    jwksFailAt.delete(teamDomain);
    jwksCache.set(teamDomain, {
      keys,
      fetchedAt: now,
      lastRefreshMissAt: forceRefresh ? now : (cached?.lastRefreshMissAt || 0)
    });
    const keyPrefix = `${teamDomain}:`;
    for (const k of cryptoKeyCache.keys()) {
      if (k.startsWith(keyPrefix)) cryptoKeyCache.delete(k);
    }
    if (jwksCache.size > 10) {
      const oldestKey = jwksCache.keys().next().value;
      if (oldestKey !== undefined) jwksCache.delete(oldestKey);
    }
    return keys;
  } catch (_) {
    jwksFailAt.set(teamDomain, now);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyAccessJwt(jwt, teamDomain, allowedAuds) {
  if (!jwt || typeof jwt !== 'string') return { ok: false, reason: 'missing_jwt' };
  const parts = jwt.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'invalid_jwt_format' };
  const [headerB64, payloadB64, sigB64] = parts;
  let header, payload;
  try {
    header = JSON.parse(UTF8_DECODER.decode(base64UrlToBytes(headerB64)));
    payload = JSON.parse(UTF8_DECODER.decode(base64UrlToBytes(payloadB64)));
  } catch (_) {
    return { ok: false, reason: 'invalid_jwt_format' };
  }
  if (!isPlainObject(header) || !isPlainObject(payload)) {
    return { ok: false, reason: 'invalid_jwt_format' };
  }
  if (header.alg !== 'RS256') return { ok: false, reason: 'unsupported_alg' };
  if (typeof header.kid !== 'string' || !header.kid.trim()) return { ok: false, reason: 'missing_kid' };

  const now = Date.now();
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp * 1000 <= now) {
    return { ok: false, reason: 'expired' };
  }
  if (payload.nbf !== undefined) {
    if (typeof payload.nbf !== 'number' || !Number.isFinite(payload.nbf) || payload.nbf * 1000 > now + 60_000) {
      return { ok: false, reason: 'not_yet_valid' };
    }
  }
  const iss = String(payload.iss || '').replace(/\/+$/, '').toLowerCase();
  if (iss !== `https://${teamDomain}`) {
    return { ok: false, reason: 'issuer_mismatch' };
  }
  const audOk = Array.isArray(payload.aud)
    ? payload.aud.some(a => allowedAuds.includes(String(a)))
    : allowedAuds.includes(String(payload.aud || ''));
  if (!audOk) {
    return { ok: false, reason: 'audience_mismatch' };
  }
  if (typeof payload.email !== 'string' || !payload.email.trim()) {
    return { ok: false, reason: 'missing_email' };
  }

  const kid = header.kid;
  let keys = await fetchJwks(teamDomain);
  if (!keys) return { ok: false, reason: 'jwks_fetch_failed' };
  let jwk = keys.find(k => k && k.kid === kid) || null;
  if (!jwk) {
    keys = await fetchJwks(teamDomain, { forceRefresh: true });
    if (!keys) return { ok: false, reason: 'jwks_fetch_failed' };
    jwk = keys.find(k => k && k.kid === kid) || null;
    if (!jwk) return { ok: false, reason: 'unknown_kid' };
  }
  if (jwk.kty !== 'RSA' || (jwk.alg && jwk.alg !== 'RS256')) {
    return { ok: false, reason: 'invalid_jwk' };
  }

  const cacheKey = `${teamDomain}:${kid}`;
  let keyEntry = cryptoKeyCache.get(cacheKey);
  if (!keyEntry || (now - keyEntry.importedAt) >= JWKS_TTL_MS) {
    try {
      const imported = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      keyEntry = { key: imported, importedAt: now };
      cryptoKeyCache.set(cacheKey, keyEntry);
      if (cryptoKeyCache.size > 32) {
        const oldestKey = cryptoKeyCache.keys().next().value;
        if (oldestKey !== undefined) cryptoKeyCache.delete(oldestKey);
      }
    } catch (_) {
      return { ok: false, reason: 'invalid_jwk' };
    }
  }

  let sigBytes;
  try {
    sigBytes = base64UrlToBytes(sigB64);
  } catch (_) {
    return { ok: false, reason: 'invalid_jwt_format' };
  }
  const signingInput = UTF8_ENCODER.encode(`${headerB64}.${payloadB64}`);
  try {
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', keyEntry.key, sigBytes, signingInput);
    if (!valid) return { ok: false, reason: 'invalid_signature' };
  } catch (_) {
    return { ok: false, reason: 'invalid_signature' };
  }

  return { ok: true, email: payload.email.toLowerCase().trim() };
}

function decodeJwtEmail(jwt) {
  if (!jwt || typeof jwt !== 'string') return '';
  const parts = jwt.split('.');
  if (parts.length !== 3) return '';
  try {
    const bytes = base64UrlToBytes(parts[1]);
    const payload = JSON.parse(UTF8_DECODER.decode(bytes));
    if (!isPlainObject(payload)) return '';
    if (payload.exp !== undefined && (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp * 1000 < Date.now())) {
      return '';
    }
    if (typeof payload.email !== 'string') return '';
    return payload.email.toLowerCase().trim();
  } catch (_) {
    return '';
  }
}

function getCookies(cookieHeader, name) {
  if (!cookieHeader) return [];
  const values = [];
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      const val = rest.join('=').trim();
      if (val) values.push(val);
    }
  }
  return values;
}

function getCookie(cookieHeader, name) {
  const vals = getCookies(cookieHeader, name);
  return vals.find(v => v.split('.').length === 3) || vals[0] || '';
}

async function resolveAccessAuth(request, env) {
  const teamDomain = normalizeTeamDomain(env?.CF_ACCESS_TEAM_DOMAIN || '');
  const allowedAuds = String(env?.CF_ACCESS_AUD || '').split(',').map(s => s.trim()).filter(Boolean);
  const teamDomainSet = !!teamDomain;
  const audSet = allowedAuds.length > 0;

  if (teamDomainSet && audSet) {
    const headerJwt = (request.headers.get('Cf-Access-Jwt-Assertion') || '').trim();
    const cookieJwts = getCookies(request.headers.get('Cookie') || '', 'CF_Authorization');
    const tokens = [...new Set([headerJwt, ...cookieJwts].filter(Boolean))];
    if (!tokens.length) {
      return { email: '', verified: false, mode: 'verified', reason: 'missing_jwt', teamDomainSet, audSet };
    }
    let lastReason = 'invalid_signature';
    for (const token of tokens) {
      const res = await verifyAccessJwt(token, teamDomain, allowedAuds);
      if (res.ok) {
        return { email: res.email, verified: true, mode: 'verified', reason: null, teamDomainSet, audSet };
      }
      lastReason = res.reason || 'invalid_signature';
    }
    return { email: '', verified: false, mode: 'verified', reason: lastReason, teamDomainSet, audSet };
  }

  if (teamDomainSet || audSet) {
    return {
      email: '',
      verified: false,
      mode: 'misconfigured',
      reason: 'partial_config',
      teamDomainSet,
      audSet
    };
  }

  const headerEmail = (request.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase().trim();
  const rawEmail = headerEmail
    || decodeJwtEmail(request.headers.get('Cf-Access-Jwt-Assertion') || '')
    || decodeJwtEmail(getCookie(request.headers.get('Cookie') || '', 'CF_Authorization'))
    || '';
  const email = (EMAIL_RE.test(rawEmail) && rawEmail.length <= 254) ? rawEmail : '';
  return {
    email,
    verified: false,
    mode: 'unverified_fallback',
    reason: null,
    teamDomainSet,
    audSet
  };
}

async function extractAccessEmail(request, env) {
  return (await resolveAccessAuth(request, env)).email;
}

const D1_SCHEMA_VERSION = 5; // Bump when obsolete D1 tables/columns/settings keys should be cleaned up on deploy.
const schemaReady = new WeakSet();

async function runD1MigrationsIfNeeded(db) {
  let currentVer = 0;
  try {
    const row = await db.prepare("SELECT value FROM app_settings WHERE key = 'd1_schema_version'").first();
    const parsed = parseInt(row?.value, 10);
    if (Number.isFinite(parsed) && parsed > 0) currentVer = parsed;
  } catch (_) {
    currentVer = 0;
  }
  if (currentVer >= D1_SCHEMA_VERSION) return;

  let migrationOk = true;

  if (currentVer < 1) {
    // 1. Drop legacy tables removed in commit 028729e.
    await db.batch([
      db.prepare('DROP TABLE IF EXISTS resources'),
      db.prepare('DROP TABLE IF EXISTS inventory_items'),
      // 2. Delete obsolete app_settings keys removed in commit 6e21552.
      db.prepare("DELETE FROM app_settings WHERE key LIKE 'alliance\\_sim\\_%' ESCAPE '\\'"),
      db.prepare("DELETE FROM app_settings WHERE key LIKE 'alliances\\_%' ESCAPE '\\'")
    ]);

    // 3. Drop legacy team_users.access_level column removed in commit 028729e (if present).
    try {
      const userColsRes = await db.prepare('PRAGMA table_info(team_users)').all();
      const userCols = Array.isArray(userColsRes?.results) ? userColsRes.results : [];
      if (userCols.some(c => String(c?.name || '').toLowerCase() === 'access_level')) {
        await db.prepare('ALTER TABLE team_users DROP COLUMN access_level').run();
      }
    } catch (_) {
      // Ignore if D1/SQLite rejects DROP COLUMN on legacy table definition.
    }

    // 4. Strip obsolete JSON keys from app_settings.season_configs (commits fa15d81, dcc32e0).
    const scRow = await db.prepare("SELECT value FROM app_settings WHERE key = 'season_configs'").first();
    if (scRow && typeof scRow.value === 'string' && scRow.value.trim()) {
      try {
        const scObj = JSON.parse(scRow.value);
        if (scObj && typeof scObj === 'object' && !Array.isArray(scObj)) {
          let changed = false;
          for (const cfg of Object.values(scObj)) {
            if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) continue;
            if (cfg.bindings && typeof cfg.bindings === 'object' && !Array.isArray(cfg.bindings)) {
              for (const oldKey of ['pitThroughputField', 'pitBpsHighThreshold', 'pitBpsLowThreshold']) {
                if (Object.prototype.hasOwnProperty.call(cfg.bindings, oldKey)) {
                  delete cfg.bindings[oldKey];
                  changed = true;
                }
              }
            }
            if (cfg.picklistSeasonal && typeof cfg.picklistSeasonal === 'object' && !Array.isArray(cfg.picklistSeasonal)) {
              if (Object.prototype.hasOwnProperty.call(cfg.picklistSeasonal, 'climbBonusPerRank')) {
                delete cfg.picklistSeasonal.climbBonusPerRank;
                changed = true;
              }
            }
          }
          if (changed) {
            await db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('season_configs', ?)")
              .bind(JSON.stringify(scObj)).run();
          }
        }
      } catch (err) {
        migrationOk = false;
        console.warn('D1 v1 season_configs migration skipped due to JSON parse error:', err);
      }
    }

    // 5. Strip obsolete JSON key from app_settings.global_tuning (commit dcc32e0).
    const gtRow = await db.prepare("SELECT value FROM app_settings WHERE key = 'global_tuning'").first();
    if (gtRow && typeof gtRow.value === 'string' && gtRow.value.trim()) {
      try {
        const gtObj = JSON.parse(gtRow.value);
        if (gtObj && typeof gtObj === 'object' && !Array.isArray(gtObj)
          && gtObj.defaultWeights && typeof gtObj.defaultWeights === 'object' && !Array.isArray(gtObj.defaultWeights)
          && Object.prototype.hasOwnProperty.call(gtObj.defaultWeights, 'climb')) {
          delete gtObj.defaultWeights.climb;
          await db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('global_tuning', ?)")
            .bind(JSON.stringify(gtObj)).run();
        }
      } catch (err) {
        migrationOk = false;
        console.warn('D1 v1 global_tuning migration skipped due to JSON parse error:', err);
      }
    }
  }

  if (currentVer < 2) {
    // Migrate legacy single climb/endgame bindings into season.rankedTasks[] and strip orphaned keys.
    let anySeasonHasClimbTask = false;
    const scRow = await db.prepare("SELECT value FROM app_settings WHERE key = 'season_configs'").first();
    if (scRow && typeof scRow.value === 'string' && scRow.value.trim()) {
      try {
        const scObj = JSON.parse(scRow.value);
        if (scObj && typeof scObj === 'object' && !Array.isArray(scObj)) {
          let changed = false;
          for (const cfg of Object.values(scObj)) {
            if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) continue;
            const b = (cfg.bindings && typeof cfg.bindings === 'object' && !Array.isArray(cfg.bindings)) ? cfg.bindings : null;
            const sim = (cfg.sim && typeof cfg.sim === 'object' && !Array.isArray(cfg.sim)) ? cfg.sim : null;
            if (!Array.isArray(cfg.rankedTasks)) {
              const endF = String(b?.endClimbField || '').trim();
              const autoF = String(b?.autoClimbField || '').trim();
              if (endF || autoF) {
                cfg.rankedTasks = [{
                  id: 'climb',
                  label: String(b?.endgameLabel || '').trim() || 'Climb',
                  autoField: autoF,
                  endField: endF,
                  pitField: String(b?.pitMaxClimbField || '').trim(),
                  ranks: (b?.climbRanks && typeof b.climbRanks === 'object' && !Array.isArray(b.climbRanks)) ? b.climbRanks : {},
                  simAutoChance: Number.isFinite(Number(sim?.autoClimbChance)) ? Number(sim.autoClimbChance) : 0.25
                }];
              } else {
                cfg.rankedTasks = [];
              }
              changed = true;
            }
            if (cfg.rankedTasks.some(t => t && t.id === 'climb')) anySeasonHasClimbTask = true;
            if (b) {
              for (const oldKey of [
                'endgameLabel', 'endClimbField', 'autoClimbField', 'climbRanks', 'pitMaxClimbField',
                'pitThroughputField', 'pitBpsHighThreshold', 'pitBpsLowThreshold'
              ]) {
                if (Object.prototype.hasOwnProperty.call(b, oldKey)) {
                  delete b[oldKey];
                  changed = true;
                }
              }
            }
            if (sim) {
              for (const oldSimKey of ['autoClimbChance', 'pitThroughputDivisor']) {
                if (Object.prototype.hasOwnProperty.call(sim, oldSimKey)) {
                  delete sim[oldSimKey];
                  changed = true;
                }
              }
            }
            if (cfg.picklistSeasonal && typeof cfg.picklistSeasonal === 'object' && !Array.isArray(cfg.picklistSeasonal)) {
              if (Object.prototype.hasOwnProperty.call(cfg.picklistSeasonal, 'climbBonusPerRank')) {
                delete cfg.picklistSeasonal.climbBonusPerRank;
                changed = true;
              }
            }
            if (Array.isArray(cfg.hiddenLeaderboardCols) && cfg.hiddenLeaderboardCols.includes('maxClimb')) {
              const hasClimb = cfg.rankedTasks.some(t => t && t.id === 'climb');
              const mapped = cfg.hiddenLeaderboardCols
                .map(k => (k === 'maxClimb' ? (hasClimb ? 'task_climb' : '') : k))
                .filter(Boolean);
              cfg.hiddenLeaderboardCols = [...new Set(mapped)];
              changed = true;
            }
          }
          if (changed) {
            await db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('season_configs', ?)")
              .bind(JSON.stringify(scObj)).run();
          }
        }
      } catch (err) {
        migrationOk = false;
        console.warn('D1 v2 season_configs migration skipped due to JSON parse error:', err);
      }
    }

    // Migrate 'maxClimb' inside global app_settings.leaderboard_cols.
    const lbRow = await db.prepare("SELECT value FROM app_settings WHERE key = 'leaderboard_cols'").first();
    if (lbRow && typeof lbRow.value === 'string' && lbRow.value.trim()) {
      try {
        const lbCols = JSON.parse(lbRow.value);
        if (Array.isArray(lbCols) && lbCols.includes('maxClimb')) {
          const mapped = lbCols
            .map(k => (k === 'maxClimb' ? (anySeasonHasClimbTask ? 'task_climb' : '') : k))
            .filter(Boolean);
          await db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('leaderboard_cols', ?)")
            .bind(JSON.stringify([...new Set(mapped)])).run();
        }
      } catch (err) {
        migrationOk = false;
        console.warn('D1 v2 leaderboard_cols migration skipped due to JSON parse error:', err);
      }
    }
  }

  if (currentVer < 3) {
    // Strip unused 'group' property from app_settings.season_configs[*].scoringRules.
    const scRow = await db.prepare("SELECT value FROM app_settings WHERE key = 'season_configs'").first();
    if (scRow && typeof scRow.value === 'string' && scRow.value.trim()) {
      try {
        const scObj = JSON.parse(scRow.value);
        if (scObj && typeof scObj === 'object' && !Array.isArray(scObj)) {
          let changed = false;
          for (const cfg of Object.values(scObj)) {
            if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) continue;
            if (Array.isArray(cfg.scoringRules)) {
              for (const rule of cfg.scoringRules) {
                if (rule && typeof rule === 'object' && Object.prototype.hasOwnProperty.call(rule, 'group')) {
                  delete rule.group;
                  changed = true;
                }
              }
            }
          }
          if (changed) {
            await db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('season_configs', ?)")
              .bind(JSON.stringify(scObj)).run();
          }
        }
      } catch (err) {
        migrationOk = false;
        console.warn('D1 v3 season_configs migration skipped due to JSON parse error:', err);
      }
    }
  }

  if (currentVer < 4) {
    // Migrate legacy 'maxClimb' and 'task_<id>' leaderboard column keys to camelCase (e.g. 'taskClimb').
    const toCamelTaskKey = (rawKey, hasClimb) => {
      const k = String(rawKey || '').trim();
      if (!k) return '';
      if (k === 'maxClimb') return hasClimb ? 'taskClimb' : '';
      const m = /^task_([a-zA-Z0-9_-]+)$/.exec(k);
      if (!m) return k;
      const camel = m[1].split(/[_-]+/).filter(Boolean).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
      return camel ? `task${camel}` : '';
    };
    let anySeasonHasClimb = false;
    const scRow = await db.prepare("SELECT value FROM app_settings WHERE key = 'season_configs'").first();
    if (scRow && typeof scRow.value === 'string' && scRow.value.trim()) {
      try {
        const scObj = JSON.parse(scRow.value);
        if (scObj && typeof scObj === 'object' && !Array.isArray(scObj)) {
          let changed = false;
          for (const cfg of Object.values(scObj)) {
            if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) continue;
            const hasClimb = Array.isArray(cfg.rankedTasks) && cfg.rankedTasks.some(t => t && t.id === 'climb');
            if (hasClimb) anySeasonHasClimb = true;
            if (Array.isArray(cfg.hiddenLeaderboardCols)) {
              const mapped = [...new Set(cfg.hiddenLeaderboardCols.map(k => toCamelTaskKey(k, hasClimb)).filter(Boolean))];
              if (JSON.stringify(mapped) !== JSON.stringify(cfg.hiddenLeaderboardCols)) {
                cfg.hiddenLeaderboardCols = mapped;
                changed = true;
              }
            }
          }
          if (changed) {
            await db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('season_configs', ?)")
              .bind(JSON.stringify(scObj)).run();
          }
        }
      } catch (err) {
        migrationOk = false;
        console.warn('D1 v4 season_configs migration skipped due to JSON parse error:', err);
      }
    }
    const lbRow = await db.prepare("SELECT value FROM app_settings WHERE key = 'leaderboard_cols'").first();
    if (lbRow && typeof lbRow.value === 'string' && lbRow.value.trim()) {
      try {
        const lbCols = JSON.parse(lbRow.value);
        if (Array.isArray(lbCols)) {
          const mapped = [...new Set(lbCols.map(k => toCamelTaskKey(k, anySeasonHasClimb)).filter(Boolean))];
          if (JSON.stringify(mapped) !== JSON.stringify(lbCols)) {
            await db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('leaderboard_cols', ?)")
              .bind(JSON.stringify(mapped)).run();
          }
        }
      } catch (err) {
        migrationOk = false;
        console.warn('D1 v4 leaderboard_cols migration skipped due to JSON parse error:', err);
      }
    }
  }

  if (currentVer < 5) {
    // Remove obsolete 2026-specific tower fallback keys from season_configs[*].tbaCoprKeys.
    const scRow = await db.prepare("SELECT value FROM app_settings WHERE key = 'season_configs'").first();
    if (scRow && typeof scRow.value === 'string' && scRow.value.trim()) {
      try {
        const scObj = JSON.parse(scRow.value);
        if (scObj && typeof scObj === 'object' && !Array.isArray(scObj)) {
          let changed = false;
          for (const cfg of Object.values(scObj)) {
            if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) continue;
            if (cfg.tbaCoprKeys && typeof cfg.tbaCoprKeys === 'object' && !Array.isArray(cfg.tbaCoprKeys)) {
              for (const k of ['totalTowerFallback', 'autoTowerSubtract']) {
                if (Object.prototype.hasOwnProperty.call(cfg.tbaCoprKeys, k)) {
                  delete cfg.tbaCoprKeys[k];
                  changed = true;
                }
              }
            }
          }
          if (changed) {
            await db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('season_configs', ?)")
              .bind(JSON.stringify(scObj)).run();
          }
        }
      } catch (err) {
        migrationOk = false;
        console.warn('D1 v5 season_configs migration skipped due to JSON parse error:', err);
      }
    }
  }

  if (migrationOk) {
    await db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('d1_schema_version', ?)")
      .bind(String(D1_SCHEMA_VERSION)).run();
  }
}

async function ensureSchema(db) {
  if (!db || schemaReady.has(db)) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS team_users (email TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('scout','scouting_lead','admin')))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS scouting_matches (id INTEGER PRIMARY KEY AUTOINCREMENT, event_key TEXT DEFAULT '', match_num TEXT, team_num TEXT, position TEXT, scout_email TEXT, submission_id TEXT DEFAULT '', data_json TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS pit_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, event_key TEXT DEFAULT '', team_num TEXT, scout_email TEXT, submission_id TEXT DEFAULT '', data_json TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS scout_schedule (id INTEGER PRIMARY KEY AUTOINCREMENT, time_slot TEXT, red1 TEXT, red2 TEXT, red3 TEXT, blue1 TEXT, blue2 TEXT, blue3 TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, action TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`)
  ]);

  for (const table of ['scouting_matches', 'pit_reports']) {
    const info = await db.prepare(`PRAGMA table_info(${table})`).all();
    const cols = Array.isArray(info?.results) ? info.results : [];
    const hasEventKey = cols.some(c => String(c?.name || '').toLowerCase() === 'event_key');
    if (!hasEventKey) {
      try {
        await db.prepare(`ALTER TABLE ${table} ADD COLUMN event_key TEXT DEFAULT ''`).run();
      } catch (err) {
        if (!/duplicate column name/i.test(String(err?.message || ''))) throw err;
      }
    }
    const hasSubmissionId = cols.some(c => String(c?.name || '').toLowerCase() === 'submission_id');
    if (!hasSubmissionId) {
      try {
        await db.prepare(`ALTER TABLE ${table} ADD COLUMN submission_id TEXT DEFAULT ''`).run();
      } catch (err) {
        if (!/duplicate column name/i.test(String(err?.message || ''))) throw err;
      }
    }
  }

  await db.batch([
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_scouting_matches_event ON scouting_matches(event_key)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_pit_reports_event ON pit_reports(event_key)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_scouting_matches_event_lower ON scouting_matches(LOWER(event_key), id DESC)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_pit_reports_event_lower ON pit_reports(LOWER(event_key), id DESC)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_team_users_email_lower ON team_users(LOWER(email))`)
  ]);

  const uniqueIndexes = [
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_scouting_matches_unique_pos ON scouting_matches(LOWER(event_key), UPPER(match_num), UPPER(position)) WHERE position IS NOT NULL AND position != ''`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_pit_reports_unique_team ON pit_reports(LOWER(event_key), UPPER(team_num))`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_scouting_matches_submission_id ON scouting_matches(submission_id) WHERE submission_id IS NOT NULL AND submission_id != ''`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_pit_reports_submission_id ON pit_reports(submission_id) WHERE submission_id IS NOT NULL AND submission_id != ''`
  ];
  for (const sql of uniqueIndexes) {
    try {
      await db.prepare(sql).run();
    } catch (err) {
      if (!/UNIQUE constraint failed/i.test(String(err?.message || ''))) throw err;
    }
  }
  await runD1MigrationsIfNeeded(db);
  schemaReady.add(db);
}

function parseEmailList(raw) {
  return (raw || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
}

async function parseJsonBody(request) {
  const cl = Number(request.headers.get('Content-Length') || 0);
  if (Number.isFinite(cl) && cl > MAX_REQUEST_BODY_BYTES) {
    return { body: null, error: jsonErr('Request body exceeds maximum allowed size of 512 KB.', 413) };
  }
  let rawText;
  try {
    rawText = await request.text();
  } catch (_) {
    return { body: null, error: jsonErr('Invalid JSON request body.', 400) };
  }
  if (exceedsMaxBytes(rawText, MAX_REQUEST_BODY_BYTES)) {
    return { body: null, error: jsonErr('Request body exceeds maximum allowed size of 512 KB.', 413) };
  }
  let body;
  try {
    body = JSON.parse(rawText);
  } catch (_) {
    return { body: null, error: jsonErr('Invalid JSON request body.', 400) };
  }
  if (!isPlainObject(body)) {
    return { body: null, error: jsonErr('JSON object body is required.', 400) };
  }
  return { body, error: null };
}

async function requireDbAndAuth(request, env, { ensure = true } = {}) {
  if (!env.DB) return { email: null, error: jsonErr('Database binding (DB) is not configured.', 503) };
  const email = await extractAccessEmail(request, env);
  if (!email) return { email: null, error: jsonErr('Authentication required via Cloudflare Access.', 401) };
  if (ensure) await ensureSchema(env.DB);
  return { email, error: null };
}

function resolveDataJson(body, { required = false, fallbackObj = null } = {}) {
  let dataJson;
  if (body.data_json !== undefined) {
    if (typeof body.data_json !== 'string') {
      return { dataJson: null, error: jsonErr('data_json must be a JSON string representing an object.', 400) };
    }
    if (exceedsMaxBytes(body.data_json)) {
      return { dataJson: null, error: jsonErr('data_json exceeds maximum allowed size of 256 KB.', 413) };
    }
    let parsed;
    try {
      parsed = JSON.parse(body.data_json);
    } catch (_) {
      return { dataJson: null, error: jsonErr('data_json must contain valid JSON.', 400) };
    }
    if (!isPlainObject(parsed)) {
      return { dataJson: null, error: jsonErr('data_json must parse to a JSON object.', 400) };
    }
    dataJson = body.data_json;
  } else if (body.data !== undefined) {
    if (!isPlainObject(body.data)) {
      return { dataJson: null, error: jsonErr('data must be a JSON object.', 400) };
    }
    dataJson = JSON.stringify(body.data);
    if (exceedsMaxBytes(dataJson)) {
      return { dataJson: null, error: jsonErr('data exceeds maximum allowed size of 256 KB.', 413) };
    }
  } else if (required) {
    return { dataJson: null, error: jsonErr('data_json or data object is required.', 400) };
  } else {
    dataJson = JSON.stringify(fallbackObj || {});
    if (exceedsMaxBytes(dataJson)) {
      return { dataJson: null, error: jsonErr('Request data exceeds maximum allowed size of 256 KB.', 413) };
    }
  }
  return { dataJson, error: null };
}

function dataVersionKey(table, eventKey) {
  const ev = String(eventKey || '').trim().toLowerCase();
  return ev ? `data_ver_${table}_${ev}` : `data_ver_${table}_all`;
}

function splitDataVersion(ver) {
  const s = String(ver || '0.0');
  const dot = s.indexOf('.');
  if (dot === -1) return { mut: s, ins: '0' };
  return { mut: s.slice(0, dot) || '0', ins: s.slice(dot + 1) || '0' };
}

async function getDataVersion(db, table, eventKey) {
  try {
    const row = await db.prepare('SELECT value FROM app_settings WHERE key = ?').bind(dataVersionKey(table, eventKey)).first();
    return (row && typeof row.value === 'string' && row.value) ? row.value : '0.0';
  } catch (_) {
    return '0.0';
  }
}

async function bumpDataVersion(db, table, eventKey, kind = 'full') {
  const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const buildNext = async key => {
    if (kind !== 'insert') return `${nonce}.${nonce}`;
    const row = await db.prepare('SELECT value FROM app_settings WHERE key = ?').bind(key).first();
    const { mut } = splitDataVersion(row?.value);
    return `${mut}.${nonce}`;
  };
  const allKey = dataVersionKey(table, '');
  const stmts = [
    db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind(allKey, await buildNext(allKey))
  ];
  if (eventKey && String(eventKey).trim()) {
    const evKey = dataVersionKey(table, eventKey);
    stmts.push(
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind(evKey, await buildNext(evKey))
    );
  }
  await db.batch(stmts);
}

async function deleteOwnedRow(table, url, email, env, label) {
  const id = parsePositiveIntId(url.searchParams.get('id'));
  if (id === null) return jsonErr('Valid positive numeric ?id= parameter is required.', 400);
  const existing = await env.DB.prepare(`SELECT event_key, scout_email FROM ${table} WHERE id = ?`).bind(id).first();
  if (!existing) return jsonErr('Entry not found.', 404);
  const isLead = await isLeadOrAdminEmail(email, env);
  if (!isLead && String(existing.scout_email || '').toLowerCase() !== email) {
    return jsonErr(`You can only delete your own ${label} submissions.`, 403);
  }
  if (await isEventLocked(env.DB, existing.event_key)) {
    return jsonErr(`Event "${existing.event_key}" is archived/locked (read-only).`, 423);
  }
  const info = isLead
    ? await env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id).run()
    : await env.DB.prepare(`DELETE FROM ${table} WHERE id = ? AND LOWER(scout_email) = ?`).bind(id, email).run();
  if (!info.meta?.changes) return jsonErr('Entry not found.', 404);
  await bumpDataVersion(env.DB, table, existing.event_key);
  return jsonOk({ ok: true });
}

async function updateEntryData(table, request, email, env) {
  const isLead = await isLeadOrAdminEmail(email, env);
  const { body, error } = await parseJsonBody(request);
  if (error) return error;
  const id = parsePositiveIntId(body.id);
  if (id === null) return jsonErr('Valid positive numeric id is required.', 400);
  const { dataJson, error: dataErr } = resolveDataJson(body, { required: true });
  if (dataErr) return dataErr;
  const existing = await env.DB.prepare(`SELECT event_key, scout_email FROM ${table} WHERE id = ?`).bind(id).first();
  if (!existing) return jsonErr('Entry not found.', 404);
  if (!isLead && String(existing.scout_email || '').toLowerCase() !== email) {
    return jsonErr('You can only edit your own entries.', 403);
  }
  if (await isEventLocked(env.DB, existing.event_key)) {
    return jsonErr(`Event "${existing.event_key}" is archived/locked (read-only).`, 423);
  }
  const info = isLead
    ? await env.DB.prepare(`UPDATE ${table} SET data_json = ? WHERE id = ?`).bind(dataJson, id).run()
    : await env.DB.prepare(`UPDATE ${table} SET data_json = ? WHERE id = ? AND LOWER(scout_email) = ?`).bind(dataJson, id, email).run();
  if (!info.meta?.changes) return jsonErr('Entry not found.', 404);
  await bumpDataVersion(env.DB, table, existing.event_key);
  return jsonOk({ ok: true });
}

async function insertAuditRow(db, actor, action) {
  await db.batch([
    db.prepare("DELETE FROM audit_log WHERE created_at < datetime('now', '-7 days')"),
    db.prepare('DELETE FROM audit_log WHERE id = (SELECT id FROM audit_log ORDER BY id DESC LIMIT 1) AND actor = ? AND action = ?').bind(actor, action),
    db.prepare('INSERT INTO audit_log (actor, action) VALUES (?, ?)').bind(actor, action),
    db.prepare('DELETE FROM audit_log WHERE id NOT IN (SELECT id FROM audit_log ORDER BY id DESC LIMIT 500)')
  ]);
}

async function getUserRole(email, env) {
  if (!email) return 'guest';
  if (parseEmailList(env.ADMIN_EMAILS).includes(email)) return 'admin';
  const isLeadEnv = parseEmailList(env.LEAD_EMAILS).includes(email);
  if (env.DB) {
    const row = await env.DB.prepare('SELECT role FROM team_users WHERE LOWER(email) = ?').bind(email).first();
    if (row && row.role === 'admin') return 'admin';
    if (isLeadEnv || (row && row.role === 'scouting_lead')) return 'scouting_lead';
  } else if (isLeadEnv) {
    return 'scouting_lead';
  }
  return 'scout';
}

async function isAdminEmail(email, env) {
  return (await getUserRole(email, env)) === 'admin';
}

async function isLeadOrAdminEmail(email, env) {
  return ['admin', 'scouting_lead'].includes(await getUserRole(email, env));
}

async function handleAuth(request, env) {
  if (request.method !== 'GET') return jsonErr('Method not allowed.', 405);
  const auth = await resolveAccessAuth(request, env);
  const email = auth.email;
  const jwt_verification = {
    enabled: auth.mode === 'verified',
    verified: auth.verified,
    mode: auth.mode,
    team_domain_set: auth.teamDomainSet,
    aud_set: auth.audSet,
    ...(auth.reason ? { reason: auth.reason } : {})
  };
  if (!email) {
    return jsonOk({ ok: true, authenticated: false, email: null, name: null, role: 'guest', jwt_verification });
  }
  const admins = parseEmailList(env.ADMIN_EMAILS);
  const leads = parseEmailList(env.LEAD_EMAILS);
  let role = 'scout';
  let name = email.split('@')[0];

  if (env.DB) {
    await ensureSchema(env.DB);
    const row = await env.DB.prepare('SELECT name, role FROM team_users WHERE LOWER(email) = ?').bind(email).first();
    if (row) {
      if (row.name) name = row.name;
      if (VALID_ROLES.includes(row.role)) role = row.role;
      if (admins.includes(email) && row.role !== 'admin') {
        await env.DB.prepare('UPDATE team_users SET role = ? WHERE LOWER(email) = ?').bind('admin', email).run();
      } else if (leads.includes(email) && row.role === 'scout') {
        await env.DB.prepare('UPDATE team_users SET role = ? WHERE LOWER(email) = ?').bind('scouting_lead', email).run();
      }
    } else {
      const initRole = admins.includes(email) ? 'admin' : (leads.includes(email) ? 'scouting_lead' : 'scout');
      await env.DB.prepare('INSERT OR IGNORE INTO team_users (email, name, role) VALUES (?, ?, ?)').bind(email, name, initRole).run();
    }
  }
  if (admins.includes(email)) {
    role = 'admin';
  } else if (leads.includes(email) && role !== 'admin') {
    role = 'scouting_lead';
  }

  return jsonOk({ ok: true, authenticated: true, email, name, role, jwt_verification });
}

function extractUpstreamError(parsed, label, status) {
  const fallback = `${label} API error (HTTP ${status})`;
  if (!parsed || typeof parsed !== 'object') return fallback;
  const candidates = [parsed.error, parsed.Error, parsed.message, parsed.detail];
  for (const c of candidates) {
    if (c === null || c === undefined) continue;
    if (typeof c === 'string') {
      const trimmed = c.trim();
      if (trimmed) {
        return trimmed.toLowerCase().startsWith(label.toLowerCase()) ? trimmed : `${label}: ${trimmed}`;
      }
    } else {
      if (Array.isArray(c) && c.length === 0) continue;
      if (isPlainObject(c) && Object.keys(c).length === 0) continue;
      const serialized = JSON.stringify(c);
      if (serialized && serialized.trim()) return `${label}: ${serialized}`;
    }
  }
  return fallback;
}

async function proxyJsonApi({ apiKey, requireKey = true, missingMsg, url, headers = {}, label, cacheControl, fresh = false, timeoutMs = 10000 }) {
  const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (requireKey && !trimmedKey) return jsonErr(missingMsg, 503, { code: 'MISSING_API_KEY' });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  let text;
  try {
    const fetchOpts = {
      headers: { ...headers, Accept: 'application/json', 'User-Agent': 'FRC806-Scouting-Platform/1.0' },
      redirect: 'manual',
      signal: ctrl.signal
    };
    if (fresh) fetchOpts.cf = { cacheTtl: 0 };
    res = await fetch(url, fetchOpts);
    if (res.status >= 300 && res.status < 400) {
      cancelResponseBody(res);
      return jsonErr(`${label} upstream returned an unexpected redirect (HTTP ${res.status}).`, 502);
    }
    text = await res.text();
  } catch (err) {
    const secs = Math.max(1, Math.round(timeoutMs / 1000));
    const reason = err && err.name === 'AbortError' ? `timed out after ${secs}s` : (err?.message || 'network error');
    return jsonErr(`${label} upstream request failed (${reason}).`, 502);
  } finally {
    clearTimeout(timer);
  }
  const safeErrStatus = s => (s < 200 || s === 204 || s === 205 || s === 304 || s > 599 ? 502 : s);
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (_) {
    return jsonErr(`${label} returned a non-JSON response (HTTP ${res.status}).`, res.ok ? 502 : safeErrStatus(res.status));
  }
  if (!res.ok) {
    const errMsg = extractUpstreamError(parsed, label, res.status);
    return jsonErr(errMsg, safeErrStatus(res.status));
  }
  return jsonOk(parsed, 200, { 'Cache-Control': cacheControl });
}

const ALLOWED_TBA_ENDPOINTS = new Set([
  '',
  'matches',
  'matches/simple',
  'alliances',
  'teams/simple',
  'oprs',
  'coprs',
  'rankings'
]);

async function handleTba(url, env) {
  const rawEvent = url.searchParams.get('event');
  if (!rawEvent) return jsonErr('Missing ?event= parameter.', 400);
  const event = rawEvent.trim().toLowerCase();
  if (!validateEventKey(event)) return jsonErr('Invalid TBA event key format.', 400);
  const rawEndpoint = url.searchParams.get('endpoint');
  let endpoint = '';
  if (rawEndpoint !== null && rawEndpoint !== '') {
    if (/[\x00-\x1f\x7f]/.test(rawEndpoint) || rawEndpoint !== rawEndpoint.trim() || rawEndpoint.includes('//')) {
      return jsonErr('Invalid TBA endpoint parameter.', 400);
    }
    endpoint = rawEndpoint.startsWith('/') ? rawEndpoint.slice(1) : rawEndpoint;
    if (!endpoint || endpoint.endsWith('/') || !/^[a-zA-Z0-9_/-]+$/.test(endpoint)) {
      return jsonErr('Invalid TBA endpoint parameter.', 400);
    }
  }
  if (!ALLOWED_TBA_ENDPOINTS.has(endpoint)) {
    return jsonErr('Invalid TBA endpoint parameter.', 400);
  }
  const path = endpoint ? `/event/${encodeURIComponent(event)}/${endpoint}` : `/event/${encodeURIComponent(event)}`;
  const fresh = url.searchParams.has('test') || url.searchParams.has('fresh');
  const apiKey = typeof env.TBA_API_KEY === 'string' ? env.TBA_API_KEY.trim() : '';
  return proxyJsonApi({
    apiKey,
    missingMsg: 'TBA_API_KEY environment variable is not configured in Cloudflare Pages.',
    url: `https://www.thebluealliance.com/api/v3${path}`,
    headers: { 'X-TBA-Auth-Key': apiKey },
    label: 'TBA',
    cacheControl: fresh ? 'no-store' : 'private, max-age=30',
    fresh
  });
}

async function handleNexus(url, env) {
  const rawEvent = url.searchParams.get('event');
  if (!rawEvent) return jsonErr('Missing ?event= parameter.', 400);
  const event = rawEvent.trim().toLowerCase();
  if (!validateEventKey(event)) return jsonErr('Invalid Nexus event key format.', 400);
  const fresh = url.searchParams.has('test') || url.searchParams.has('fresh');
  const apiKey = typeof env.NEXUS_API_KEY === 'string' ? env.NEXUS_API_KEY.trim() : '';
  return proxyJsonApi({
    apiKey,
    missingMsg: 'NEXUS_API_KEY environment variable is not configured in Cloudflare Pages.',
    url: `https://frc.nexus/api/v1/event/${encodeURIComponent(event)}`,
    headers: { 'Nexus-Api-Key': apiKey },
    label: 'FRC Nexus',
    cacheControl: 'no-store',
    fresh
  });
}

let _statboticsDownUntil = 0;

async function handleStatbotics(url) {
  const rawEvent = url.searchParams.get('event');
  const rawEndpoint = url.searchParams.get('endpoint');
  const endpoint = rawEndpoint === null || rawEndpoint === '' ? 'team_events' : rawEndpoint;
  if (!rawEvent) return jsonErr('Missing ?event= parameter.', 400);
  const event = rawEvent.trim().toLowerCase();
  if (!validateEventKey(event)) return jsonErr('Invalid Statbotics event key format.', 400);
  if (!['team_events', 'matches'].includes(endpoint)) return jsonErr('Invalid Statbotics endpoint.', 400);
  const fresh = url.searchParams.has('test') || url.searchParams.has('fresh');
  if (!fresh && Date.now() < _statboticsDownUntil) {
    return jsonErr('Statbotics temporarily unavailable (cooling down after recent failure).', 502);
  }
  const sbUrl = endpoint === 'matches'
    ? `https://api.statbotics.io/v3/matches?event=${encodeURIComponent(event)}&limit=1000`
    : `https://api.statbotics.io/v3/team_events?event=${encodeURIComponent(event)}&limit=1000`;
  const resp = await proxyJsonApi({
    requireKey: false,
    url: sbUrl,
    label: 'Statbotics',
    cacheControl: fresh ? 'no-store' : 'private, max-age=60',
    fresh,
    timeoutMs: 3000
  });
  if (resp.ok || resp.status < 500) {
    _statboticsDownUntil = 0;
  } else {
    _statboticsDownUntil = Date.now() + 60000;
  }
  return resp;
}

async function getLockedEventsList(db) {
  const row = await db.prepare("SELECT value FROM app_settings WHERE key = 'locked_events'").first();
  if (!row || row.value === null || row.value === undefined || row.value === '') return [];
  const list = parseJsonColumn(row.value, 'app_settings.locked_events', 'array');
  for (let i = 0; i < list.length; i++) {
    if (typeof list[i] !== 'string' || !list[i].trim()) {
      throw new Error(`Corrupted data in app_settings.locked_events[${i}]: expected non-empty string.`);
    }
  }
  return list;
}

async function isEventLocked(db, eventKey) {
  if (!db || !eventKey) return false;
  const list = await getLockedEventsList(db);
  const target = String(eventKey).toLowerCase();
  return list.some(k => k.toLowerCase() === target);
}

const SUBMISSION_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;
const tbaMatchesWorkerCache = new Map();
const TBA_WORKER_CACHE_TTL_MS = 60 * 1000;

function normalizeTeamNumWorker(val) {
  return String(val || '').trim().replace(/^frc/i, '');
}

function normalizeMatchLabelWorker(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!s) return '';
  if (/^\d+$/.test(s)) return `Q${parseInt(s, 10)}`;
  let m = s.match(/^(?:QM|Q)0*(\d+)$/);
  if (m) return `Q${parseInt(m[1], 10)}`;
  m = s.match(/^PR0*(\d+)$/);
  if (m) return `PR${parseInt(m[1], 10)}`;
  m = s.match(/^P0*(\d+)$/);
  if (m) return `SF${parseInt(m[1], 10)}-1`;
  m = s.match(/^F0*1-0*(\d+)$/);
  if (m) return `F${parseInt(m[1], 10)}`;
  m = s.match(/^F0*(\d+)$/);
  if (m) return `F${parseInt(m[1], 10)}`;
  m = s.match(/^(EF|QF|SF|F)0*(\d+)-0*(\d+)$/);
  if (m) return `${m[1]}${parseInt(m[2], 10)}-${parseInt(m[3], 10)}`;
  return s;
}

function buildTbaPositionMap(matches) {
  const map = new Map();
  if (!Array.isArray(matches)) return map;
  for (const m of matches) {
    if (!m || typeof m !== 'object') continue;
    const comp = String(m.comp_level || '').toLowerCase();
    const num = Number(m.match_number);
    const setNum = Number(m.set_number);
    let label = '';
    if (comp === 'qm' && Number.isFinite(num)) label = `Q${num}`;
    else if (comp === 'sf' && Number.isFinite(setNum) && Number.isFinite(num)) label = `SF${setNum}-${num}`;
    else if (comp === 'qf' && Number.isFinite(setNum) && Number.isFinite(num)) label = `QF${setNum}-${num}`;
    else if (comp === 'f' && Number.isFinite(num)) label = `F${num}`;
    if (!label) continue;
    const posMap = {};
    for (const [allianceKey, prefix] of [['red', 'RED'], ['blue', 'BLUE']]) {
      const keys = m.alliances?.[allianceKey]?.team_keys;
      if (!Array.isArray(keys)) continue;
      for (let i = 0; i < 3; i++) {
        const t = normalizeTeamNumWorker(keys[i]);
        if (t) posMap[`${prefix} ${i + 1}`] = t;
      }
    }
    if (Object.keys(posMap).length) map.set(label, posMap);
  }
  return map;
}

async function getTbaPositionMapCached(eventKey, env) {
  const apiKey = typeof env.TBA_API_KEY === 'string' ? env.TBA_API_KEY.trim() : '';
  if (!apiKey || !eventKey) return null;
  const key = String(eventKey).trim().toLowerCase();
  const cached = tbaMatchesWorkerCache.get(key);
  if (cached && (Date.now() - cached.ts) < TBA_WORKER_CACHE_TTL_MS) {
    return cached.map;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(`https://www.thebluealliance.com/api/v3/event/${encodeURIComponent(key)}/matches/simple`, {
      headers: {
        'X-TBA-Auth-Key': apiKey,
        Accept: 'application/json',
        'User-Agent': 'FRC806-Scouting-Platform/1.0'
      },
      redirect: 'manual',
      signal: ctrl.signal
    });
    if (!res.ok) {
      cancelResponseBody(res);
      return null;
    }
    const data = await res.json();
    if (!Array.isArray(data)) return null;
    const map = buildTbaPositionMap(data);
    tbaMatchesWorkerCache.set(key, { ts: Date.now(), map });
    if (tbaMatchesWorkerCache.size > 16) {
      const oldestKey = tbaMatchesWorkerCache.keys().next().value;
      if (oldestKey !== undefined) tbaMatchesWorkerCache.delete(oldestKey);
    }
    return map;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function validateMatchAssignmentWithTBA(eventKey, matchNum, position, teamNum, env) {
  const normMatch = normalizeMatchLabelWorker(matchNum);
  if (!normMatch || normMatch.startsWith('PR')) return null;
  const normPos = String(position || '').trim().toUpperCase();
  if (!normPos) return null;
  const map = await getTbaPositionMapCached(eventKey, env);
  if (!map) return null;
  const posMap = map.get(normMatch);
  if (!posMap) return null;
  const expected = posMap[normPos];
  if (!expected) return null;
  const actual = normalizeTeamNumWorker(teamNum);
  if (actual !== expected) {
    return `Match/position/team mismatch: for ${matchNum} (${position}) at ${eventKey}, TBA lists Team ${expected}, not Team ${actual}.`;
  }
  return null;
}

function computeWeakEtag(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `W/"${str.length}-${(h >>> 0).toString(16)}"`;
}

async function handleEntryCollection(request, url, env, config) {
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(request.method)) {
    return jsonErr('Method not allowed.', 405);
  }
  const { email, error: authErr } = await requireDbAndAuth(request, env);
  if (authErr) return authErr;

  if (request.method === 'GET') {
    const ev = (url.searchParams.get('event') || '').trim();
    if (ev && !validateEventKey(ev)) return jsonErr('Invalid event_key format.', 400);
    const ver = await getDataVersion(env.DB, config.table, ev);
    const { mut: mutVer } = splitDataVersion(ver);
    const etag = `W/"v-${ver}"`;
    const normEtag = etag.replace(/^W\//i, '');
    const ifNoneMatch = (request.headers.get('If-None-Match') || '').trim();
    const etagMatched = ifNoneMatch && ifNoneMatch.split(',').some(tok => {
      const t = tok.trim();
      return t === '*' || t.replace(/^W\//i, '') === normEtag;
    });
    if (etagMatched) {
      return new Response(null, { status: 304, headers: { ...SECURITY_HEADERS, 'ETag': etag, 'X-Data-Mut': mutVer, 'Cache-Control': 'private, no-cache' } });
    }
    const rawSinceId = url.searchParams.get('since_id');
    const rawSinceMut = (url.searchParams.get('since_mut') || '').trim();
    const sinceId = rawSinceId !== null && rawSinceId !== '' ? parsePositiveIntId(rawSinceId) : null;
    const isIncremental = Boolean(sinceId !== null && rawSinceMut && rawSinceMut === mutVer);
    const stmt = isIncremental
      ? (ev
        ? env.DB.prepare(config.selectSql + ' WHERE LOWER(t.event_key) = LOWER(?) AND t.id > ? ORDER BY t.id DESC').bind(ev, sinceId)
        : env.DB.prepare(config.selectSql + ' WHERE t.id > ? ORDER BY t.id DESC').bind(sinceId))
      : (ev
        ? env.DB.prepare(config.selectSql + ' WHERE LOWER(t.event_key) = LOWER(?) ORDER BY t.id DESC').bind(ev)
        : env.DB.prepare(config.selectSql + ' ORDER BY t.id DESC'));
    const { results } = await stmt.all();
    const payloadStr = JSON.stringify({ ok: true, incremental: isIncremental, mut: mutVer, results: results || [] });
    return new Response(payloadStr, {
      status: 200,
      headers: { ...SECURITY_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'private, no-cache', 'ETag': etag, 'X-Data-Mut': mutVer }
    });
  }
  if (request.method === 'POST') {
    const { body, error } = await parseJsonBody(request);
    if (error) return error;
    const rawEvent = body.event_key !== undefined && body.event_key !== '' ? body.event_key : body.event;
    if (rawEvent !== undefined && rawEvent !== null && typeof rawEvent !== 'string') {
      return jsonErr('event_key must be a string.', 400);
    }
    const eventKey = rawEvent === undefined || rawEvent === null ? '' : rawEvent.trim();
    if (!eventKey) return jsonErr('event_key is required.', 400);
    if (!validateEventKey(eventKey)) return jsonErr('Invalid event_key format.', 400);

    const rawSubId = body.submission_id;
    if (rawSubId !== undefined && rawSubId !== null && typeof rawSubId !== 'string') {
      return jsonErr('submission_id must be a string.', 400);
    }
    const submissionId = rawSubId ? rawSubId.trim() : '';
    if (submissionId && !SUBMISSION_ID_RE.test(submissionId)) {
      return jsonErr('Invalid submission_id format.', 400);
    }

    const rawTeam = body.team_num !== undefined && body.team_num !== '' ? body.team_num : body.team;
    if (rawTeam !== undefined && rawTeam !== null && typeof rawTeam !== 'string' && (typeof rawTeam !== 'number' || !Number.isFinite(rawTeam))) {
      return jsonErr('team_num must be a string or finite number.', 400);
    }
    const teamNum = rawTeam === undefined || rawTeam === null ? '' : normalizeTeamNumWorker(rawTeam);
    if (teamNum && (teamNum.length > 16 || /[\x00-\x1f\x7f]/.test(teamNum) || !/^[1-9]\d{0,5}[A-Za-z]?$/.test(teamNum))) {
      return jsonErr('Invalid team_num format.', 400);
    }

    const isSameOwnerAndEvent = row =>
      row &&
      String(row.scout_email || '').toLowerCase() === email &&
      String(row.event_key || '').toLowerCase() === eventKey.toLowerCase();

    if (submissionId) {
      const existingById = await env.DB.prepare(
        `SELECT id, submission_id, scout_email, event_key FROM ${config.table} WHERE submission_id = ?`
      ).bind(submissionId).first();
      if (existingById) {
        if (isSameOwnerAndEvent(existingById)) {
          return jsonOk({ ok: true, id: existingById.id, submission_id: submissionId, duplicate_retry: true, message: 'Already received.' }, 200);
        }
        return jsonErr('submission_id already used by another submission.', 409);
      }
    }

    if (await isEventLocked(env.DB, eventKey)) {
      return jsonErr(`Event "${eventKey}" is archived/locked (read-only).`, 423);
    }
    const { dataJson, error: dataErr } = resolveDataJson(body, { fallbackObj: body });
    if (dataErr) return dataErr;

    if (config.table === 'scouting_matches') {
      const rawMatch = body.match_num !== undefined && body.match_num !== '' ? body.match_num : body.match;
      if (rawMatch !== undefined && rawMatch !== null && typeof rawMatch !== 'string' && (typeof rawMatch !== 'number' || !Number.isFinite(rawMatch))) {
        return jsonErr('match_num must be a string or finite number.', 400);
      }
      const rawMatchStr = rawMatch === undefined || rawMatch === null ? '' : String(rawMatch).trim();
      const matchNum = normalizeMatchLabelWorker(rawMatchStr);
      if (matchNum && (matchNum.length > 32 || /[\x00-\x1f\x7f]/.test(matchNum) || /^Q0+$/i.test(matchNum))) {
        return jsonErr('Invalid match_num format.', 400);
      }
      if (body.position !== undefined && body.position !== null && typeof body.position !== 'string') {
        return jsonErr('position must be a string.', 400);
      }
      const rawPos = body.position === undefined || body.position === null ? '' : body.position.replace(/\s+/g, ' ').trim();
      if (!matchNum || !teamNum || !rawPos) return jsonErr('match_num, team_num, and position are required.', 400);
      const posMatch = rawPos.match(/^(red|blue)\s*([1-3])$/i);
      if (!posMatch) return jsonErr('position must be Red 1-3 or Blue 1-3.', 400);
      const position = `${posMatch[1][0].toUpperCase()}${posMatch[1].slice(1).toLowerCase()} ${posMatch[2]}`;
      const tbaMismatchErr = await validateMatchAssignmentWithTBA(eventKey, matchNum, position, teamNum, env);
      if (tbaMismatchErr) return jsonErr(tbaMismatchErr, 400);
      const normMatch = normalizeMatchLabelWorker(matchNum);
      const posRowsRes = await env.DB.prepare(
        'SELECT id, match_num FROM scouting_matches WHERE LOWER(event_key) = LOWER(?) AND UPPER(position) = UPPER(?)'
      ).bind(eventKey, position).all();
      const posRows = Array.isArray(posRowsRes?.results) ? posRowsRes.results : [];
      const dup = posRows.find(r =>
        String(r.match_num || '').toUpperCase() === matchNum.toUpperCase() ||
        (normMatch && normalizeMatchLabelWorker(r.match_num) === normMatch)
      );
      if (dup) return jsonErr(`Duplicate blocked: ${matchNum} (${position}) has already been scouted for ${eventKey}.`, 409);
      let info;
      try {
        info = await env.DB.prepare(
          'INSERT INTO scouting_matches (event_key, match_num, team_num, position, scout_email, submission_id, data_json) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).bind(eventKey, matchNum, teamNum, position, email, submissionId, dataJson).run();
      } catch (err) {
        if (/UNIQUE constraint failed/i.test(String(err?.message || ''))) {
          if (submissionId) {
            const raceRow = await env.DB.prepare('SELECT id, scout_email, event_key FROM scouting_matches WHERE submission_id = ?').bind(submissionId).first();
            if (raceRow) {
              if (isSameOwnerAndEvent(raceRow)) {
                return jsonOk({ ok: true, id: raceRow.id, submission_id: submissionId, duplicate_retry: true, message: 'Already received.' }, 200);
              }
              return jsonErr('submission_id already used by another submission.', 409);
            }
          }
          return jsonErr(`Duplicate blocked: ${matchNum} (${position}) has already been scouted for ${eventKey}.`, 409);
        }
        throw err;
      }
      await bumpDataVersion(env.DB, 'scouting_matches', eventKey, 'insert');
      return jsonOk({ ok: true, id: info.meta?.last_row_id || null, submission_id: submissionId || undefined }, 201);
    }

    if (!teamNum) return jsonErr('team_num is required.', 400);
    const dup = await env.DB.prepare(
      'SELECT id FROM pit_reports WHERE LOWER(event_key) = LOWER(?) AND UPPER(team_num) = UPPER(?)'
    ).bind(eventKey, teamNum).first();
    if (dup) return jsonErr(`Duplicate blocked: Team ${teamNum} already has a pit report for ${eventKey}.`, 409);
    let info;
    try {
      info = await env.DB.prepare(
        'INSERT INTO pit_reports (event_key, team_num, scout_email, submission_id, data_json) VALUES (?, ?, ?, ?, ?)'
      ).bind(eventKey, teamNum, email, submissionId, dataJson).run();
    } catch (err) {
      if (/UNIQUE constraint failed/i.test(String(err?.message || ''))) {
        if (submissionId) {
          const raceRow = await env.DB.prepare('SELECT id, scout_email, event_key FROM pit_reports WHERE submission_id = ?').bind(submissionId).first();
          if (raceRow) {
            if (isSameOwnerAndEvent(raceRow)) {
              return jsonOk({ ok: true, id: raceRow.id, submission_id: submissionId, duplicate_retry: true, message: 'Already received.' }, 200);
            }
            return jsonErr('submission_id already used by another submission.', 409);
          }
        }
        return jsonErr(`Duplicate blocked: Team ${teamNum} already has a pit report for ${eventKey}.`, 409);
      }
      throw err;
    }
    await bumpDataVersion(env.DB, 'pit_reports', eventKey, 'insert');
    return jsonOk({ ok: true, id: info.meta?.last_row_id || null, submission_id: submissionId || undefined }, 201);
  }
  if (request.method === 'PUT') return updateEntryData(config.table, request, email, env);
  return deleteOwnedRow(config.table, url, email, env, config.label);
}

const SCOUT_COLLECTION_CFG = {
  table: 'scouting_matches',
  label: 'scouting',
  selectSql: "SELECT t.id, t.event_key, t.match_num, t.team_num, t.position, t.scout_email, t.submission_id, COALESCE(NULLIF(u.name, ''), t.scout_email) AS scout_name, t.data_json, t.created_at FROM scouting_matches t LEFT JOIN team_users u ON LOWER(t.scout_email) = LOWER(u.email)"
};

const PIT_COLLECTION_CFG = {
  table: 'pit_reports',
  label: 'pit',
  selectSql: "SELECT t.id, t.event_key, t.team_num, t.scout_email, t.submission_id, COALESCE(NULLIF(u.name, ''), t.scout_email) AS scout_name, t.data_json, t.created_at FROM pit_reports t LEFT JOIN team_users u ON LOWER(t.scout_email) = LOWER(u.email)"
};

async function handleSchedule(request, env) {
  if (!['GET', 'POST'].includes(request.method)) {
    return jsonErr('Method not allowed.', 405);
  }
  const { email, error: authErr } = await requireDbAndAuth(request, env);
  if (authErr) return authErr;
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, time_slot, red1, red2, red3, blue1, blue2, blue3 FROM scout_schedule ORDER BY id ASC').all();
    return jsonOk({ ok: true, results: results || [] });
  }
  if (request.method === 'POST') {
    if (!(await isLeadOrAdminEmail(email, env))) {
      return jsonErr('Scouting Lead or Admin access required to publish schedules.', 403);
    }
    const { body, error } = await parseJsonBody(request);
    if (error) return error;
    if (!Array.isArray(body.rows)) return jsonErr('rows must be an array.', 400);
    if (body.rows.length > 500) return jsonErr('rows exceeds maximum allowed count of 500.', 400);
    const schedFields = ['time_slot', 'red1', 'red2', 'red3', 'blue1', 'blue2', 'blue3'];
    for (let i = 0; i < body.rows.length; i++) {
      const r = body.rows[i];
      if (!isPlainObject(r)) {
        return jsonErr(`rows[${i}] must be a plain object.`, 400);
      }
      for (const field of schedFields) {
        if (r[field] !== undefined && r[field] !== null && typeof r[field] !== 'string') {
          return jsonErr(`rows[${i}].${field} must be a string.`, 400);
        }
        if (typeof r[field] === 'string' && r[field].length > 120) {
          return jsonErr(`rows[${i}].${field} exceeds maximum length of 120 characters.`, 400);
        }
      }
    }
    const stmts = [env.DB.prepare('DELETE FROM scout_schedule')];
    for (const r of body.rows) {
      stmts.push(
        env.DB.prepare('INSERT INTO scout_schedule (time_slot, red1, red2, red3, blue1, blue2, blue3) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .bind(
            r.time_slot || '',
            r.red1 || '',
            r.red2 || '',
            r.red3 || '',
            r.blue1 || '',
            r.blue2 || '',
            r.blue3 || ''
          )
      );
    }
    await env.DB.batch(stmts);
    return jsonOk({ ok: true, count: body.rows.length });
  }
}

async function handleUsers(request, url, env) {
  if (!['GET', 'POST', 'DELETE'].includes(request.method)) {
    return jsonErr('Method not allowed.', 405);
  }
  const { email: caller, error: authErr } = await requireDbAndAuth(request, env);
  if (authErr) return authErr;

  if (request.method === 'GET') {
    if (!(await isLeadOrAdminEmail(caller, env))) return jsonErr('Scouting Lead or Admin access required.', 403);
    const { results } = await env.DB.prepare('SELECT email, name, role FROM team_users ORDER BY email ASC').all();
    return jsonOk({ ok: true, users: results || [] });
  }
  if (!(await isAdminEmail(caller, env))) return jsonErr('Admin access required.', 403);
  if (request.method === 'POST') {
    const { body, error } = await parseJsonBody(request);
    if (error) return error;
    if (body.users !== undefined) {
      if (!Array.isArray(body.users)) return jsonErr('users must be an array.', 400);
      if (body.users.length > 500) return jsonErr('users exceeds maximum allowed count of 500.', 400);
      const { results: existingRows } = await env.DB.prepare('SELECT email, role FROM team_users').all();
      const existingRoleMap = new Map(
        (existingRows || []).map(r => [String(r.email || '').toLowerCase().trim(), r.role])
      );
      const envAdmins = new Set(parseEmailList(env.ADMIN_EMAILS));
      const envLeads = new Set(parseEmailList(env.LEAD_EMAILS));
      const upserts = new Map();
      let skipped = 0;
      for (const u of body.users) {
        if (!isPlainObject(u)) { skipped++; continue; }
        const email = typeof u.email === 'string' ? u.email.toLowerCase().trim() : '';
        if (!EMAIL_RE.test(email) || email.length > 254) { skipped++; continue; }
        if (u.name !== undefined && u.name !== null && typeof u.name !== 'string') { skipped++; continue; }
        if (u.role !== undefined && !VALID_ROLES.includes(u.role)) { skipped++; continue; }
        const fallbackRole = existingRoleMap.get(email) || (envAdmins.has(email) ? 'admin' : (envLeads.has(email) ? 'scouting_lead' : 'scout'));
        const role = u.role === undefined ? fallbackRole : u.role;
        const name = (typeof u.name === 'string' ? truncateCodePoints(u.name.trim(), 120) : '') || email.split('@')[0];
        if (email === caller && role !== 'admin') {
          return jsonErr('You cannot demote yourself from Admin.', 400);
        }
        upserts.set(email, { email, name, role });
      }
      const stmts = [];
      for (const u of upserts.values()) {
        stmts.push(env.DB.prepare('DELETE FROM team_users WHERE LOWER(email) = ?').bind(u.email));
        stmts.push(env.DB.prepare('INSERT INTO team_users (email, name, role) VALUES (?, ?, ?)').bind(u.email, u.name, u.role));
      }
      if (stmts.length) await env.DB.batch(stmts);
      return jsonOk({ ok: true, count: upserts.size, skipped });
    }
    const email = typeof body.email === 'string' ? body.email.toLowerCase().trim() : '';
    if (!EMAIL_RE.test(email) || email.length > 254) return jsonErr('Valid email is required.', 400);
    if (body.name !== undefined && body.name !== null && typeof body.name !== 'string') {
      return jsonErr('name must be a string.', 400);
    }
    if (typeof body.name === 'string' && body.name.length > 120) {
      return jsonErr('name exceeds maximum length of 120 characters.', 400);
    }
    if (body.role !== undefined && !VALID_ROLES.includes(body.role)) {
      return jsonErr(`Invalid role "${String(body.role)}". Expected one of: ${VALID_ROLES.join(', ')}.`, 400);
    }
    let role = body.role;
    if (role === undefined) {
      const existing = await env.DB.prepare('SELECT role FROM team_users WHERE LOWER(email) = ?').bind(email).first();
      if (existing?.role) {
        role = existing.role;
      } else if (parseEmailList(env.ADMIN_EMAILS).includes(email)) {
        role = 'admin';
      } else if (parseEmailList(env.LEAD_EMAILS).includes(email)) {
        role = 'scouting_lead';
      } else {
        role = 'scout';
      }
    }
    const name = (typeof body.name === 'string' ? body.name.trim() : '') || email.split('@')[0];
    if (email === caller && role !== 'admin') {
      return jsonErr('You cannot demote yourself from Admin.', 400);
    }
    await env.DB.batch([
      env.DB.prepare('DELETE FROM team_users WHERE LOWER(email) = ?').bind(email),
      env.DB.prepare('INSERT INTO team_users (email, name, role) VALUES (?, ?, ?)').bind(email, name, role)
    ]);
    return jsonOk({ ok: true, user: { email, name, role } });
  }
  if (request.method === 'DELETE') {
    const target = (url.searchParams.get('email') || '').toLowerCase().trim();
    if (!target) return jsonErr('Missing ?email= parameter.', 400);
    if (target === caller) return jsonErr('You cannot delete your own Admin account.', 400);
    const info = await env.DB.prepare('DELETE FROM team_users WHERE LOWER(email) = ?').bind(target).run();
    if (!info.meta?.changes) return jsonErr('User not found.', 404);
    return jsonOk({ ok: true });
  }
}

async function handleAudit(request, env) {
  if (!['GET', 'POST', 'DELETE'].includes(request.method)) {
    return jsonErr('Method not allowed.', 405);
  }
  const { email: caller, error: authErr } = await requireDbAndAuth(request, env);
  if (authErr) return authErr;
  if (request.method === 'GET') {
    if (!(await isAdminEmail(caller, env))) return jsonErr('Admin access required.', 403);
    await env.DB.prepare("DELETE FROM audit_log WHERE created_at < datetime('now', '-7 days')").run();
    const { results } = await env.DB.prepare('SELECT id, actor, action, created_at FROM audit_log ORDER BY id DESC LIMIT 500').all();
    return jsonOk({ ok: true, results: results || [] });
  }
  if (request.method === 'POST') {
    if (!(await isLeadOrAdminEmail(caller, env))) return jsonErr('Scouting Lead or Admin access required.', 403);
    const { body, error } = await parseJsonBody(request);
    if (error) return error;
    if (typeof body.action !== 'string') return jsonErr('action must be a non-empty string.', 400);
    const action = truncateCodePoints(body.action.trim(), MAX_AUDIT_ACTION_LEN);
    if (!action) return jsonErr('action is required.', 400);
    await insertAuditRow(env.DB, caller, action);
    return jsonOk({ ok: true }, 201);
  }
  if (request.method === 'DELETE') {
    if (!(await isAdminEmail(caller, env))) return jsonErr('Admin access required.', 403);
    await env.DB.prepare('DELETE FROM audit_log').run();
    return jsonOk({ ok: true });
  }
}

async function handleSettings(request, env) {
  if (!['GET', 'POST'].includes(request.method)) {
    return jsonErr('Method not allowed.', 405);
  }
  const { email, error: authErr } = await requireDbAndAuth(request, env);
  if (authErr) return authErr;
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT key, value FROM app_settings').all();
    const map = {};
    (results || []).forEach(r => { map[r.key] = r.value; });
    const events = map.events ? parseJsonColumn(map.events, 'app_settings.events', 'array') : [];
    const scoutingMetrics = map.scouting_metrics
      ? parseJsonColumn(map.scouting_metrics, 'app_settings.scouting_metrics', 'array')
      : null;
    const leaderboardCols = map.leaderboard_cols
      ? parseJsonColumn(map.leaderboard_cols, 'app_settings.leaderboard_cols', 'array')
      : null;
    const lockedEvents = map.locked_events
      ? parseJsonColumn(map.locked_events, 'app_settings.locked_events', 'array')
      : [];
    const seasonConfigs = map.season_configs
      ? parseJsonColumn(map.season_configs, 'app_settings.season_configs', 'object')
      : null;
    const globalTuning = map.global_tuning
      ? parseJsonColumn(map.global_tuning, 'app_settings.global_tuning', 'object')
      : null;
    const rawFormVer = parseInt(map.form_version || '1', 10);
    const formVersion = Number.isFinite(rawFormVer) && rawFormVer >= 1 ? rawFormVer : 1;
    return jsonOk({
      ok: true,
      active_event: map.active_event || '',
      events,
      theme_color: map.theme_color || '',
      theme_mode: map.theme_mode || '',
      scouting_metrics: scoutingMetrics,
      scouting_metrics_updated_at: map.scouting_metrics_updated_at || '',
      form_version: formVersion,
      leaderboard_cols: leaderboardCols,
      locked_events: lockedEvents,
      active_season: map.active_season || null,
      season_configs: seasonConfigs,
      global_tuning: globalTuning
    });
  }
  if (request.method === 'POST') {
    const { body, error } = await parseJsonBody(request);
    if (error) return error;
    const hasLeadFields = body.leaderboard_cols !== undefined || body.scouting_metrics !== undefined;
    const hasAdminFields = body.active_event !== undefined || body.events !== undefined || body.theme_color !== undefined || body.theme_mode !== undefined || body.locked_events !== undefined || body.active_season !== undefined || body.season_configs !== undefined || body.global_tuning !== undefined;
    if (hasLeadFields && !hasAdminFields) {
      if (!(await isLeadOrAdminEmail(email, env))) {
        return jsonErr('Scouting Lead or Admin access required to update form or leaderboard settings.', 403);
      }
    } else if (!(await isAdminEmail(email, env))) {
      return jsonErr('Admin access required to update settings.', 403);
    }

    const stmts = [];
    if (body.active_event !== undefined) {
      if (typeof body.active_event !== 'string') return jsonErr('active_event must be a string.', 400);
      const activeEvent = body.active_event.trim();
      if (activeEvent && !validateEventKey(activeEvent)) {
        return jsonErr('Invalid active_event key format.', 400);
      }
      stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('active_event', activeEvent));
    }
    if (body.events !== undefined) {
      if (!Array.isArray(body.events)) return jsonErr('events must be an array.', 400);
      const cleanEvents = [];
      for (let i = 0; i < body.events.length; i++) {
        const item = body.events[i];
        if (typeof item === 'string') {
          const k = item.trim();
          if (!validateEventKey(k)) return jsonErr(`events[${i}] is not a valid event key.`, 400);
          cleanEvents.push(k);
        } else if (isPlainObject(item)) {
          const k = typeof item.key === 'string' ? item.key.trim() : '';
          if (!validateEventKey(k)) return jsonErr(`events[${i}].key is not a valid event key.`, 400);
          if (item.label !== undefined && typeof item.label !== 'string') {
            return jsonErr(`events[${i}].label must be a string.`, 400);
          }
          cleanEvents.push({ key: k, label: item.label !== undefined ? item.label : k });
        } else {
          return jsonErr(`events[${i}] must be a valid event key string or object.`, 400);
        }
      }
      const evJson = JSON.stringify(cleanEvents);
      if (exceedsMaxBytes(evJson)) return jsonErr('events exceeds maximum allowed size of 256 KB.', 413);
      stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('events', evJson));
    }
    if (body.theme_color !== undefined) {
      if (typeof body.theme_color !== 'string' || !HEX_COLOR_RE.test(body.theme_color.trim())) {
        return jsonErr('theme_color must be a valid hex color (#rgb or #rrggbb).', 400);
      }
      stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('theme_color', body.theme_color.trim()));
    }
    if (body.theme_mode !== undefined) {
      if (body.theme_mode !== 'dark' && body.theme_mode !== 'light') {
        return jsonErr('theme_mode must be "dark" or "light".', 400);
      }
      stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('theme_mode', body.theme_mode));
    }
    const containsForbiddenKey = (val, depth = 0) => {
      if (val === null || typeof val !== 'object') return false;
      if (depth > 16) return true;
      if (Array.isArray(val)) return val.some(item => containsForbiddenKey(item, depth + 1));
      for (const k of Object.keys(val)) {
        if (FORBIDDEN_KEYS.has(k)) return true;
        if (containsForbiddenKey(val[k], depth + 1)) return true;
      }
      return false;
    };
    let nextFormVersion = null;
    if (body.scouting_metrics !== undefined) {
      if (!Array.isArray(body.scouting_metrics)) return jsonErr('scouting_metrics must be an array.', 400);
      if (containsForbiddenKey(body.scouting_metrics)) return jsonErr('Forbidden or overly nested key detected in scouting_metrics.', 400);
      for (let i = 0; i < body.scouting_metrics.length; i++) {
        const m = body.scouting_metrics[i];
        if (!isPlainObject(m) || typeof m.name !== 'string' || !m.name.trim() || !['match', 'pit'].includes(m.target) || typeof m.type !== 'string' || !m.type.trim()) {
          return jsonErr(`scouting_metrics[${i}] must be an object with non-empty name, target ("match"|"pit"), and type.`, 400);
        }
      }
      const metricsJson = JSON.stringify(body.scouting_metrics);
      if (exceedsMaxBytes(metricsJson)) return jsonErr('scouting_metrics exceeds maximum allowed size of 256 KB.', 413);
      const verRow = await env.DB.prepare('SELECT value FROM app_settings WHERE key = ?').bind('form_version').first();
      const curVer = parseInt(verRow?.value || '1', 10);
      nextFormVersion = (Number.isFinite(curVer) && curVer >= 1 ? curVer : 1) + 1;
      const serverUpdatedAt = new Date().toISOString();
      stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('scouting_metrics', metricsJson));
      stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('scouting_metrics_updated_at', serverUpdatedAt));
      stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('form_version', String(nextFormVersion)));
    }
    if (body.leaderboard_cols !== undefined) {
      if (!Array.isArray(body.leaderboard_cols)) return jsonErr('leaderboard_cols must be an array.', 400);
      if (exceedsMaxBytes(JSON.stringify(body.leaderboard_cols))) return jsonErr('leaderboard_cols exceeds maximum allowed size of 256 KB.', 413);
      if (body.leaderboard_cols.length > 100) return jsonErr('leaderboard_cols cannot exceed 100 columns.', 400);
      const colKeyRe = /^[a-zA-Z0-9_-]{1,64}$/;
      const cleanCols = [];
      const seenCols = new Set();
      for (let i = 0; i < body.leaderboard_cols.length; i++) {
        const col = typeof body.leaderboard_cols[i] === 'string' ? body.leaderboard_cols[i].trim() : '';
        if (!col || !colKeyRe.test(col) || FORBIDDEN_KEYS.has(col)) {
          return jsonErr(`leaderboard_cols[${i}] must be a valid column key string.`, 400);
        }
        if (!seenCols.has(col)) {
          seenCols.add(col);
          cleanCols.push(col);
        }
      }
      const colsJson = JSON.stringify(cleanCols);
      if (exceedsMaxBytes(colsJson)) return jsonErr('leaderboard_cols exceeds maximum allowed size of 256 KB.', 413);
      stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('leaderboard_cols', colsJson));
    }
    if (body.locked_events !== undefined) {
      if (!Array.isArray(body.locked_events)) return jsonErr('locked_events must be an array.', 400);
      const cleanLocked = [];
      const seenLocked = new Set();
      for (let i = 0; i < body.locked_events.length; i++) {
        const evKey = typeof body.locked_events[i] === 'string' ? body.locked_events[i].trim().toLowerCase() : '';
        if (!validateEventKey(evKey)) {
          return jsonErr(`locked_events[${i}] must be a valid event key string.`, 400);
        }
        if (!seenLocked.has(evKey)) {
          seenLocked.add(evKey);
          cleanLocked.push(evKey);
        }
      }
      const lockedJson = JSON.stringify(cleanLocked);
      if (exceedsMaxBytes(lockedJson)) return jsonErr('locked_events exceeds maximum allowed size of 256 KB.', 413);
      stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('locked_events', lockedJson));
    }
    const seasonKeyRe = /^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,63}$/;
    if (body.active_season !== undefined) {
      if (body.active_season === null) {
        stmts.push(env.DB.prepare('DELETE FROM app_settings WHERE key = ?').bind('active_season'));
      } else {
        if (typeof body.active_season !== 'string') return jsonErr('active_season must be a string.', 400);
        const seasonKey = body.active_season.trim();
        if (!seasonKey || !seasonKeyRe.test(seasonKey)) {
          return jsonErr('Invalid active_season format.', 400);
        }
        stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('active_season', seasonKey));
      }
    }
    if (body.season_configs !== undefined) {
      if (body.season_configs === null) {
        stmts.push(env.DB.prepare('DELETE FROM app_settings WHERE key = ?').bind('season_configs'));
      } else {
        if (!isPlainObject(body.season_configs)) return jsonErr('season_configs must be a plain object.', 400);
        const scKeys = Object.keys(body.season_configs);
        if (scKeys.length > 30) return jsonErr('season_configs cannot contain more than 30 seasons.', 400);
        for (const sk of scKeys) {
          if (FORBIDDEN_KEYS.has(sk) || !seasonKeyRe.test(sk)) {
            return jsonErr(`Invalid season key "${sk}" in season_configs.`, 400);
          }
          if (!isPlainObject(body.season_configs[sk])) {
            return jsonErr(`season_configs["${sk}"] must be a plain object.`, 400);
          }
        }
        if (containsForbiddenKey(body.season_configs)) {
          return jsonErr('Forbidden or overly nested key detected in season_configs.', 400);
        }
        const scJson = JSON.stringify(body.season_configs);
        if (exceedsMaxBytes(scJson)) return jsonErr('season_configs exceeds maximum allowed size of 256 KB.', 413);
        stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('season_configs', scJson));
      }
    }
    if (body.global_tuning !== undefined) {
      if (body.global_tuning === null) {
        stmts.push(env.DB.prepare('DELETE FROM app_settings WHERE key = ?').bind('global_tuning'));
      } else {
        if (!isPlainObject(body.global_tuning)) return jsonErr('global_tuning must be a plain object.', 400);
        if (containsForbiddenKey(body.global_tuning)) {
          return jsonErr('Forbidden or overly nested key detected in global_tuning.', 400);
        }
        for (const [k, v] of Object.entries(body.global_tuning)) {
          if (typeof v === 'number' && !Number.isFinite(v)) {
            return jsonErr(`global_tuning["${k}"] must be a finite number.`, 400);
          }
        }
        const gtJson = JSON.stringify(body.global_tuning);
        if (exceedsMaxBytes(gtJson)) return jsonErr('global_tuning exceeds maximum allowed size of 256 KB.', 413);
        stmts.push(env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').bind('global_tuning', gtJson));
      }
    }
    if (!stmts.length) return jsonErr('No valid settings fields provided.', 400);
    await env.DB.batch(stmts);
    return jsonOk(nextFormVersion !== null ? { ok: true, form_version: nextFormVersion } : { ok: true });
  }
}

function parsePicklistVal(rawVal) {
  if (rawVal === null || rawVal === undefined || rawVal === '') {
    return { picked: [], notes: {}, overrides: {} };
  }
  const parsed = parseJsonColumn(rawVal, 'app_settings.picklist', 'object-or-array');
  if (Array.isArray(parsed)) {
    return { picked: parsed, notes: {}, overrides: {} };
  }
  if (parsed.picked !== undefined && !Array.isArray(parsed.picked)) {
    throw new Error('Corrupted data in app_settings.picklist: picked must be an array.');
  }
  if (parsed.notes !== undefined && !isPlainObject(parsed.notes)) {
    throw new Error('Corrupted data in app_settings.picklist: notes must be an object.');
  }
  if (parsed.overrides !== undefined && !isPlainObject(parsed.overrides)) {
    throw new Error('Corrupted data in app_settings.picklist: overrides must be an object.');
  }
  return {
    picked: parsed.picked || [],
    notes: parsed.notes || {},
    overrides: parsed.overrides || {}
  };
}

async function loadPicklistRow(db, eventKey) {
  const res = await db.prepare('SELECT key, value FROM app_settings WHERE LOWER(key) = LOWER(?)').bind('picklist_picked_' + eventKey).all();
  const rows = Array.isArray(res?.results) ? res.results : [];
  if (rows.length > 1) {
    throw new Error(`Duplicate case-variant picklist rows detected for event "${eventKey}" in app_settings.`);
  }
  return rows.length === 1 ? rows[0] : null;
}

function validateMapKeys(obj, label) {
  const seen = new Set();
  const entries = [];
  for (const rawKey of Object.keys(obj)) {
    const k = rawKey.trim();
    if (!k) return { entries: null, error: jsonErr(`${label} keys must be non-empty strings.`, 400) };
    if (FORBIDDEN_KEYS.has(k)) {
      return { entries: null, error: jsonErr(`Forbidden key "${k}" in ${label}.`, 400) };
    }
    if (seen.has(k)) {
      return { entries: null, error: jsonErr(`Duplicate key "${k}" in ${label} after trimming.`, 400) };
    }
    seen.add(k);
    entries.push([k, obj[rawKey]]);
  }
  return { entries, error: null };
}

async function handlePicklist(request, url, env) {
  if (!['GET', 'POST'].includes(request.method)) {
    return jsonErr('Method not allowed.', 405);
  }
  const { email: caller, error: authErr } = await requireDbAndAuth(request, env);
  if (authErr) return authErr;
  const rawEv = url.searchParams.get('event');
  const ev = (rawEv || '').trim();

  if (request.method === 'GET') {
    if (!ev) return jsonOk({ ok: true, picked: [], notes: {}, overrides: {} });
    if (!validateEventKey(ev)) return jsonErr('Invalid event_key format.', 400);
    const row = await loadPicklistRow(env.DB, ev);
    const { picked, notes, overrides } = parsePicklistVal(row?.value);
    return jsonOk({ ok: true, picked, notes, overrides });
  }
  if (request.method === 'POST') {
    const isLead = await isLeadOrAdminEmail(caller, env);
    if (!isLead) {
      return jsonErr('Scouting Lead or Admin access required to modify the picklist.', 403);
    }
    const { body, error } = await parseJsonBody(request);
    if (error) return error;
    const rawEventKey = (body.event_key !== undefined && body.event_key !== '') ? body.event_key : (rawEv || '');
    if (typeof rawEventKey !== 'string' || !rawEventKey.trim()) return jsonErr('event_key is required.', 400);
    const eventKey = rawEventKey.trim();
    if (!validateEventKey(eventKey)) return jsonErr('Invalid event_key format.', 400);
    if (body.picked === undefined && body.notes === undefined && body.overrides === undefined) {
      return jsonErr('No valid picklist fields provided.', 400);
    }
    if (await isEventLocked(env.DB, eventKey)) {
      return jsonErr(`Event "${eventKey}" is archived/locked (read-only).`, 423);
    }

    let validatedPicked = null;
    if (body.picked !== undefined) {
      if (!Array.isArray(body.picked)) return jsonErr('picked must be an array.', 400);
      const cleanPicked = [];
      const seenPicked = new Set();
      for (let i = 0; i < body.picked.length; i++) {
        const el = body.picked[i];
        let val;
        if (typeof el === 'number') {
          if (!Number.isSafeInteger(el) || el <= 0) {
            return jsonErr(`picked[${i}] must be a positive integer or non-empty string.`, 400);
          }
          val = String(el);
        } else if (typeof el === 'string') {
          const trimmed = el.trim();
          if (!trimmed || /[\x00-\x1f\x7f]/.test(el)) {
            return jsonErr(`picked[${i}] must be a non-empty string without control characters.`, 400);
          }
          val = trimmed;
        } else {
          return jsonErr(`picked[${i}] must be a positive integer or non-empty string.`, 400);
        }
        if (!seenPicked.has(val)) {
          seenPicked.add(val);
          cleanPicked.push(val);
        }
      }
      validatedPicked = cleanPicked;
    }

    let validatedNoteEntries = null;
    if (body.notes !== undefined) {
      if (!isPlainObject(body.notes)) return jsonErr('notes must be a plain object.', 400);
      const { entries, error: keyErr } = validateMapKeys(body.notes, 'notes');
      if (keyErr) return keyErr;
      validatedNoteEntries = entries;
    }

    let validatedOverrideEntries = null;
    if (body.overrides !== undefined) {
      if (!isPlainObject(body.overrides)) return jsonErr('overrides must be a plain object.', 400);
      const { entries, error: keyErr } = validateMapKeys(body.overrides, 'overrides');
      if (keyErr) return keyErr;
      validatedOverrideEntries = entries;
    }

    let cleanNotes = null;
    if (body.notes !== undefined) {
      cleanNotes = Object.create(null);
      for (const [k, v] of validatedNoteEntries) {
        if (typeof v !== 'string') return jsonErr(`notes["${k}"] must be a string.`, 400);
        cleanNotes[k] = v;
      }
    }

    let validatedOverrideDefs = null;
    if (body.overrides !== undefined) {
      validatedOverrideDefs = [];
      for (const [k, v] of validatedOverrideEntries) {
        if (!isPlainObject(v)) return jsonErr(`overrides["${k}"] must be a plain object.`, 400);
        if (v.mode !== 'un-dnp' && v.mode !== 'force-dnp') {
          return jsonErr(`overrides["${k}"].mode must be "un-dnp" or "force-dnp".`, 400);
        }
        if (typeof v.reason !== 'string' || !v.reason.trim()) {
          return jsonErr(`overrides["${k}"].reason must be a non-empty string.`, 400);
        }
        validatedOverrideDefs.push([k, v.mode, truncateCodePoints(v.reason.trim(), 200)]);
      }
    }

    let authoritativeBy = null;
    if (validatedOverrideDefs !== null) {
      const callerRow = await env.DB.prepare('SELECT name FROM team_users WHERE LOWER(email) = ?').bind(caller).first();
      authoritativeBy = truncateCodePoints(String(callerRow?.name || caller).trim(), 120) || truncateCodePoints(caller, 120);
    }

    const MAX_CAS_ATTEMPTS = 3;
    for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
      const existingRow = await loadPicklistRow(env.DB, eventKey);
      const prev = parsePicklistVal(existingRow?.value);

      const picked = validatedPicked !== null ? validatedPicked : prev.picked;
      const notes = cleanNotes !== null ? cleanNotes : prev.notes;

      let overrides = prev.overrides;
      if (validatedOverrideDefs !== null) {
        const cleanOverrides = Object.create(null);
        for (const [k, mode, reason] of validatedOverrideDefs) {
          const prevOv = Object.prototype.hasOwnProperty.call(prev.overrides, k) ? prev.overrides[k] : undefined;
          const sameExisting = isPlainObject(prevOv) && prevOv.mode === mode && prevOv.reason === reason && typeof prevOv.by === 'string' && prevOv.by.trim();
          cleanOverrides[k] = {
            mode,
            reason,
            by: sameExisting ? prevOv.by : authoritativeBy
          };
        }
        overrides = cleanOverrides;
      }

      const storageKey = existingRow?.key || ('picklist_picked_' + eventKey.toLowerCase());
      const nextVal = JSON.stringify({ picked, notes, overrides });
      if (UTF8_ENCODER.encode(nextVal).byteLength > MAX_DATA_JSON_BYTES) {
        return jsonErr('Picklist data exceeds maximum allowed size of 256 KB.', 413);
      }
      let info;
      if (existingRow && existingRow.value !== undefined && existingRow.value !== null) {
        info = await env.DB.prepare('UPDATE app_settings SET value = ? WHERE key = ? AND value = ?')
          .bind(nextVal, storageKey, existingRow.value).run();
      } else if (existingRow) {
        info = await env.DB.prepare('UPDATE app_settings SET value = ? WHERE key = ? AND value IS NULL')
          .bind(nextVal, storageKey).run();
      } else {
        info = await env.DB.prepare('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)')
          .bind(storageKey, nextVal).run();
      }
      if (info.meta?.changes) {
        return jsonOk({ ok: true, picked, notes, overrides });
      }
    }
    return jsonErr('Concurrent picklist update detected. Please retry.', 409);
  }
}

async function handleD1Stats(request, env) {
  if (request.method !== 'GET') return jsonErr('Method not allowed.', 405);
  const { email: caller, error: authErr } = await requireDbAndAuth(request, env);
  if (authErr) return authErr;
  if (!(await isAdminEmail(caller, env))) return jsonErr('Admin access required.', 403);
  const tables = ['team_users', 'app_settings', 'scouting_matches', 'pit_reports', 'scout_schedule', 'audit_log'];
  const batchRes = await env.DB.batch(tables.map(t => env.DB.prepare(`SELECT COUNT(*) AS count FROM ${t}`)));
  const counts = {};
  tables.forEach((t, idx) => {
    const row = batchRes[idx]?.results?.[0];
    counts[t] = row ? Number(row.count || 0) : 0;
  });
  return jsonOk({ ok: true, counts });
}

function cancelResponseBody(res) {
  try {
    if (res && res.body && typeof res.body.cancel === 'function') {
      Promise.resolve(res.body.cancel()).catch(() => {});
    }
  } catch (_) {}
}

function sanitizeImageContentType(raw) {
  const ct = String(raw || '').split(';')[0].trim().toLowerCase();
  return /^image\/[a-z0-9.+-]+$/i.test(ct) ? ct : 'image/png';
}

async function handleR2Status(request, url, env) {
  if (request.method !== 'GET') return jsonErr('Method not allowed.', 405);
  const { email: caller, error: authErr } = await requireDbAndAuth(request, env);
  if (authErr) return authErr;
  if (!(await isAdminEmail(caller, env))) return jsonErr('Admin access required.', 403);

  const bound = Boolean(env.ASSET_BUCKET && typeof env.ASSET_BUCKET.get === 'function');
  const backedOff = bound && (_fieldR2Backoff.get(env.ASSET_BUCKET) || 0) > Date.now();
  let edgeCached = false;
  let edgeSource = '';
  let contentType = '';
  let etag = '';
  let cacheControl = '';

  const edgeCache = (typeof caches !== 'undefined' && caches && caches.default) ? caches.default : null;
  if (edgeCache) {
    try {
      const cacheKey = new Request(new URL('/assets/field.png', url.origin).toString(), { method: 'GET' });
      const cached = await edgeCache.match(cacheKey);
      if (cached) {
        edgeCached = true;
        edgeSource = cached.headers.get('X-Field-Source') || '';
        contentType = cached.headers.get('Content-Type') || '';
        etag = cached.headers.get('ETag') || '';
        cacheControl = cached.headers.get('Cache-Control') || '';
        cancelResponseBody(cached);
      }
    } catch (_) {}
  }

  return jsonOk({
    ok: true,
    bindingName: 'ASSET_BUCKET',
    bound,
    r2OpsUsed: 0,
    targetKey: 'field.png',
    backoffActive: backedOff,
    edgeCacheAvailable: Boolean(edgeCache),
    edgeCached,
    edgeSource,
    contentType,
    etag,
    cacheControl
  });
}

async function handleReset(request, url, env) {
  if (request.method !== 'DELETE') return jsonErr('Method not allowed.', 405);
  const { email, error: authErr } = await requireDbAndAuth(request, env);
  if (authErr) return authErr;
  if (!(await isAdminEmail(email, env))) return jsonErr('Admin access required to delete all D1 data.', 403);
  if (url.searchParams.has('event')) {
    const ev = (url.searchParams.get('event') || '').trim();
    if (!ev || !validateEventKey(ev)) return jsonErr('Invalid event_key format.', 400);
    if (await isEventLocked(env.DB, ev)) {
      return jsonErr(`Event "${ev}" is archived/locked (read-only). Unlock it before deleting.`, 423);
    }
    await env.DB.batch([
      env.DB.prepare('DELETE FROM scouting_matches WHERE LOWER(event_key) = LOWER(?)').bind(ev),
      env.DB.prepare('DELETE FROM pit_reports WHERE LOWER(event_key) = LOWER(?)').bind(ev),
      env.DB.prepare('DELETE FROM app_settings WHERE LOWER(key) = LOWER(?)').bind('picklist_picked_' + ev),
      env.DB.prepare('DELETE FROM app_settings WHERE LOWER(key) = LOWER(?)').bind(dataVersionKey('scouting_matches', ev)),
      env.DB.prepare('DELETE FROM app_settings WHERE LOWER(key) = LOWER(?)').bind(dataVersionKey('pit_reports', ev))
    ]);
    await Promise.all([
      bumpDataVersion(env.DB, 'scouting_matches', ''),
      bumpDataVersion(env.DB, 'pit_reports', '')
    ]);
    return jsonOk({ ok: true, deletedEvent: ev });
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM scouting_matches'),
    env.DB.prepare('DELETE FROM pit_reports'),
    env.DB.prepare('DELETE FROM scout_schedule'),
    env.DB.prepare("DELETE FROM app_settings WHERE key LIKE 'picklist\\_picked\\_%' ESCAPE '\\'"),
    env.DB.prepare("DELETE FROM app_settings WHERE key LIKE 'data\\_ver\\_%' ESCAPE '\\'")
  ]);
  return jsonOk({ ok: true, message: 'All D1 scouting data deleted.' });
}

async function handleFieldImage(request, url, env, ctx) {
  const isHead = request.method === 'HEAD';
  const inm = request.headers.get('If-None-Match') || '';
  const edgeCache = (typeof caches !== 'undefined' && caches && caches.default) ? caches.default : null;
  const canonicalUrl = new URL('/assets/field.png', url.origin).toString();
  const cacheKey = new Request(canonicalUrl, { method: 'GET' });

  const buildReply = (sourceRes, sourceHeaderOverride) => {
    const headers = new Headers(sourceRes.headers);
    Object.entries(SECURITY_HEADERS).forEach(([k, v]) => headers.set(k, v));
    if (sourceHeaderOverride) headers.set('X-Field-Source', sourceHeaderOverride);
    const etag = headers.get('ETag') || '';
    if (sourceRes.status === 200 && etag && etagMatches(inm, etag)) {
      cancelResponseBody(sourceRes);
      return new Response(null, { status: 304, headers });
    }
    if (isHead) {
      cancelResponseBody(sourceRes);
      return new Response(null, { status: sourceRes.status, headers });
    }
    return new Response(sourceRes.body, { status: sourceRes.status, headers });
  };

  if (edgeCache) {
    try {
      const cached = await edgeCache.match(cacheKey);
      if (cached) {
        const origSrc = cached.headers.get('X-Field-Source') || '';
        const cacheSrc = origSrc === 'r2' ? 'r2-cache' : (origSrc === 'assets' ? 'assets-cache' : origSrc);
        return buildReply(cached, cacheSrc || undefined);
      }
    } catch (cacheErr) {
      console.warn('Edge cache match failed for field.png:', cacheErr);
    }
  }

  const storeInEdgeCache = (res) => {
    if (!edgeCache || !res || res.status !== 200) return null;
    const putPromise = Promise.resolve().then(() => edgeCache.put(cacheKey, res)).catch(err => {
      console.warn('Edge cache put failed for field.png:', err);
    });
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putPromise);
    return putPromise;
  };

  const bucket = env.ASSET_BUCKET;
  const now = Date.now();
  const backedOff = bucket && (_fieldR2Backoff.get(bucket) || 0) > now;
  if (bucket && typeof bucket.get === 'function' && !backedOff) {
    let inFlight = _fieldR2InFlight.get(bucket);
    const isLeader = !inFlight;
    if (isLeader) {
      inFlight = (async () => {
        try {
          const obj = await bucket.get('field.png');
          if (!obj) {
            _fieldR2Backoff.set(bucket, Date.now() + FIELD_R2_MISS_BACKOFF_MS);
            return { hit: false };
          }
          const ct = sanitizeImageContentType(obj.httpMetadata?.contentType);
          const etag = obj.httpEtag || '';
          const baseHeaders = {
            ...SECURITY_HEADERS,
            'Content-Type': ct,
            'Cache-Control': `public, max-age=${FIELD_BROWSER_CACHE_SECONDS}, s-maxage=${FIELD_EDGE_CACHE_SECONDS}`,
            'X-Field-Source': 'r2'
          };
          if (etag) baseHeaders['ETag'] = etag;
          const tooBigForBuffer = typeof obj.size === 'number' && obj.size > FIELD_MAX_MEMORY_BYTES;
          if (!tooBigForBuffer) {
            const bytes = typeof obj.arrayBuffer === 'function'
              ? await obj.arrayBuffer()
              : await new Response(obj.body).arrayBuffer();
            if (!bytes || bytes.byteLength === 0) {
              console.warn('ASSET_BUCKET field.png is empty (0 bytes), falling back to assets.');
              _fieldR2Backoff.set(bucket, Date.now() + FIELD_R2_MISS_BACKOFF_MS);
              return { hit: false };
            }
            _fieldR2Backoff.delete(bucket);
            baseHeaders['Content-Length'] = String(bytes.byteLength);
            storeInEdgeCache(new Response(bytes, { status: 200, headers: baseHeaders }));
            return { hit: true, bytes, headers: baseHeaders };
          }
          _fieldR2Backoff.delete(bucket);
          if (typeof obj.size === 'number') baseHeaders['Content-Length'] = String(obj.size);
          const streamRes = new Response(obj.body, { status: 200, headers: baseHeaders });
          const edgeCachePutPromise = edgeCache ? storeInEdgeCache(streamRes.clone()) : null;
          return { hit: true, streamRes, streamClaimed: false, edgeCachePutPromise, headers: baseHeaders };
        } catch (r2Err) {
          _fieldR2Backoff.set(bucket, Date.now() + FIELD_R2_MISS_BACKOFF_MS);
          console.warn('ASSET_BUCKET read failed, falling back to assets:', r2Err);
          return { hit: false };
        } finally {
          if (_fieldR2InFlight.get(bucket) === inFlight) _fieldR2InFlight.delete(bucket);
        }
      })();
      _fieldR2InFlight.set(bucket, inFlight);
    }

    const r2Result = await inFlight;
    if (r2Result && r2Result.hit) {
      if (r2Result.bytes) {
        const res = new Response(r2Result.bytes, { status: 200, headers: r2Result.headers });
        return buildReply(res, isLeader ? 'r2' : 'r2-cache');
      }
      if (r2Result.streamRes && !r2Result.streamClaimed) {
        r2Result.streamClaimed = true;
        return buildReply(r2Result.streamRes, 'r2');
      }
      if (r2Result.streamRes) {
        if (edgeCache && r2Result.edgeCachePutPromise) {
          try {
            await r2Result.edgeCachePutPromise;
            const cachedAfterPut = await edgeCache.match(cacheKey);
            if (cachedAfterPut) {
              return buildReply(cachedAfterPut, 'r2-cache');
            }
          } catch (_) {}
        }
        try {
          const directObj = await bucket.get('field.png');
          if (directObj) {
            const ct = sanitizeImageContentType(directObj.httpMetadata?.contentType);
            const etag = directObj.httpEtag || '';
            const headers = {
              ...SECURITY_HEADERS,
              'Content-Type': ct,
              'Cache-Control': `public, max-age=${FIELD_BROWSER_CACHE_SECONDS}, s-maxage=${FIELD_EDGE_CACHE_SECONDS}`,
              'X-Field-Source': 'r2'
            };
            if (etag) headers['ETag'] = etag;
            if (typeof directObj.size === 'number') headers['Content-Length'] = String(directObj.size);
            return buildReply(new Response(directObj.body, { status: 200, headers }), 'r2');
          }
        } catch (_) {}
      }
    }
  }

  const fallbackRes = await env.ASSETS.fetch(cacheKey);
  if (fallbackRes.status === 200) {
    const cleanHeaders = new Headers(fallbackRes.headers);
    cleanHeaders.delete('Set-Cookie');
    cleanHeaders.delete('Vary');
    Object.entries(SECURITY_HEADERS).forEach(([k, v]) => cleanHeaders.set(k, v));
    cleanHeaders.set('Cache-Control', `public, max-age=${FIELD_MISS_EDGE_CACHE_SECONDS}, s-maxage=${FIELD_MISS_EDGE_CACHE_SECONDS}`);
    cleanHeaders.set('X-Field-Source', 'assets');
    const out = new Response(fallbackRes.body, { status: 200, headers: cleanHeaders });
    if (edgeCache) storeInEdgeCache(out.clone());
    return buildReply(out, 'assets');
  }
  return buildReply(fallbackRes);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const isApiPath = url.pathname === '/api' || url.pathname.startsWith('/api/');
    const isDisabled = String(env.SITE_ENABLED || '').trim().toLowerCase() === 'false';

    if (isDisabled) {
      const isHead = request.method === 'HEAD';
      if (isApiPath) {
        if (isHead) {
          return new Response(null, {
            status: 503,
            headers: { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=UTF-8', 'Cache-Control': 'no-store' }
          });
        }
        return jsonErr('Site is currently unavailable.', 503);
      }
      return new Response(
        isHead ? null : `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /><title>Site Unavailable</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#94a3b8;font-family:system-ui,sans-serif}.box{text-align:center;padding:2rem}h1{color:#e2e8f0;font-size:1.25rem;margin:0 0 .5rem}</style></head><body><div class="box"><h1>Site Unavailable</h1><p>This service is currently offline.</p></div></body></html>`,
        { status: 503, headers: { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=UTF-8', 'Cache-Control': 'no-store' } }
      );
    }

    try {
      if (url.pathname === '/api/auth') return await handleAuth(request, env);
      if (url.pathname === '/api/users') return await handleUsers(request, url, env);
      if (url.pathname === '/api/audit') return await handleAudit(request, env);
      if (url.pathname === '/api/settings') return await handleSettings(request, env);
      if (url.pathname === '/api/tba') {
        if (request.method !== 'GET') return jsonErr('Method not allowed.', 405);
        if (!(await extractAccessEmail(request, env))) return jsonErr('Authentication required via Cloudflare Access.', 401);
        return await handleTba(url, env);
      }
      if (url.pathname === '/api/nexus') {
        if (request.method !== 'GET') return jsonErr('Method not allowed.', 405);
        if (!(await extractAccessEmail(request, env))) return jsonErr('Authentication required via Cloudflare Access.', 401);
        return await handleNexus(url, env);
      }
      if (url.pathname === '/api/statbotics') {
        if (request.method !== 'GET') return jsonErr('Method not allowed.', 405);
        if (!(await extractAccessEmail(request, env))) return jsonErr('Authentication required via Cloudflare Access.', 401);
        return await handleStatbotics(url);
      }
      if (url.pathname === '/api/scout') return await handleEntryCollection(request, url, env, SCOUT_COLLECTION_CFG);
      if (url.pathname === '/api/pit') return await handleEntryCollection(request, url, env, PIT_COLLECTION_CFG);
      if (url.pathname === '/api/schedule') return await handleSchedule(request, env);
      if (url.pathname === '/api/picklist') return await handlePicklist(request, url, env);
      if (url.pathname === '/api/d1-stats') return await handleD1Stats(request, env);
      if (url.pathname === '/api/r2-status') return await handleR2Status(request, url, env);
      if (url.pathname === '/api/reset') return await handleReset(request, url, env);
      if (isApiPath) return jsonErr('API endpoint not found.', 404);

      if (url.pathname === '/assets/field.png' && (request.method === 'GET' || request.method === 'HEAD')) {
        return await handleFieldImage(request, url, env, ctx);
      }

      const assetRes = await env.ASSETS.fetch(request);
      if (url.pathname === '/sw.js' && (assetRes.status === 200 || assetRes.status === 304)) {
        return withResponseHeaders(assetRes, { 'Cache-Control': 'no-cache, no-store, must-revalidate' });
      }
      const isNoCacheAsset = url.pathname === '/' || /\.(html|js|css|json)$/i.test(url.pathname) || /^\/assets\/.+\.(png|svg|webp|ico)$/i.test(url.pathname);
      if (isNoCacheAsset && (assetRes.status === 200 || assetRes.status === 304)) {
        return withResponseHeaders(assetRes, { 'Cache-Control': 'no-cache' });
      }
      return withResponseHeaders(assetRes);
    } catch (err) {
      console.error(err);
      if (isApiPath) return jsonErr('Internal server error.', 500);
      return new Response('Internal server error.', {
        status: 500,
        headers: { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=UTF-8', 'Cache-Control': 'no-store' }
      });
    }
  }
};
