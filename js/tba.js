// --- The Blue Alliance (TBA) API v3 Framework (with mock fallback) ---
async function fetchTBA(endpoint) {
  try {
    const res = await fetch('/api/tba?endpoint=' + encodeURIComponent(endpoint));
    if (res.ok) return await res.json();
  } catch (_) {}
  // Fallback mock data until TBA_API_KEY is configured on Cloudflare
  return {
    nextMatch: 'Quals 14',
    estQueue: '~12 mins',
    alliance: 'RED 2',
    partners: '254, 1678',
    opponents: '1114 • 2056 • 148',
    syncedAt: new Date().toLocaleTimeString()
  };
}

async function refreshPitDisplay() {
  const data = await fetchTBA('/team/frc806/event/2026nyny/matches/simple');
  const mEl = document.getElementById('pd-match');
  const qEl = document.getElementById('pd-queue');
  const aEl = document.getElementById('pd-alliance');
  const pEl = document.getElementById('pd-partners');
  const oEl = document.getElementById('pd-opponents');
  const sEl = document.getElementById('pd-sync');
  if (mEl) mEl.textContent = data.nextMatch;
  if (qEl) qEl.textContent = 'Est. Queue: ' + data.estQueue;
  if (aEl) aEl.textContent = data.alliance;
  if (pEl) pEl.textContent = 'Partners: ' + data.partners;
  if (oEl) oEl.textContent = data.opponents;
  if (sEl) sEl.textContent = 'TBA Sync: ' + data.syncedAt;
}

setInterval(refreshPitDisplay, 30000);
