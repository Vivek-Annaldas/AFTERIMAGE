// Data-driven level registry. Levels live in game/levels.js; chapters group them into
// story arcs. Adding levels 16-20 = append level objects (with chapter: 2) + a chapter
// entry. No other file needs to know how many levels exist.
import { LEVELS } from '../game/levels.js';

export const CHAPTERS = [
  { id: 1, name: 'The Facility', blurb: 'Escape the experiment.' },
  // { id: 2, name: '...', blurb: '...' }  <- future story arc
];

export const registry = {
  levels: LEVELS,
  ids: LEVELS.map((l) => l.id),
  get count() { return LEVELS.length; },
  byId: (id) => LEVELS.find((l) => l.id === id) || null,
  chapterOf: (l) => CHAPTERS.find((c) => c.id === (l.chapter || 1)) || CHAPTERS[0],
  chapters: () => CHAPTERS.filter((c) => LEVELS.some((l) => (l.chapter || 1) === c.id))
    .map((c) => ({ ...c, levels: LEVELS.filter((l) => (l.chapter || 1) === c.id) })),
};
