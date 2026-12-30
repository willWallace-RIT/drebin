export const VALID_MODES = new Set(['watch', 'focus', 'find']);

export function normalizePlacement(id, config = {}) {
  const mode = config.mode ?? 'watch';
  if (!VALID_MODES.has(mode)) {
    throw new Error(`Invalid placement mode "${mode}" for "${id}". Use watch, focus, or find.`);
  }

  const baseYield = Number(config.baseYield ?? 10);
  if (!Number.isFinite(baseYield) || baseYield <= 0) {
    throw new Error(`Placement "${id}" requires a positive numeric baseYield.`);
  }

  return {
    id,
    label: config.label ?? id,
    mode,
    baseYield,
    minDurationMs: Number(config.minDurationMs ?? (mode === 'watch' ? 10000 : mode === 'focus' ? 5000 : 0)),
    cooldownMs: Number(config.cooldownMs ?? (mode === 'find' ? 0 : 15000)),
    dailyCap: config.dailyCap != null ? Number(config.dailyCap) : null,
    requiresVisible: config.requiresVisible ?? true,
    uniquePerUser: config.uniquePerUser ?? (mode === 'find'),
    multiplier: Number(config.multiplier ?? 1.0),
    mediaUrl: config.mediaUrl ?? null,
    ctaText: config.ctaText ?? null,
    metadata: config.metadata ?? {}
  };
}

export function normalizePlacements(placements = {}) {
  const map = new Map();
  if (Array.isArray(placements)) {
    for (const p of placements) {
      if (!p || !p.id) throw new Error('Array placement entries must include an "id".');
      map.set(p.id, normalizePlacement(p.id, p));
    }
  } else {
    for (const [id, config] of Object.entries(placements)) {
      map.set(id, normalizePlacement(id, config));
    }
  }
  return map;
}
