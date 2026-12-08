// OT registry editor (SPEC §4.4). The join table turning (OT,TID) into origin metadata.
import { REF, findGame, findMark, gamesAlpha, NO_MARK } from '../data.js';
import { resolveOriginById } from '../compute.js';
import * as store from '../store.js';
import { el, clear, icon, dataTable, modal, alertDialog, confirmDialog } from '../dom.js';

// Row currently loaded into the form for editing (null = add mode).
let editing = null;

export function render(root) {
  clear(root);
  const wrap = el('div', { class: 'registry' });
  //wrap.appendChild(el('p', { class: 'muted' }, 'Every distinct trainer/source you\'ve caught from. A catch whose OT+TID isn\'t here shows origin N/A. The Origin icon and Mark default to the chosen game — override either by borrowing another game\'s.'));

  wrap.appendChild(el('div', { class: 'registry-head' }, [
    el('button', { class: 'btn primary', onclick: () => { editing = null; openForm(root); } }, '＋ Add trainer'),
  ]));

  const rows = store.state.ot_registry || [];
  const headers = ['OT', 'TID', 'Game', 'Origin', 'Mark', 'isMine', 'isGo', 'Profile', 'Description', ''];
  const body = rows.map((r) => {
    const o = resolveOriginById(r.id);
    return [
      { c: 'mono', v: r.ot },
      { c: 'mono', v: r.tid },
      el('td', {}, r.game || el('span', { class: 'muted' }, '—')),
      assetCell(o.iconUrl, r.icon_game),
      assetCell(o.markUrl, r.mark_id),
      r.is_mine ? '✓' : '',
      r.is_go ? 'GO' : '',
      { c: 'muted small', v: r.profile || '' },
      { c: 'muted small', v: r.description || '' },
      el('td', { class: 'row-actions' }, [
        el('button', { class: 'btn tiny', title: 'Edit', onclick: () => { editing = r; openForm(root); } }, '✎'),
        el('button', { class: 'btn tiny', title: 'Remove', onclick: () => removeRow(root, r) }, '✕'),
      ]),
    ];
  });
  wrap.appendChild(el('div', { class: 'table-wrap' }, dataTable(headers, body)));
  root.appendChild(wrap);
}

// Removing a row also clears every catch / Hall of Fame member linked to it (see
// store.removeOtEntry), so when it is in use the confirm says exactly what goes.
async function removeRow(root, r) {
  const refs = store.referencesToOt(r.id);
  const parts = [
    refs.species && `${refs.species} species`,
    refs.forms && `${refs.forms} form`,
    refs.regional && `${refs.regional} regional`,
    refs.hallOfFame && `${refs.hallOfFame} Hall of Fame`,
  ].filter(Boolean).join(', ');
  const msg = refs.total
    ? `${r.ot}/${r.tid} is used by ${refs.total} link${refs.total === 1 ? '' : 's'} (${parts}). Remove it and clear those links? Those Pokémon go back to “not owned” (Hall of Fame members stay, without an OT).`
    : `Remove ${r.ot}/${r.tid}?`;
  if (!(await confirmDialog(msg))) return;
  if (editing === r) editing = null;
  store.removeOtEntry(r.id);
  render(root);
}

// A table cell showing a resolved icon/mark image plus a note of what it was
// overridden from (a game id for the icon, a mark id for the mark) when set.
function assetCell(url, overrideLabel) {
  // Wrap icon + override note in one span so the card layout keeps them together
  // (icon immediately left of "↳ label") on the value side, not spread apart.
  return el('td', {}, el('span', { class: 'asset-val' }, [
    url ? icon(url, 'origin-icon', overrideLabel || '') : el('span', { class: 'muted' }, '—'),
    overrideLabel ? el('span', { class: 'muted small override-note' }, ` ↳ ${overrideLabel}`) : null,
  ]));
}

const GAME_LIST_ID = 'reg-game-list';

// Free-text game field with autocomplete for known games. Unlike the icon/mark
// overrides (which must borrow a known reference game), the recorded origin can
// be anything — e.g. "Event" or "???" — so this must not be a closed dropdown.
function gameInput(value) {
  return el('input', { class: 'ctrl', placeholder: 'Game', value: value || '', list: GAME_LIST_ID });
}

function gameOptions(selected, placeholder) {
  return el('select', { class: 'ctrl' }, [
    el('option', { value: '' }, placeholder),
    ...gamesAlpha().map((g) => el('option', { value: g.id, selected: g.id === selected ? '' : null }, g.id)),
  ]);
}

function markOptions(selected, placeholder) {
  return el('select', { class: 'ctrl' }, [
    el('option', { value: '' }, placeholder),
    el('option', { value: NO_MARK, selected: selected === NO_MARK ? '' : null }, '— mark: none —'),
    ...REF.marks.map((m) => el('option', { value: m.id, selected: m.id === selected ? '' : null }, m.id)),
  ]);
}

function labeled(text, control) {
  return el('label', { class: 'field' }, [el('span', { class: 'field-label' }, text), control]);
}

// Opens the add/edit form in a dialog — a row's edit action is one click away
// no matter how far down the (often long) table it is, instead of writing into
// a form pinned at the top that the user would have to scroll back up to reach.
function openForm(root) {
  const row = editing;
  openOtForm({
    row,
    onSaved: () => { editing = null; render(root); },
    onClose: () => { editing = null; },
  });
}

// The add/edit trainer dialog, shared with the "not in registry" prompt in Box View
// and Hall of Fame so linking a new trainer there uses exactly this form.
//   row       existing registry row to edit (omit to add)
//   prefill   starting values for an add (e.g. the OT/TID that was just typed)
//   onSaved   called with the saved row's id after a successful save
//   onClose   called whenever the dialog closes, saved or not
export function openOtForm({ row = null, prefill = null, onSaved, onClose, saveLabel } = {}) {
  const title = row ? `Edit ${row.ot}/${row.tid}` : 'Add / update trainer';
  const m = modal(title, [], onClose);
  m.box.classList.add('form-modal');
  m.box.querySelector('.modal-body').appendChild(buildForm(m, row, prefill || {}, onSaved, saveLabel));
}

function buildForm(m, editing, prefill, onSaved, saveLabel) {
  const p = editing || prefill;
  const ot = el('input', { class: 'ctrl', placeholder: 'OT', value: p.ot || '' });
  const tid = el('input', { class: 'ctrl', placeholder: 'TID', value: p.tid || '' });
  const game = gameInput(p.game);
  const mine = el('input', { type: 'checkbox', checked: p.is_mine ? '' : null });
  const go = el('input', { type: 'checkbox', checked: p.is_go ? '' : null });
  const profile = el('input', { class: 'ctrl', placeholder: 'Profile', value: p.profile && p.profile !== 'N/A' ? p.profile : '' });
  const desc = el('input', { class: 'ctrl wide', placeholder: 'Description', value: p.description || '' });
  const iconGame = gameOptions(p.icon_game, '— origin: from game —');
  const markId = markOptions(p.mark_id, '— mark: default —');

  // Live preview of the effective origin icon + mark for the current selections.
  const preview = el('span', { class: 'origin-preview' });
  const refresh = () => {
    clear(preview);
    const g = findGame(game.value);
    const ig = (iconGame.value && findGame(iconGame.value)) || g;
    const mark = markId.value === NO_MARK ? null
      : (markId.value && findMark(markId.value)) || (g ? findMark(g.mark_id) : null);
    preview.appendChild(el('span', { class: 'muted small' }, 'Effective: '));
    preview.appendChild(ig && ig.icon_url ? icon(ig.icon_url, 'origin-icon', ig.id) : el('span', { class: 'muted small' }, 'no icon '));
    preview.appendChild(mark && mark.icon_url ? icon(mark.icon_url, 'origin-icon', mark.id) : el('span', { class: 'muted small' }, ' no mark'));
  };
  [game, iconGame, markId].forEach((s) => s.addEventListener('change', refresh));

  const save = el('button', { class: 'btn primary', onclick: () => {
    if (!ot.value.trim() || !tid.value.trim()) { alertDialog('OT and TID are required.'); return; }
    const id = store.upsertOtEntry({
      ot: ot.value.trim(), tid: tid.value.trim(), game: game.value.trim(),
      is_mine: mine.checked, is_go: go.checked,
      profile: profile.value.trim() || 'N/A', description: desc.value.trim(),
      icon_game: iconGame.value || '', mark_id: markId.value || '',
    }, editing ? editing.id : null);
    // onSaved first: a caller resolving on onClose needs the id by then.
    if (onSaved) onSaved(id);
    m.close();
  } }, saveLabel || (editing ? 'Save changes' : 'Save'));

  const card = el('div', { class: 'add-form' }, [
    el('datalist', { id: GAME_LIST_ID }, gamesAlpha().map((g) => el('option', { value: g.id }))),
    el('div', { class: 'add-grid' }, [
      ot, tid, game,
      el('label', { class: 'toggle' }, [mine, el('span', {}, 'isMine')]),
      el('label', { class: 'toggle' }, [go, el('span', {}, 'isGo')]),
      profile, desc,
      labeled('Origin icon', iconGame), labeled('Origin mark', markId),
    ]),
    el('div', { class: 'form-foot' }, [
      preview,
      el('span', { class: 'spacer' }),
      el('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'),
      save,
    ]),
  ]);
  refresh();
  return card;
}
