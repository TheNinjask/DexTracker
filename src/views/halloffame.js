// Hall of Fame — champion teams grouped by run (SPEC §4.5 / §8).
// Each team is one champion run; the same game can have several distinct teams.
import { REF, spriteUrl, speciesName, findGame, gamesAlpha, findForm } from '../data.js';
import * as store from '../store.js';
import { resolveOriginById } from '../compute.js';
import { el, clear, icon, modal, alertDialog, confirmDialog, selectDialog } from '../dom.js';

// Form context: null = add a brand-new team; { type:'edit', row } edits a mon;
// { type:'add', team } adds a mon to an existing team.
let formCtx = null;

const GAME_LIST_ID = 'hof-game-list';
// Sentinel formSel value meaning "none of REF.forms' known forms for this
// species — let me type my own form name + form_code instead." Reserved; no
// real form_code may ever equal this (every real one starts with "-" or is "").
const CUSTOM_FORM = '__custom__';

// One row of the "pick a trainer" disambiguation dialog — OT/TID plus the row's
// own effective game + mark imagery, same resolution resolveOriginById uses
// everywhere else, so a duplicate ot+tid pair is still visually distinguishable.
function otCandidateRow(c) {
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

// A mon's sprite normally comes from HOME's own art (spriteUrl('home', shiny
// ? 'shiny' : 'normal', ...)) — these two selects let a specific mon override
// either half independently (e.g. show it in its LA-style art, or as an
// 'icon' instead of full art), same "— default —" placeholder pattern
// registry.js's gameOptions/markOptions use for per-row overrides. Falling
// back to 'home'/undefined when unset keeps every existing HOF row rendering
// exactly as before.
function sourceOptions(selected) {
  return el('select', { class: 'ctrl', title: 'Sprite source' }, [
    el('option', { value: '' }, 'Sprite: HOME (default)'),
    ...Object.keys(REF.imageSources).sort().map((s) => el('option', { value: s, selected: s === selected ? '' : null }, s)),
  ]);
}

let teamSeq = 0;
function newTeamId() { return `t_${Date.now().toString(36)}_${(teamSeq++).toString(36)}`; }

// Normalize a typed national number ("254", "0254", "#254") to the 4-digit key.
function padNat(v) {
  const digits = String(v || '').replace(/\D/g, '');
  return digits ? digits.padStart(4, '0') : '';
}

// Group rows into teams by team_id, preserving first-seen order. Each team's
// header info (game) comes from its first member.
function groupTeams(rows) {
  const order = [], byId = new Map();
  rows.forEach((r) => {
    const id = r.team_id || `g:${r.game || 'Unknown'}`;
    if (!byId.has(id)) { byId.set(id, { team_id: id, game: r.game, members: [] }); order.push(id); }
    byId.get(id).members.push(r);
  });
  return order.map((id) => byId.get(id));
}

export function render(root) {
  clear(root);
  const wrap = el('div', { class: 'hof' });

  wrap.appendChild(el('div', { class: 'hof-head' }, [
    el('button', { class: 'btn primary', onclick: () => { formCtx = null; openForm(root); } }, '＋ Add champion team'),
  ]));

  const teams = groupTeams(store.state.hall_of_fame || []);
  if (!teams.length) {
    wrap.appendChild(el('p', { class: 'muted' }, 'No Hall of Fame teams yet. Add your first champion team above.'));
  }

  teams.forEach((t) => {
    const card = el('div', { class: 'card hof-team' });
    const game = findGame(t.game);
    card.appendChild(el('div', { class: 'hof-team-head' }, [
      el('h3', { class: 'hof-title' }, [
        game && game.icon_url ? icon(game.icon_url, 'src-icon', t.game) : null,
        el('span', {}, t.game || 'Unknown'),
      ]),
      t.members.length >= 6
        ? el('span', { class: 'muted small', title: 'A team can hold at most 6 Pokémon' }, 'Full (6/6)')
        : el('button', { class: 'btn tiny', title: 'Add Pokémon to this team',
            onclick: () => { formCtx = { type: 'add', team: t }; openForm(root); } }, '＋ Add'),
    ]));
    const team = el('div', { class: 'hof-roster' });
    t.members.forEach((m, mi) => {
      const o = resolveOriginById(m.ot_id);
      team.appendChild(el('div', { class: 'hof-mon' }, [
        el('div', { class: 'hof-mon-actions' }, [
          el('button', { class: 'btn tiny', title: 'Move earlier', disabled: mi === 0 || null, onclick: () => { store.swapHofEntries(m, t.members[mi - 1]); render(root); } }, '◀'),
          el('button', { class: 'btn tiny', title: 'Move later', disabled: mi === t.members.length - 1 || null, onclick: () => { store.swapHofEntries(m, t.members[mi + 1]); render(root); } }, '▶'),
          el('button', { class: 'btn tiny', title: 'Edit', onclick: () => { formCtx = { type: 'edit', row: m }; openForm(root); } }, '✎'),
          el('button', { class: 'btn tiny', title: 'Remove', onclick: async () => { if (await confirmDialog(`Remove ${m.nickname || m.species} from ${t.game}?`)) { if (formCtx && formCtx.row === m) formCtx = null; store.removeHofEntry(m); render(root); } } }, '✕'),
        ]),
        el('img', { class: 'hof-img', loading: 'lazy', src: spriteUrl(m.sprite_source || 'home', m.sprite_variant || (m.shiny ? 'shiny' : 'normal'), m.national_no, m.form_code || ''), alt: m.species }),
        el('div', { class: 'hof-name' }, [
          m.nickname || m.species,
          m.shiny ? el('span', { class: 'badge shiny' }, '✦') : null,
        ]),
        el('div', { class: 'muted small' }, `#${parseInt(m.national_no, 10)} · ${m.form ? m.form + ' ' : ''}${m.species}`),
        el('div', { class: 'muted small' }, `OT ${o.ot || '—'} / ${o.tid || '—'}`),
        o.markUrl ? icon(o.markUrl, 'cell-mark inline', o.markCode || '') : null,
      ]));
    });
    card.appendChild(team);
    wrap.appendChild(card);
  });

  root.appendChild(wrap);
}

// Opens the add/edit form in a dialog, same pattern as the OT Registry — a
// row's edit action is one click away no matter how far down the table it
// is, instead of an inline form pinned to a fixed spot.
function openForm(root) {
  const editing = formCtx && formCtx.type === 'edit' ? formCtx.row : null;
  const addTeam = formCtx && formCtx.type === 'add' ? formCtx.team : null;
  const title = editing ? `Edit ${editing.nickname || editing.species || ''}`
    : addTeam ? `Add to ${addTeam.game || 'team'}`
    : 'Add champion team';
  const m = modal(title, [], () => { formCtx = null; });
  m.box.classList.add('form-modal');
  m.box.querySelector('.modal-body').appendChild(buildForm(root, m));
}

function buildForm(root, m) {
  const editing = formCtx && formCtx.type === 'edit' ? formCtx.row : null;
  const addTeam = formCtx && formCtx.type === 'add' ? formCtx.team : null;
  // Prefill from the edited row, or from the team we're adding to.
  const p = editing || addTeam || {};

  // Prefilled OT/TID text comes from the linked registry row — editing a mon
  // resolves its own ot_id, adding to an existing team resolves the team's first
  // member's (teammates are almost always the same trainer).
  const prefillOrigin = editing ? resolveOriginById(editing.ot_id)
    : (addTeam && addTeam.members.length ? resolveOriginById(addTeam.members[0].ot_id) : null);

  const game = el('input', { class: 'ctrl', placeholder: 'Game', value: p.game || '', list: GAME_LIST_ID });
  const nat = el('input', { class: 'ctrl', placeholder: 'Nat #', value: editing && editing.national_no ? String(parseInt(editing.national_no, 10)) : '' });
  const nickname = el('input', { class: 'ctrl', placeholder: 'Nickname (optional)', value: (editing && editing.nickname) || '' });
  const ot = el('input', { class: 'ctrl', placeholder: 'OT', value: (prefillOrigin && prefillOrigin.ot) || '' });
  const tid = el('input', { class: 'ctrl', placeholder: 'TID', value: (prefillOrigin && prefillOrigin.tid) || '' });
  const formSel = el('select', { class: 'ctrl', title: 'Form' });
  const shiny = el('input', { type: 'checkbox', checked: editing && editing.shiny ? '' : null });
  const spriteSource = sourceOptions((editing && editing.sprite_source) || '');
  const spriteVariant = el('select', { class: 'ctrl', title: 'Sprite variant' });

  // A row's form_code was saved against a known REF.forms entry unless it's
  // set but no such entry exists for this species — e.g. an event/exclusive
  // form not yet catalogued in reference data. That's what "custom" means.
  const existingFormObj = editing && editing.form_code
    ? findForm(editing.national_no, editing.form_code, editing.form, editing.form_code_base) : null;
  const isCustomForm = !!(editing && editing.form_code && !existingFormObj);
  const customName = el('input', { class: 'ctrl', placeholder: 'Custom form name (e.g. Alolan)', value: isCustomForm ? (editing.form || '') : '' });
  const customCode = el('input', { class: 'ctrl', placeholder: 'Custom form code (e.g. -alola)', value: isCustomForm ? (editing.form_code || '') : '' });
  // display:contents so these two flow as ordinary .add-grid siblings when
  // shown, rather than nesting their own box — toggled off entirely (not
  // just visually hidden) so a hidden custom-code input can never silently
  // override the real selected form on save.
  const customRow = el('div', { style: 'display:contents' }, [customName, customCode]);
  const syncCustomVisibility = () => { customRow.style.display = formSel.value === CUSTOM_FORM ? 'contents' : 'none'; };

  // Option values are indexes into shownForms, not form_codes: two catalogued forms
  // can share a form_code (Zygarde 10%, Toxtricity Gigantamax), and a duplicate
  // value would make the second one impossible to select.
  let shownForms = [];
  const selectedForm = () => (formSel.value === '' || formSel.value === CUSTOM_FORM ? null : shownForms[Number(formSel.value)] || null);

  // The effective form_code: the typed custom one when "— custom form —" is
  // selected, otherwise the selected catalogued form's (none = base form).
  const effectiveFormCode = () => (formSel.value === CUSTOM_FORM ? customCode.value.trim() : (selectedForm() ? selectedForm().form_code : ''));

  // The available forms depend on the national number, so the dropdown is rebuilt
  // whenever it changes. The current selection is preserved if still valid.
  // `prefer` is '' (base form), CUSTOM_FORM or a REF.forms entry.
  // Always includes "Base form" and "— custom form —" regardless of whether
  // this species has any catalogued forms, so a custom entry is never blocked
  // by reference data simply not knowing about a form yet.
  const rebuildForms = (prefer) => {
    const key = padNat(nat.value);
    const keep = prefer !== undefined ? prefer : (formSel.value === CUSTOM_FORM ? CUSTOM_FORM : selectedForm());
    shownForms = key ? REF.forms.filter((f) => f.national_no === key) : [];
    clear(formSel);
    formSel.appendChild(el('option', { value: '' }, 'Base form'));
    shownForms.forEach((f, i) => {
      // Same label twice (Toxtricity's Amped/Low Key Gigantamax): tell them apart by base form.
      const dup = f.form_code_base && shownForms.some((o) => o !== f && o.form === f.form);
      formSel.appendChild(el('option', { value: String(i), selected: f === keep ? '' : null },
        dup ? `${f.form} (base ${f.form_code_base})` : f.form));
    });
    formSel.appendChild(el('option', { value: CUSTOM_FORM, selected: keep === CUSTOM_FORM ? '' : null }, '— custom form —'));
  };

  // Which variants show up depends on the chosen source — e.g. SWSH only has
  // normal/shiny, not art/icon/box — so the list is rebuilt whenever the
  // source changes, same dependent-dropdown pattern as rebuildForms above.
  const rebuildVariants = (preferValue) => {
    const variants = Object.keys(REF.imageSources[spriteSource.value || 'home'] || {});
    const keep = preferValue != null ? preferValue : spriteVariant.value;
    clear(spriteVariant);
    spriteVariant.appendChild(el('option', { value: '' }, 'Variant: auto (Shiny toggle)'));
    variants.forEach((v) => spriteVariant.appendChild(el('option', { value: v, selected: v === keep ? '' : null }, v)));
  };

  // Live preview of the resolved species + sprite for the typed national number.
  const preview = el('span', { class: 'origin-preview' });
  const refresh = () => {
    rebuildForms();
    rebuildVariants();
    syncCustomVisibility();
    clear(preview);
    const key = padNat(nat.value);
    const name = key ? speciesName(key) : '';
    const source = spriteSource.value || 'home';
    const variant = spriteVariant.value || (shiny.checked ? 'shiny' : 'normal');
    if (key) preview.appendChild(el('img', { class: 'hof-img preview', src: spriteUrl(source, variant, key, effectiveFormCode()), alt: name }));
    preview.appendChild(el('span', { class: 'muted small' }, key ? `#${parseInt(key, 10)} ${name}` : 'Enter a national number'));
  };
  nat.addEventListener('input', refresh);
  formSel.addEventListener('change', refresh);
  shiny.addEventListener('change', refresh);
  spriteSource.addEventListener('change', refresh);
  spriteVariant.addEventListener('change', refresh);
  customName.addEventListener('input', refresh);
  customCode.addEventListener('input', refresh);

  const save = el('button', { class: 'btn primary', onclick: async () => {
    const key = padNat(nat.value);
    if (!key) { alertDialog('A national number is required.'); return; }
    if (!game.value.trim()) { alertDialog('A game is required.'); return; }
    if (addTeam) {
      const count = (store.state.hall_of_fame || []).filter((r) => (r.team_id || `g:${r.game || 'Unknown'}`) === addTeam.team_id).length;
      if (count >= 6) { alertDialog('A team can hold at most 6 Pokémon.'); return; }
    }
    if (formSel.value === CUSTOM_FORM && !customCode.value.trim()) { alertDialog('Enter a custom form code (or pick an existing form / Base form).'); return; }
    const species = speciesName(key);
    const isCustom = formSel.value === CUSTOM_FORM;
    const formCode = effectiveFormCode();
    const formObj = isCustom ? null : selectedForm();
    // Ownership only ever links to an existing OT Registry entry — same
    // match/disambiguate/block flow as the Box detail panel.
    const finish = (otId) => {
      const fields = {
        game: game.value.trim(),
        national_no: key,
        name: species,
        species,
        nickname: nickname.value.trim() || null,
        ot_id: otId,
        form: isCustom ? customName.value.trim() : (formObj ? formObj.form : ''),
        form_code: formCode,
        // Only the catalogued forms that share a form_code need this to be told apart.
        form_code_base: formObj && formObj.form_code_base ? formObj.form_code_base : null,
        shiny: shiny.checked,
        sprite_source: spriteSource.value || '',
        sprite_variant: spriteVariant.value || '',
      };
      if (editing) {
        store.updateHofEntry(editing, fields);
      } else {
        // Reuse the target team's id when adding to one; otherwise start a new team.
        fields.team_id = addTeam ? addTeam.team_id : newTeamId();
        store.addHofEntry(fields);
      }
      formCtx = null;
      m.close();
      render(root);
    };
    const otVal = ot.value.trim(), tidVal = tid.value.trim();
    if (!otVal && !tidVal) { finish(null); return; }
    const candidates = store.matchOtEntries(otVal, tidVal);
    if (candidates.length === 1) { finish(candidates[0].id); return; }
    if (candidates.length > 1) {
      const picked = await selectDialog('Multiple trainers match — pick one', candidates, otCandidateRow);
      if (picked) finish(picked.id);
      return;
    }
    alertDialog(`OT "${otVal}" / TID "${tidVal}" isn't in your trainer registry.\nAdd it in the Registry tab first.`);
  } }, editing ? 'Save changes' : 'Add to Hall of Fame');

  const card = el('div', { class: 'add-form' }, [
    el('datalist', { id: GAME_LIST_ID }, gamesAlpha().map((g) => el('option', { value: g.id }))),
    el('div', { class: 'add-grid' }, [
      game, nat, formSel, nickname, ot, tid,
      el('label', { class: 'toggle' }, [shiny, el('span', {}, '✦ Shiny')]),
      spriteSource, spriteVariant,
      customRow,
    ]),
    el('div', { class: 'form-foot' }, [
      preview,
      el('span', { class: 'spacer' }),
      el('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'),
      save,
    ]),
  ]);
  rebuildForms(isCustomForm ? CUSTOM_FORM : (existingFormObj || ''));
  rebuildVariants(editing && editing.sprite_variant ? editing.sprite_variant : '');
  refresh();
  return card;
}
