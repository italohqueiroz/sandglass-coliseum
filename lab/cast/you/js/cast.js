// The one switch: which nomad stands on the skeleton. Every figure answers to the same calls: upload(R), reset(S), event(e, S), step(S), draw(R, S, x, y, al, alV, UI).
import { loadFigure, Zahra, HOLD } from './zahra.js';
import { You } from './you.js';
export const FIGURES = { you: { cls: You, art: '../art/' }, zahra: { cls: Zahra, art: '../art/zahra/' } };
export const createFigure = who => { const f = FIGURES[who] || FIGURES.you; return loadFigure(f.cls, f.art, FIGURES[who] ? who : 'you'); };
export { HOLD };
