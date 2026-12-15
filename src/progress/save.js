// Pure progression model. No browser, so it is unit-testable and
// shared by local storage and cloud sync.
//
// SINGLE SOURCE OF TRUTH: a save stores only *facts* (which levels were completed and
// their stats). "Unlocked", "current level" and "total progress" are always DERIVED
// from the level registry order, so adding levels 16-20 later unlocks them
// automatically and nothing is ever hardcoded.
//
// Every merge is monotonic (union / min / max): merging is commutative and idempotent,
// so an old device or an empty default can never overwrite newer progress.

export const SAVE_VERSION = 2;

export function emptySave() {
  return { v: SAVE_VERSION, levels: {}, playtime: 0, lastLevel: 0, lastPlayedAt: 0, updatedAt: 0 };
}

const num = (x, lo, hi, d = 0) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
const int = (x, lo, hi, d = 0) => Math.floor(num(x, lo, hi, d));

function cleanLevel(l) {
  const o = l && typeof l === 'object' ? l : {};
  return {
    done: o.done === true,
    bestSeconds: o.bestSeconds > 0 ? num(o.bestSeconds, 0.1, 100000, 0) : 0,
    bestTimelines: o.bestTimelines > 0 ? int(o.bestTimelines, 1, 1000, 0) : 0,
    stars: int(o.stars, 0, 3),
    attempts: int(o.attempts, 0, 1e6), // timelines used across all runs
    plays: int(o.plays, 0, 1e6),
  };
}

// Strip anything unknown / out of range and enforce sequential completion:
// a level can only be "done" if every level before it (registry order) is done.
export function sanitize(raw, ids) {
  const s = emptySave();
  const src = raw && typeof raw === 'object' ? raw : {};
  const lv = src.levels && typeof src.levels === 'object' ? src.levels : {};
  for (const key of Object.keys(lv)) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1 || id > 9999) continue;
    // unknown / future ids are KEPT (a newer client may have written them) but never affect derived state
    s.levels[id] = cleanLevel(lv[key]);
  }
  let open = true;
  for (const id of ids) {
    const l = s.levels[id];
    if (!l) { open = false; continue; }
    if (l.done && !open) l.done = false; // cannot be done before its predecessor
    if (!l.done) open = false;
  }
  s.playtime = num(src.playtime, 0, 1e9);
  s.lastLevel = Number.isInteger(src.lastLevel) && src.lastLevel > 0 && src.lastLevel < 10000 ? src.lastLevel : 0;
  s.lastPlayedAt = num(src.lastPlayedAt, 0, 8.64e15);
  s.updatedAt = num(src.updatedAt, 0, 8.64e15);
  return s;
}

// Old (v1) local format: { unlocked: N, best: { id: {seconds,timelines,stars} } }
// unlocked N  => levels 1..N-1 were completed; best[id] also proves completion.
export function migrateLegacy(raw, ids) {
  const s = emptySave();
  if (!raw || typeof raw !== 'object' || raw.v === SAVE_VERSION) return null;
  const unlocked = int(raw.unlocked, 1, 1e6, 1);
  const best = raw.best && typeof raw.best === 'object' ? raw.best : {};
  for (const id of ids) {
    const b = best[id];
    if (id < unlocked || b) {
      s.levels[id] = cleanLevel({
        done: true, bestSeconds: b?.seconds, bestTimelines: b?.timelines, stars: b?.stars ?? 1, plays: 1,
      });
    }
  }
  return sanitize(s, ids);
}

function mergeLevel(a, b) {
  const min = (x, y) => (x && y ? Math.min(x, y) : x || y);
  return {
    done: a.done || b.done,
    bestSeconds: min(a.bestSeconds, b.bestSeconds),
    bestTimelines: min(a.bestTimelines, b.bestTimelines),
    stars: Math.max(a.stars, b.stars),
    attempts: Math.max(a.attempts, b.attempts),
    plays: Math.max(a.plays, b.plays),
  };
}

// Monotonic merge of two sanitized saves.
export function merge(a, b, ids) {
  const out = emptySave();
  const all = [...new Set([...Object.keys(a.levels), ...Object.keys(b.levels)].map(Number))];
  for (const id of all) {
    const x = a.levels[id], y = b.levels[id];
    if (x && y) out.levels[id] = mergeLevel(x, y);
    else if (x || y) out.levels[id] = { ...(x || y) };
  }
  out.playtime = Math.max(a.playtime, b.playtime);
  const newer = a.lastPlayedAt >= b.lastPlayedAt ? a : b;
  out.lastLevel = newer.lastLevel;
  out.lastPlayedAt = Math.max(a.lastPlayedAt, b.lastPlayedAt);
  out.updatedAt = Math.max(a.updatedAt, b.updatedAt);
  return sanitize(out, ids);
}

// ---- derived views (never stored) -------------------------------------------
export const isDone = (s, id) => !!s.levels[id]?.done;
export function isUnlocked(s, id, ids) {
  const i = ids.indexOf(id);
  if (i < 0) return false;
  return i === 0 || isDone(s, ids[i - 1]);
}
export const completedCount = (s, ids) => ids.filter((id) => isDone(s, id)).length;
export const allDone = (s, ids) => ids.length > 0 && completedCount(s, ids) === ids.length;
// first level not yet completed, else the last level (everything finished)
export function frontier(s, ids) {
  return ids.find((id) => !isDone(s, id)) ?? ids[ids.length - 1];
}
export const highestUnlocked = (s, ids) => frontier(s, ids);
export const hasProgress = (s) => Object.values(s.levels).some((l) => l.done || l.plays > 0) || s.playtime > 0;

// ---- mutations (return a NEW save) -------------------------------------------
export function stars(par, timelines) {
  if (timelines <= par) return 3;
  if (timelines <= par + 1) return 2;
  return 1;
}

export function recordStart(s, id, ids, now = Date.now()) {
  if (!isUnlocked(s, id, ids)) return s;
  const l = { ...(s.levels[id] || cleanLevel({})) };
  l.plays += 1;
  return { ...s, levels: { ...s.levels, [id]: l }, lastLevel: id, lastPlayedAt: now, updatedAt: now };
}

export function recordCompletion(s, id, { seconds, timelines, par }, ids, now = Date.now()) {
  if (!isUnlocked(s, id, ids)) return { save: s, ok: false, stars: 0, record: false }; // locked => rejected
  const prev = s.levels[id] || cleanLevel({});
  const st = stars(par, timelines);
  const l = mergeLevel(prev, cleanLevel({
    done: true, bestSeconds: seconds, bestTimelines: timelines, stars: st,
    attempts: prev.attempts + Math.max(1, int(timelines, 1, 1000, 1)), plays: Math.max(prev.plays, 1),
  }));
  l.attempts = prev.attempts + Math.max(1, int(timelines, 1, 1000, 1));
  const record = !prev.done || st > prev.stars || (st === prev.stars && (!prev.bestSeconds || seconds < prev.bestSeconds));
  const next = {
    ...s, levels: { ...s.levels, [id]: l },
    playtime: s.playtime + num(seconds, 0, 3600),
    lastLevel: id, lastPlayedAt: now, updatedAt: now,
  };
  return { save: next, ok: true, stars: st, record };
}

// "Continue game": next unfinished level; if all done, the finale marker
export function continueTarget(s, ids) {
  const id = frontier(s, ids);
  return { id, finished: allDone(s, ids) };
}
