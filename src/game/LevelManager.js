import { registry } from '../progress/registry.js';

// Thin facade used by the game scene/controller. All progression state lives in the
// ProgressStore (see cloud/ProgressStore.js); this module only adapts it for the game.
let store = null;

export const LevelManager = {
  bind(s) { store = s; },
  get levels() { return registry.levels; },
  get count() { return registry.count; },
  get(id) { return registry.byId(id); },
  isUnlocked(id) { return store ? store.isUnlocked(id) : id === registry.ids[0]; },
  // Save a completion; returns stats incl. whether it beat the previous best.
  complete(id, seconds, timelines) {
    const level = registry.byId(id);
    if (!store || !level) return { ok: false, stars: 0, record: false, best: null };
    const r = store.complete(id, { seconds, timelines, par: level.par });
    const l = store.level(id);
    return { ok: r.ok, stars: r.stars, record: r.record, best: l ? { seconds: l.bestSeconds, timelines: l.bestTimelines, stars: l.stars } : null };
  },
};
