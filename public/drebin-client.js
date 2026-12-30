/**
 * Tiny zero-dependency browser helper for embedding Drebin on any site.
 *
 * Example:
 *   import { createDrebinClient } from '/drebin-client.js';
 *   const drebin = createDrebinClient({ apiBase: 'https://your-api.example.com/api/drebin', userId: 'u_123' });
 */
export function createDrebinClient({ apiBase = '/api/drebin', userId = 'player-1' } = {}) {
  const base = apiBase.replace(/\/+$/, '');

  async function request(path, options = {}) {
    const res = await fetch(`${base}${path}`, {
      headers: {
        'Content-Type': 'application/json',
        'X-Drebin-User': userId,
        ...(options.headers || {})
      },
      ...options
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Drebin request failed (${res.status})`);
    return data;
  }

  return {
    getState: () => request(`/state?userId=${encodeURIComponent(userId)}`),
    getConfig: () => request('/config'),
    addPlacement: (placement) =>
      request('/placements', { method: 'POST', body: JSON.stringify(placement) }),
    startSession: (placementId) =>
      request('/session/start', { method: 'POST', body: JSON.stringify({ userId, placementId }) }),
    heartbeat: (sessionToken, visible = true, deltaMs = 0) =>
      request('/session/heartbeat', {
        method: 'POST',
        body: JSON.stringify({ sessionToken, visible, deltaMs })
      }),
    completeSession: (sessionToken, proof = { visible: true }) =>
      request('/session/complete', {
        method: 'POST',
        body: JSON.stringify({ sessionToken, proof })
      }),
    redeem: (itemId, cost) =>
      request('/redeem', { method: 'POST', body: JSON.stringify({ userId, itemId, cost }) })
  };
}
