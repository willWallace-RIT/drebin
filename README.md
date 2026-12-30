# Drebin (`drebin`)

An opinionated, zero-dependency JavaScript backend module and quick-deploy site for turning verified user attention (rewarded video views, active banner focus, and banner hunts) into **Drebin Coin** units for progression, unlocks, or in-game currency.

## Quick Deploy (Standalone Demo)

Requires Node.js 18+ (no `npm install` needed).

```bash
npm start
```

Open `http://localhost:3000` to use the interactive demo, drag-and-drop unit builder, live config exporter, and Drebin Shop.

## Architecture

```text
drebin/
├── src/
│   ├── index.js                  # Core createDrebin() engine + adapter re-exports
│   ├── schemas/placement.js      # Declarative normalization for watch | focus | find
│   └── adapters/
│       ├── memoryStore.js        # Default in-memory ledger & session store
│       ├── httpHandler.js        # Reusable Node http request handler (with CORS)
│       └── expressHandler.js     # Drop-in Express/Connect middleware
├── public/
│   ├── index.html                # Quick-deploy demo UI & drag-and-drop builder
│   └── drebin-client.js          # Tiny browser SDK for any frontend site
└── server.js                     # Thin standalone server wiring the handler + UI
```

---

## Adding Drebin to Another Site

### 1. Mount the Backend Handler

#### Option A: Existing Node `http` Server

```js
import http from 'node:http';
import { createDrebin, createHttpHandler } from './drebin/src/index.js';

const drebin = createDrebin({
  currencyName: 'Drebin',
  placements: {
    'reward-video-1': { mode: 'watch', baseYield: 25, minDurationMs: 15000, dailyCap: 250 },
    'sidebar-banner': { mode: 'focus', baseYield: 5, minDurationMs: 5000, requiresVisible: true },
    'hidden-crate': { mode: 'find', baseYield: 15, uniquePerUser: true }
  },
  shop: {
    'retry-token': { label: 'Retry Token', cost: 25, reward: '1x Continue' }
  }
});

const handleDrebin = createHttpHandler(drebin, {
  basePath: '/api/drebin',
  corsOrigin: 'https://your-site.example', // omit if same-origin
  resolveUserId: (req, url, body) => req.user?.id ?? body?.userId ?? 'anonymous'
});

http.createServer(async (req, res) => {
  if (await handleDrebin(req, res)) return;
  // ...your existing routes
}).listen(3000);
```

#### Option B: Express / Connect App

```js
import express from 'express';
import { createDrebin, createExpressMiddleware } from './drebin/src/index.js';

const app = express();
const drebin = createDrebin({ /* placements, shop, custom store */ });

app.use(createExpressMiddleware(drebin, {
  basePath: '/api/drebin',
  corsOrigin: 'https://your-site.example'
}));
```

### 2. Call Drebin from Your Frontend

Copy `public/drebin-client.js` into your site (or import it directly):

```js
import { createDrebinClient } from './drebin-client.js';

const drebin = createDrebinClient({
  apiBase: 'https://your-api.example/api/drebin',
  userId: 'player-42'
});

const state = await drebin.getState();
const session = await drebin.startSession('reward-video-1');

// Wait until minDurationMs elapses (send heartbeats for 'focus' placements)
const result = await drebin.completeSession(session.sessionToken, { visible: true });
console.log(result.minted, result.balance);
```

### 3. Swap in a Persistent Store (Production)

The default `createMemoryStore()` resets on restart. Pass any `store` object implementing:

- `getBalance(userId)`
- `getLedger(userId, limit)`
- `getPlacementStats(userId, placementId, now)`
- `saveSession(session)`, `getSession(token)`, `deleteSession(token)`
- `mint({ userId, placementId, amount, idempotencyKey, meta, now })`
- `spend({ userId, amount, itemId, idempotencyKey, meta, now })`

### 4. API Endpoints Exposed

- `GET  /api/drebin/state?userId=...` — Balance, placements, shop, and recent ledger.
- `GET  /api/drebin/config` — Export current config JSON from the builder.
- `POST /api/drebin/placements` — Register or update a placement unit.
- `POST /api/drebin/session/start` — Issue a short-lived single-use session token.
- `POST /api/drebin/session/heartbeat` — Record active visibility dwell time.
- `POST /api/drebin/session/complete` — Verify session and atomically mint Drebin.
- `POST /api/drebin/redeem` — Spend Drebin on a shop item or custom cost.

## License

MIT
