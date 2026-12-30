export function createMemoryStore() {
  const balances = new Map();
  const ledger = [];
  const sessions = new Map();
  const idempotency = new Map();
  const userPlacements = new Map();

  function todayKey(ts = Date.now()) {
    return new Date(ts).toISOString().slice(0, 10);
  }

  function statsKey(userId, placementId) {
    return `${userId}::${placementId}`;
  }

  return {
    async getBalance(userId) {
      return balances.get(userId) ?? 0;
    },

    async getLedger(userId, limit = 50) {
      return ledger
        .filter((entry) => !userId || entry.userId === userId)
        .slice(-limit)
        .reverse();
    },

    async getPlacementStats(userId, placementId, now = Date.now()) {
      const rec = userPlacements.get(statsKey(userId, placementId)) ?? {
        count: 0,
        lastAt: 0,
        daily: {}
      };
      const key = todayKey(now);
      return {
        count: rec.count,
        lastAt: rec.lastAt,
        dailyMinted: rec.daily[key] ?? 0
      };
    },

    async saveSession(session) {
      sessions.set(session.token, session);
      return session;
    },

    async getSession(token) {
      return sessions.get(token) ?? null;
    },

    async deleteSession(token) {
      sessions.delete(token);
    },

    async mint({ userId, placementId, amount, idempotencyKey, meta = {}, now = Date.now() }) {
      if (idempotencyKey && idempotency.has(idempotencyKey)) {
        return { duplicate: true, entry: idempotency.get(idempotencyKey), balance: balances.get(userId) ?? 0 };
      }

      const prev = balances.get(userId) ?? 0;
      const next = prev + amount;
      balances.set(userId, next);

      const entry = {
        id: `tx_${ledger.length + 1}`,
        type: 'mint',
        userId,
        placementId,
        amount,
        balanceAfter: next,
        idempotencyKey: idempotencyKey ?? null,
        meta,
        at: now
      };
      ledger.push(entry);
      if (idempotencyKey) idempotency.set(idempotencyKey, entry);

      const key = statsKey(userId, placementId);
      const rec = userPlacements.get(key) ?? { count: 0, lastAt: 0, daily: {} };
      const day = todayKey(now);
      rec.count += 1;
      rec.lastAt = now;
      rec.daily[day] = (rec.daily[day] ?? 0) + amount;
      userPlacements.set(key, rec);

      return { duplicate: false, entry, balance: next };
    },

    async spend({ userId, amount, itemId = null, idempotencyKey, meta = {}, now = Date.now() }) {
      if (idempotencyKey && idempotency.has(idempotencyKey)) {
        return { duplicate: true, entry: idempotency.get(idempotencyKey), balance: balances.get(userId) ?? 0 };
      }

      const prev = balances.get(userId) ?? 0;
      if (prev < amount) {
        const err = new Error(`Insufficient balance: have ${prev}, need ${amount}.`);
        err.code = 'INSUFFICIENT_FUNDS';
        throw err;
      }

      const next = prev - amount;
      balances.set(userId, next);

      const entry = {
        id: `tx_${ledger.length + 1}`,
        type: 'spend',
        userId,
        itemId,
        amount: -amount,
        balanceAfter: next,
        idempotencyKey: idempotencyKey ?? null,
        meta,
        at: now
      };
      ledger.push(entry);
      if (idempotencyKey) idempotency.set(idempotencyKey, entry);

      return { duplicate: false, entry, balance: next };
    }
  };
}
