import crypto from 'node:crypto';
import { normalizePlacement, normalizePlacements } from './schemas/placement.js';
import { createMemoryStore } from './adapters/memoryStore.js';

export { createMemoryStore } from './adapters/memoryStore.js';
export { createHttpHandler } from './adapters/httpHandler.js';
export { createExpressMiddleware } from './adapters/expressHandler.js';

export function createDrebin(options = {}) {
  const currencyName = options.currencyName ?? 'Drebin';
  const sessionTtlMs = Number(options.sessionTtlMs ?? 5 * 60 * 1000);
  const store = options.store ?? createMemoryStore();
  const placements = normalizePlacements(options.placements ?? {});
  const shop = new Map(Object.entries(options.shop ?? {}));

  function listPlacements() {
    return Array.from(placements.values());
  }

  function upsertPlacement(id, config) {
    const normalized = normalizePlacement(id, config);
    placements.set(id, normalized);
    return normalized;
  }

  function exportConfig() {
    return {
      currencyName,
      sessionTtlMs,
      placements: Object.fromEntries(placements.entries()),
      shop: Object.fromEntries(shop.entries())
    };
  }

  function importConfig(cfg = {}) {
    if (cfg.placements) {
      const next = normalizePlacements(cfg.placements);
      placements.clear();
      for (const [k, v] of next.entries()) placements.set(k, v);
    }
    if (cfg.shop) {
      shop.clear();
      for (const [k, v] of Object.entries(cfg.shop)) shop.set(k, v);
    }
    return exportConfig();
  }

  async function startSession({ userId, placementId, now = Date.now() }) {
    if (!userId) throw new Error('userId is required.');
    const placement = placements.get(placementId);
    if (!placement) throw new Error(`Unknown placement "${placementId}".`);

    const stats = await store.getPlacementStats(userId, placementId, now);

    if (placement.uniquePerUser && stats.count > 0) {
      const err = new Error(`Placement "${placementId}" has already been claimed by this user.`);
      err.code = 'ALREADY_CLAIMED';
      throw err;
    }

    if (placement.cooldownMs > 0 && now - stats.lastAt < placement.cooldownMs) {
      const waitMs = placement.cooldownMs - (now - stats.lastAt);
      const err = new Error(`Placement "${placementId}" is on cooldown (${Math.ceil(waitMs / 1000)}s left).`);
      err.code = 'COOLDOWN_ACTIVE';
      err.retryAfterMs = waitMs;
      throw err;
    }

    if (placement.dailyCap != null && stats.dailyMinted >= placement.dailyCap) {
      const err = new Error(`Daily cap reached for "${placementId}".`);
      err.code = 'DAILY_CAP_REACHED';
      throw err;
    }

    const token = crypto.randomBytes(24).toString('base64url');
    const session = {
      token,
      userId,
      placementId,
      startedAt: now,
      expiresAt: now + sessionTtlMs,
      focusedMs: 0,
      lastHeartbeatAt: now,
      consumed: false
    };

    await store.saveSession(session);

    return {
      sessionToken: token,
      placement,
      startedAt: session.startedAt,
      expiresAt: session.expiresAt,
      minDurationMs: placement.minDurationMs
    };
  }

  async function heartbeat({ sessionToken, visible = true, deltaMs = 0, now = Date.now() }) {
    const session = await store.getSession(sessionToken);
    if (!session || session.consumed) {
      const err = new Error('Invalid or expired session token.');
      err.code = 'INVALID_SESSION';
      throw err;
    }
    if (now > session.expiresAt) {
      await store.deleteSession(sessionToken);
      const err = new Error('Session expired.');
      err.code = 'SESSION_EXPIRED';
      throw err;
    }

    const placement = placements.get(session.placementId);
    const maxDelta = Math.max(0, now - session.lastHeartbeatAt);
    const creditedDelta = Math.min(Math.max(0, Number(deltaMs) || maxDelta), maxDelta + 1000);

    if (!placement?.requiresVisible || visible) {
      session.focusedMs += creditedDelta;
    }
    session.lastHeartbeatAt = now;
    await store.saveSession(session);

    return {
      ok: true,
      focusedMs: session.focusedMs,
      remainingMs: Math.max(0, (placement?.minDurationMs ?? 0) - session.focusedMs)
    };
  }

  async function completeSession({ sessionToken, proof = {}, idempotencyKey, now = Date.now() }) {
    const session = await store.getSession(sessionToken);
    if (!session || session.consumed) {
      const err = new Error('Invalid or already-claimed session token.');
      err.code = 'INVALID_SESSION';
      throw err;
    }
    if (now > session.expiresAt) {
      await store.deleteSession(sessionToken);
      const err = new Error('Session expired.');
      err.code = 'SESSION_EXPIRED';
      throw err;
    }

    const placement = placements.get(session.placementId);
    if (!placement) throw new Error(`Placement "${session.placementId}" no longer exists.`);

    const elapsedMs = now - session.startedAt;
    const verifiedMs = placement.mode === 'focus' ? Math.max(session.focusedMs, proof.visible ? elapsedMs : 0) : elapsedMs;

    if (verifiedMs < placement.minDurationMs) {
      const err = new Error(`Minimum duration not met (${verifiedMs}ms / ${placement.minDurationMs}ms).`);
      err.code = 'DURATION_NOT_MET';
      err.remainingMs = placement.minDurationMs - verifiedMs;
      throw err;
    }

    session.consumed = true;
    await store.deleteSession(sessionToken);

    const amount = Math.round(placement.baseYield * placement.multiplier);
    const result = await store.mint({
      userId: session.userId,
      placementId: placement.id,
      amount,
      idempotencyKey: idempotencyKey ?? session.token,
      meta: { mode: placement.mode, verifiedMs, currencyName },
      now
    });

    return {
      ok: true,
      minted: amount,
      currencyName,
      balance: result.balance,
      entry: result.entry,
      duplicate: result.duplicate
    };
  }

  async function redeem({ userId, itemId, cost, idempotencyKey, now = Date.now() }) {
    if (!userId) throw new Error('userId is required.');
    const item = shop.get(itemId);
    const finalCost = item ? Number(item.cost) : Number(cost);
    if (!Number.isFinite(finalCost) || finalCost <= 0) {
      throw new Error(`Unknown shop item "${itemId}" and no valid cost provided.`);
    }

    const result = await store.spend({
      userId,
      amount: finalCost,
      itemId,
      idempotencyKey,
      meta: { label: item?.label ?? itemId, reward: item?.reward ?? null },
      now
    });

    return {
      ok: true,
      itemId,
      spent: finalCost,
      reward: item?.reward ?? null,
      balance: result.balance,
      entry: result.entry
    };
  }

  return {
    currencyName,
    store,
    listPlacements,
    upsertPlacement,
    exportConfig,
    importConfig,
    getBalance: (userId) => store.getBalance(userId),
    getLedger: (userId, limit) => store.getLedger(userId, limit),
    listShop: () => Array.from(shop.entries()).map(([id, v]) => ({ id, ...v })),
    startSession,
    heartbeat,
    completeSession,
    redeem
  };
}
