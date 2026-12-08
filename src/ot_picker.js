// Shared by Box View and Hall of Fame: one row of the "multiple trainers match — pick
// one" dialog (selectDialog's renderRow).
import { findGame } from './data.js';
import { openOtForm } from './views/registry.js';
import { resolveOriginById } from './compute.js';
import { el, icon, modal } from './dom.js';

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

// Shown when an OT+TID typed into a Pokémon / Hall of Fame form matches no registry
// row. "Link" opens the same add-trainer dialog as the Registry tab, prefilled with
// the typed OT/TID, so the user can register it without leaving the form (a blank
// OT or TID is filled in there — the form requires both). Resolves the new row's
// id, or null if cancelled at either step.
export function offerAddOt(ot, tid) {
  return new Promise((resolve) => {
    let handedOff = false;
    const m = modal('Trainer not in registry', [
      el('p', {}, `OT "${ot}" / TID "${tid}" isn't in your trainer registry.
Add it now and link it to this Pokémon?`),
      el('div', { class: 'modal-actions' }, [
        el('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'),
        el('button', { class: 'btn primary', onclick: () => {
          handedOff = true;
          m.close();
          let saved = null;
          openOtForm({
            prefill: { ot, tid },
            saveLabel: 'Save & link',
            onSaved: (id) => { saved = id; },
            onClose: () => resolve(saved),
          });
        } }, 'Link'),
      ]),
    ], () => { if (!handedOff) resolve(null); });
  });
}
