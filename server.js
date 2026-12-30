import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDrebin, createHttpHandler } from './src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT ?? 3000);

const drebin = createDrebin({
  currencyName: 'Drebin',
  placements: {
    'reward-video-1': {
      label: 'Rewarded Video Drop',
      mode: 'watch',
      baseYield: 25,
      minDurationMs: 5000,
      cooldownMs: 10000,
      dailyCap: 250,
      ctaText: 'Watch Briefing (5s demo)'
    },
    'sidebar-banner-focus': {
      label: 'Banner Focus Unit',
      mode: 'focus',
      baseYield: 10,
      minDurationMs: 4000,
      cooldownMs: 5000,
      requiresVisible: true,
      dailyCap: 150,
      ctaText: 'Hold Focus (4s)'
    },
    'hidden-supply-drop': {
      label: 'Hidden Banner Hunt',
      mode: 'find',
      baseYield: 15,
      minDurationMs: 0,
      cooldownMs: 0,
      uniquePerUser: true,
      ctaText: 'Salvage Hidden Crate'
    }
  },
  shop: {
    'ammo-pack': { label: 'In-Game Supply Pack', cost: 20, reward: '+100 Credits' },
    'retry-token': { label: 'Continue / Retry Token', cost: 35, reward: '1x Free Continue' },
    'cosmetic-skin': { label: 'ID-Unlocked Skin', cost: 60, reward: 'Stealth Camo Skin' }
  }
});

const handleDrebin = createHttpHandler(drebin, {
  basePath: '/api/drebin',
  corsOrigin: process.env.DREBIN_CORS_ORIGIN ?? '*'
});

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

const server = http.createServer(async (req, res) => {
  if (await handleDrebin(req, res)) return;

  const url = new URL(req.url, `http://${req.headers.host}`);
  const targetPath = url.pathname === '/' ? '/index.html' : url.pathname;
  const filePath = path.join(publicDir, path.normalize(targetPath));

  if (!filePath.startsWith(publicDir)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
    return fs.createReadStream(filePath).pipe(res);
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, () => {
  console.log(`Drebin Coin demo running at http://localhost:${PORT}`);
});
