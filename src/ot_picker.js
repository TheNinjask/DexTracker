// Shared by Box View and Hall of Fame: one row of the "multiple trainers match — pick
// one" dialog (selectDialog's renderRow).
import { findGame } from './data.js';
import { resolveOriginById } from './compute.js';
import { el, icon } from './dom.js';

// OT/TID plus the row's own effective game + mark imagery, same resolution
// resolveOriginById uses everywhere else, so a duplicate ot+tid pair is still
// visually distinguishable.
export function otCandidateRow(c) {
  const o = resolveOriginById(c.id);
  // Game icon + text both come from whichever game the icon is actually sourced
  // from (icon_game override, falling back to the row's own game) — the same
  // source o.iconUrl resolves from, so label and icon never disagree even when
  // the row's own game field is blank but an override is set.
  const gameId = o.iconGame || c.game;
  const game = gameId ? findGame(gameId) : null;
  return [
    el('span', {}, `OT: ${c.ot}`),
    el('span', {}, `TID: ${c.tid}`),
    el('span', { class: 'select-field' }, ['Game:', game && game.icon_url ? icon(game.icon_url, 'origin-icon', gameId) : null, gameId || '—']),
    el('span', { class: 'select-field' }, ['Mark:', o.markUrl ? icon(o.markUrl, 'origin-icon', o.markCode || '') : null, o.markCode || '—']),
  ];
}
