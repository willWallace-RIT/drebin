function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * Creates a reusable Node HTTP request handler mounted at `basePath`.
 * Returns `true` if the request was handled, or `false` so your server can continue routing.
 */
export function createHttpHandler(drebin, options = {}) {
  const basePath = (options.basePath ?? '/api/drebin').replace(/\/+$/, '');
  const resolveUserId = options.resolveUserId ?? ((req, url, body) =>
    body?.userId ?? url.searchParams.get('userId') ?? req.headers['x-drebin-user'] ?? 'anonymous'
  );
  const corsOrigin = options.corsOrigin ?? null;

  return async function handleDrebinRequest(req, res) {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (!url.pathname.startsWith(basePath)) return false;

    if (corsOrigin) {
      res.setHeader('Access-Control-Allow-Origin', corsOrigin);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Drebin-User');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return true;
      }
    }

    const route = url.pathname.slice(basePath.length) || '/';

    try {
      if (route === '/state' && req.method === 'GET') {
        const userId = resolveUserId(req, url, null);
        const [balance, ledger] = await Promise.all([
          drebin.getBalance(userId),
          drebin.getLedger(userId, 20)
        ]);
        sendJson(res, 200, {
          currencyName: drebin.currencyName,
          userId,
          balance,
          placements: drebin.listPlacements(),
          shop: drebin.listShop(),
          ledger
        });
        return true;
      }

      if (route === '/config' && req.method === 'GET') {
        sendJson(res, 200, drebin.exportConfig());
        return true;
      }

      if (route === '/placements' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = String(body.id || `unit-${Date.now()}`).trim();
        const saved = drebin.upsertPlacement(id, body);
        sendJson(res, 201, { ok: true, placement: saved });
        return true;
      }

      if (route === '/session/start' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const userId = resolveUserId(req, url, body);
        const result = await drebin.startSession({ ...body, userId });
        sendJson(res, 200, result);
        return true;
      }

      if (route === '/session/heartbeat' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await drebin.heartbeat(body);
        sendJson(res, 200, result);
        return true;
      }

      if (route === '/session/complete' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await drebin.completeSession(body);
        sendJson(res, 200, result);
        return true;
      }

      if (route === '/redeem' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const userId = resolveUserId(req, url, body);
        const result = await drebin.redeem({ ...body, userId });
        sendJson(res, 200, result);
        return true;
      }

      sendJson(res, 404, { error: `Unknown Drebin route: ${route}` });
      return true;
    } catch (err) {
      sendJson(res, 400, { error: err.message, code: err.code ?? 'BAD_REQUEST' });
      return true;
    }
  };
}
