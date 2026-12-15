// Shared constants for the AFTERIMAGE simulation and renderer.
export const TILE = 32;
export const COLS = 24;
export const ROWS = 14;
export const WIDTH = COLS * TILE; // 768
export const HEIGHT = ROWS * TILE; // 448

export const TICKS_PER_SEC = 60;
export const DT = 1 / TICKS_PER_SEC;
export const TIMELINE_SECONDS = 30;
export const TIMELINE_TICKS = TIMELINE_SECONDS * TICKS_PER_SEC; // 1800
export const MIN_COMMIT_TICKS = 30; // an echo must record at least half a second

export const PLAYER_HALF = 9; // hitbox half-size in px
export const PLAYER_SPEED = 150; // px / s
export const PLAYER_SMOOTH = 0.3; // velocity smoothing per tick

export const BTN_RANGE = 30; // interaction radius for buttons (px)
export const PLATE_PAD = 4; // plate overlap tolerance (px)
export const EXIT_HOLD_TICKS = 14;

// input bitmask
export const IN = { L: 1, R: 2, U: 4, D: 8, ACT: 16, DIM: 32 };
export const REALITIES = ['A', 'B', 'C'];
export const GHOST_SPEED = 150; // px/s, used by corrupted-echo glitches
