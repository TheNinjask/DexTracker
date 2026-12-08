// Savefile state: all user-created data (SPEC §10). Lives in localStorage,
// importable/exportable as one portable JSON document. Never bundled with the app.
// Deliberately independent of data.js: migrations below never read live reference
// data (REF.games etc.) or call its helpers (findGame etc.) — that data's shape and
// content can both change later (a game can be renamed in the Dev tab, a field can
// be restructured), but a migration must keep transforming old savefiles exactly as
// it did the day it was written. Each migration instead bakes in whatever frozen
// snapshot of reference data it actually needs, as a literal constant.

const LS_KEY = 'dextracker.savefile.v1';
export const SCHEMA_VERSION = 4;

// Pure, dependency-free id generator (no reference-data or app-logic coupling) —
// safe to use identically from both live code and migrations.
function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `id_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((fn) => fn(state)); }

// The Dev tab (and the Pal Park slot editor) are gated on the loaded savefile opting in.
export function devOn() { return !!(state.meta && state.meta.dev_mode); }

export function emptySave() {
  return {
    meta: {
      schema_version: SCHEMA_VERSION,
    },
    species_ownership: [],
    form_ownership: [],
    per_game_ownership: {},
    ot_registry: [],
    hall_of_fame: [],
    switch_profiles: [],
    cooking_recipes: [],
    challenges_completed: [],
    research_mons_completed: [],
    pla_research_counts: {},
  };
}

export let state = emptySave();

// ---- Indexes rebuilt on load/import for O(1) lookups ----
const index = {
  species: new Map(),   // national_no -> ownership row
  forms: new Map(),     // key -> ownership row
  perGame: new Map(),   // dexId -> Map(national_no -> row)
  otById: new Map(),    // id -> registry row (ot/tid are descriptive, not a key — duplicates are allowed)
  challengesDone: new Set(), // "<challengeId>::<tierIndex>"
  monsDone: new Set(),       // "<researchTaskId>::<pokemonIndex>"
};

// formCodeBase disambiguates forms sharing an identical form_code + form (e.g.
// Gigantamax Toxtricity); appended only when present so old keys stay unchanged.
export function formKey(nat, formCode, form, formCodeBase) {
  return `${nat || ''}|${formCode || ''}|${form || ''}${formCodeBase ? `|${formCodeBase}` : ''}`;
}
function reindex() {
  index.species.clear();
  index.forms.clear();
  index.perGame.clear();
  index.otById.clear();
  index.challengesDone.clear();
  index.monsDone.clear();
  (state.species_ownership || []).forEach((r) => index.species.set(r.national_no, r));
  (state.form_ownership || []).forEach((r) => index.forms.set(formKey(r.national_no, r.form_code, r.form, r.form_code_base), r));
  Object.entries(state.per_game_ownership || {}).forEach(([dexId, rows]) => {
    const m = new Map();
    (rows || []).forEach((r) => m.set(r.national_no, r));
    index.perGame.set(dexId, m);
  });
  (state.ot_registry || []).forEach((r) => index.otById.set(r.id, r));
  (state.challenges_completed || []).forEach((k) => index.challengesDone.add(k));
  (state.research_mons_completed || []).forEach((k) => index.monsDone.add(k));
}

export function load() {
  let loadError = null;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const { data, fromVersion, updated } = updateSaveFile(parsed);
      state = normalize(data);
      reindex();
      // Persist the migrated shape right away so localStorage itself moves off the
      // old schema — otherwise every future load would see v1 again and re-offer
      // the backup prompt on every visit instead of just once.
      if (updated) persist();
      return { hadSave: true, updateInfo: updated ? { fromVersion, toVersion: SCHEMA_VERSION, backupJson: raw } : null, loadError: null };
    }
  } catch (e) {
    console.warn('Failed to load savefile from localStorage', e);
    // Starting empty means the next commit() overwrites the stored value, so keep
    // the unreadable one in the rollback slot first (e.g. saved by a newer app).
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) { localStorage.setItem(PREV_KEY, raw); loadError = e.message; }
    } catch {}
  }
  state = emptySave();
  reindex();
  return { hadSave: false, updateInfo: null, loadError };
}

export function persist() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch (e) { console.warn('Failed to persist savefile', e); }
}

// v1 -> v2: ot_registry's mark override now points at a mark id (REF.marks)
// directly instead of a game id whose mark got borrowed. This table is a frozen
// snapshot of REF.games' id -> mark_id mapping as it stood the day this migration
// was written (captured from reference_data.json, not read live) — a game can be
// renamed or re-keyed in the Dev tab at any point afterward without affecting how
// old v1 saves get translated.
const V1_GAME_MARK_ID = {
  'Go': 'GO', 'Home/Go': 'GO', 'Scarlet': 'SV', 'Violet': 'SV', 'Legends: Arceus': 'LA',
  'Brilliant Diamond': 'BDSP', 'Shining Pearl': 'BDSP', 'Shield': 'SWSH', 'Sword': 'SWSH',
  "Let's Go Eevee": 'LGPE', 'Ultra Sun': 'USUM', 'Sun': 'SM', 'Alpha Sapphire': 'ORAS',
  'Y': 'XY', 'White 2': '', 'White': '', 'Heart Gold': '', 'Soul Silver': '', 'Platinum': '',
  'Emerald': '', 'Silver': 'GS', 'Yellow': 'RBY', 'Home': '', 'Bank': '', 'Home(PLA)': 'LA',
  'Home(BDSP)': 'BDSP', 'Home(SV)': 'SV', 'Event(SwSh)': 'SWSH', 'Home(SwSh)': 'SWSH',
  'Home(LGPE)': 'LGPE', "Let's Go Pikachu": 'LGPE', 'Legends: ZA': 'LZA', 'HOME (PLZA)': 'LZA',
};
function migrateV1toV2(data) {
  return {
    ...data,
    ot_registry: (data.ot_registry || []).map((r) => {
      if (!('mark_game' in r)) return r;
      const { mark_game, ...rest } = r;
      return { ...rest, mark_id: mark_game ? (V1_GAME_MARK_ID[mark_game] ?? '') : '' };
    }),
  };
}

// v2 -> v3: every ot_registry row gets a stable unique id, and every place that
// records *whose* a catch is (species/form/per-game ownership, Hall of Fame)
// references that id instead of duplicating raw ot/tid text. Any ot/tid pair
// found in those tables with no matching registry row gets one auto-created here
// (grandfathering historical data) — self-contained, no calls into live
// getOtEntry/matchOtEntries, since migrations must not depend on logic that can
// change shape later.
function migrateV2toV3(data) {
  const registry = (data.ot_registry || []).map((r) => ('id' in r ? r : { id: newId(), ...r }));
  const byKey = new Map(registry.map((r) => [`${(r.ot || '').trim()}|${(r.tid || '').trim()}`, r]));
  const resolve = (ot, tid, fallbackIsMine) => {
    const o = (ot || '').trim(), t = (tid || '').trim();
    if (!o && !t) return null;
    const key = `${o}|${t}`;
    let row = byKey.get(key);
    if (!row) {
      row = { id: newId(), ot: o, tid: t, is_mine: fallbackIsMine !== undefined ? fallbackIsMine : true,
        is_go: false, profile: 'N/A', game: '', description: '' };
      registry.push(row);
      byKey.set(key, row);
    }
    return row.id;
  };
  const migrateSlots = (rows) => (rows || []).map((r) => {
    const out = { ...r };
    ['normal', 'shiny'].forEach((k) => {
      if (!out[k]) return;
      const id = resolve(out[k].ot, out[k].tid);
      if (id) out[k] = { ot_id: id }; else delete out[k];
    });
    return out;
  });
  return {
    ...data,
    ot_registry: registry,
    species_ownership: migrateSlots(data.species_ownership),
    form_ownership: migrateSlots(data.form_ownership),
    per_game_ownership: Object.fromEntries(Object.entries(data.per_game_ownership || {}).map(
      ([dexId, rows]) => [dexId, (rows || []).map((r) => {
        const { ot, tid, is_mine, ...rest } = r;
        return { ...rest, ot_id: resolve(ot, tid, is_mine), is_mine };
      })]
    )),
    hall_of_fame: (data.hall_of_fame || []).map((r) => {
      const { ot, tid, ...rest } = r;
      return { ...rest, ot_id: resolve(ot, tid) };
    }),
  };
}

// v3 -> v4: reference_data.json gave FireRed/LeafGreen a shared "FRLG" mark
// (game.mark_id went from null to 'FRLG' — see the a1d49d7 reference-data
// update). Any ot_registry row still deferring to its game's default mark
// (mark_id unset) for one of those two games rendered no mark before that
// change — pin it to the explicit "no mark" sentinel ('none', compute.js's
// NO_MARK, baked in literally per this file's no-live-reference-data rule)
// so it keeps looking the same instead of suddenly picking up the new mark.
function migrateV3toV4(data) {
  return {
    ...data,
    ot_registry: (data.ot_registry || []).map((r) => {
      if (r.mark_id) return r; // already has its own explicit override
      if (r.game !== 'FireRed' && r.game !== 'LeafGreen') return r;
      return { ...r, mark_id: 'none' };
    }),
  };
}

// Version-gated migration entry point. `obj.meta.schema_version` missing entirely
// means pre-versioning data — treated as v1. Chains forward to SCHEMA_VERSION so a
// save several versions behind still ends up fully current in one call.
export function updateSaveFile(obj) {
  const fromVersion = (obj.meta && obj.meta.schema_version) || 1;
  // normalize() below only copies fields this build knows and re-stamps the
  // current version, so a save from a newer app would silently lose its newer
  // fields (and could then be synced back that way). Refuse instead.
  if (fromVersion > SCHEMA_VERSION) {
    throw new Error(`This savefile was made by a newer DexTracker (schema v${fromVersion}, this app understands up to v${SCHEMA_VERSION}). Update the app first.`);
  }
  let data = obj;
  if (fromVersion < 2) data = migrateV1toV2(data);
  if (fromVersion < 3) data = migrateV2toV3(data);
  if (fromVersion < 4) data = migrateV3toV4(data);
  return { data, fromVersion, updated: fromVersion < SCHEMA_VERSION };
}

function normalize(obj) {
  const base = emptySave();
  return {
    meta: { ...(obj.meta || base.meta), schema_version: SCHEMA_VERSION },
    species_ownership: obj.species_ownership || [],
    form_ownership: obj.form_ownership || [],
    per_game_ownership: obj.per_game_ownership || {},
    ot_registry: obj.ot_registry || [],
    // A HoF "team" is one champion run. Legacy rows had no team_id, so distinct
    // runs of the same game collapsed together — group those by game so they keep
    // their old appearance, while new rows carry a unique team_id.
    hall_of_fame: (obj.hall_of_fame || []).map((r) => (r.team_id ? r : { ...r, team_id: `g:${r.game || 'Unknown'}` })),
    switch_profiles: obj.switch_profiles || [],
    cooking_recipes: obj.cooking_recipes || [],
    challenges_completed: obj.challenges_completed || [],
    research_mons_completed: obj.research_mons_completed || [],
    pla_research_counts: obj.pla_research_counts || {},
  };
}

// Top-level tables a savefile can carry and the JSON type each must have. Used to
// tell a real savefile from any other JSON file (an array, reference_data.json, …),
// which would otherwise "migrate" into an empty save and overwrite the real one.
const TABLE_TYPES = {
  species_ownership: 'array', form_ownership: 'array', ot_registry: 'array',
  hall_of_fame: 'array', switch_profiles: 'array', cooking_recipes: 'array',
  challenges_completed: 'array', research_mons_completed: 'array',
  per_game_ownership: 'object', pla_research_counts: 'object',
};
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// Throws a user-readable Error unless `obj` looks like a DexTracker savefile this
// build can read. Pure: touches no state, so callers run it before confirming.
export function validateSave(obj) {
  if (!isPlainObject(obj)) throw new Error('This file is not a DexTracker savefile (expected a JSON object).');
  if (obj.meta !== undefined && !isPlainObject(obj.meta)) throw new Error('Savefile "meta" must be an object.');
  const v = obj.meta && obj.meta.schema_version;
  if (v !== undefined && (!Number.isInteger(v) || v < 1)) throw new Error(`Savefile has an invalid schema_version (${JSON.stringify(v)}).`);
  if (v > SCHEMA_VERSION) {
    throw new Error(`This savefile was made by a newer DexTracker (schema v${v}, this app understands up to v${SCHEMA_VERSION}). Update the app first.`);
  }
  const present = Object.keys(TABLE_TYPES).filter((k) => obj[k] !== undefined);
  if (!present.length) throw new Error('This file is not a DexTracker savefile (none of the expected tables were found).');
  present.forEach((k) => {
    const ok = TABLE_TYPES[k] === 'array' ? Array.isArray(obj[k]) : isPlainObject(obj[k]);
    if (!ok) throw new Error(`Savefile table "${k}" must be ${TABLE_TYPES[k] === 'array' ? 'a list' : 'an object'}.`);
  });
}

// One-line description of a (validated) savefile, shown before it replaces local data.
export function summarizeSave(obj) {
  const n = (k) => (Array.isArray(obj[k]) ? obj[k].length : 0);
  const games = Object.values(obj.per_game_ownership || {}).reduce((a, r) => a + (Array.isArray(r) ? r.length : 0), 0);
  return `${n('species_ownership')} species, ${n('form_ownership')} forms, ${games} regional entries, ${n('ot_registry')} OT entries, ${n('hall_of_fame')} Hall of Fame members, ${n('switch_profiles')} profiles`;
}

// One-slot rollback: whatever is about to be replaced (import, sync, New) is kept
// under a second localStorage key so a mistaken replace can be undone from the
// Data menu. Restoring goes through importSave, so it swaps current and previous.
const PREV_KEY = 'dextracker.savefile.prev';
function stashPrevious() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) localStorage.setItem(PREV_KEY, raw);
  } catch (e) { console.warn('Failed to keep a rollback copy of the savefile', e); }
}
export function hasPrevSave() {
  try { return !!localStorage.getItem(PREV_KEY); } catch { return false; }
}
export function restorePrevSave() {
  const raw = localStorage.getItem(PREV_KEY);
  if (!raw) throw new Error('There is no previous savefile to restore.');
  return importSave(JSON.parse(raw));
}

export function importSave(obj) {
  validateSave(obj);
  // Migrate first: if it throws, nothing has been touched yet.
  const { data, fromVersion, updated } = updateSaveFile(obj);
  const next = normalize(data);
  stashPrevious();
  state = next;
  reindex();
  persist();
  emit();
  return updated ? { fromVersion, toVersion: SCHEMA_VERSION, backupJson: JSON.stringify(obj) } : null;
}

export function resetSave() {
  stashPrevious();
  state = emptySave();
  reindex();
  persist();
  emit();
}

export function exportSave() {
  return JSON.stringify(state, null, 2);
}

// Called after a mutation: persist + notify (without rebuilding the whole index
// unless structure changed). Use touch() for in-place edits.
export function commit({ reindex: doReindex = false } = {}) {
  if (doReindex) reindex();
  persist();
  emit();
}

// ---- Ownership accessors ----
export function isOwned(slot) {
  return !!(slot && slot.ot_id);
}

export function getSpeciesRow(nat) { return index.species.get(nat); }
export function getSpeciesSlot(nat, shiny) {
  const r = index.species.get(nat);
  if (!r) return null;
  return shiny ? r.shiny : r.normal;
}

export function setSpeciesSlot(nat, shiny, otId) {
  let r = index.species.get(nat);
  if (!r) {
    r = { national_no: nat };
    state.species_ownership.push(r);
    index.species.set(nat, r);
  }
  const key = shiny ? 'shiny' : 'normal';
  if (!otId) delete r[key];
  else r[key] = { ot_id: otId };
  commit();
}

export function getFormSlot(nat, formCode, form, shiny, formCodeBase) {
  const r = index.forms.get(formKey(nat, formCode, form, formCodeBase));
  if (!r) return null;
  return shiny ? r.shiny : r.normal;
}
export function setFormSlot(nat, formCode, form, shiny, otId, formCodeBase) {
  const k = formKey(nat, formCode, form, formCodeBase);
  let r = index.forms.get(k);
  if (!r) {
    r = { national_no: nat, form, form_code: formCode };
    if (formCodeBase) r.form_code_base = formCodeBase;
    state.form_ownership.push(r);
    index.forms.set(k, r);
  }
  const key = shiny ? 'shiny' : 'normal';
  if (!otId) delete r[key];
  else r[key] = { ot_id: otId };
  commit();
}

export function getPerGameRow(dexId, nat) {
  const m = index.perGame.get(dexId);
  return m ? m.get(nat) : null;
}
export function setPerGameSlot(dexId, nat, regionalNo, otId, isMine) {
  let m = index.perGame.get(dexId);
  if (!m) {
    m = new Map();
    index.perGame.set(dexId, m);
    state.per_game_ownership[dexId] = state.per_game_ownership[dexId] || [];
  }
  let r = m.get(nat);
  if (!otId) {
    if (r) {
      state.per_game_ownership[dexId] = state.per_game_ownership[dexId].filter((x) => x !== r);
      m.delete(nat);
    }
    commit();
    return;
  }
  if (!r) {
    r = { national_no: nat, regional_no: regionalNo };
    state.per_game_ownership[dexId] = state.per_game_ownership[dexId] || [];
    state.per_game_ownership[dexId].push(r);
    m.set(nat, r);
  }
  r.ot_id = otId;
  r.is_mine = !!isMine;
  commit();
}

// ---- Hall of Fame ----
// Rows have no stable key, so callers pass the row reference itself to edit/remove.
export function addHofEntry(entry) {
  state.hall_of_fame = state.hall_of_fame || [];
  state.hall_of_fame.push(entry);
  commit();
}
export function updateHofEntry(row, patch) {
  if (!row) return;
  Object.assign(row, patch);
  commit();
}
export function removeHofEntry(row) {
  state.hall_of_fame = (state.hall_of_fame || []).filter((x) => x !== row);
  commit();
}
// Swap two rows' positions in the flat list. Teams are derived by grouping that
// list in order, so swapping two same-team members reorders them within the team
// without disturbing other teams.
export function swapHofEntries(a, b) {
  const arr = state.hall_of_fame || [];
  const ia = arr.indexOf(a), ib = arr.indexOf(b);
  if (ia < 0 || ib < 0 || ia === ib) return;
  [arr[ia], arr[ib]] = [arr[ib], arr[ia]];
  commit();
}

// ---- Cooking recipes ----
export function addRecipe(recipe) {
  state.cooking_recipes = state.cooking_recipes || [];
  state.cooking_recipes.push(recipe);
  commit();
}
export function removeRecipe(i) {
  if (!state.cooking_recipes || i < 0 || i >= state.cooking_recipes.length) return;
  state.cooking_recipes.splice(i, 1);
  commit();
}

// ---- Switch profiles ----
// Rows have no stable key (a profile name can span several games), so callers
// pass the row reference itself to edit/remove.
export function addProfile(entry) {
  state.switch_profiles = state.switch_profiles || [];
  state.switch_profiles.push(entry);
  commit();
}
export function updateProfile(row, patch) {
  if (!row) return;
  Object.assign(row, patch);
  commit();
}
export function removeProfile(row) {
  state.switch_profiles = (state.switch_profiles || []).filter((x) => x !== row);
  commit();
}

export function getOtEntryById(id) { return index.otById.get(id); }
// Filter registry rows by whichever of ot/tid is non-blank (trimmed). Both blank ->
// no candidates (caller treats that as "clear", not a match question). Duplicates
// are a supported case — the same ot+tid can legitimately describe more than one
// registry row (different game/mark context) — so this can return several
// candidates; the caller disambiguates (picker) rather than guessing.
export function matchOtEntries(ot, tid) {
  const o = (ot || '').trim(), t = (tid || '').trim();
  if (!o && !t) return [];
  return (state.ot_registry || []).filter((r) => (!o || r.ot === o) && (!t || r.tid === t));
}
// id present -> edit that exact row in place (its ot/tid can change to anything,
// including colliding with another row's — duplicates are allowed). No id -> always
// create a new row; ot/tid are descriptive fields here, never a uniqueness key.
export function upsertOtEntry(entry, id) {
  const existing = id ? index.otById.get(id) : null;
  if (existing) {
    Object.assign(existing, entry, { id: existing.id });
    commit();
    return existing.id;
  }
  const row = { id: newId(), ...entry };
  state.ot_registry.push(row);
  index.otById.set(row.id, row);
  commit();
  return row.id;
}
// How many places point at a registry row: ownership slots (species / form, normal
// and shiny each count), per-game rows and Hall of Fame members. `total` lets a UI
// decide whether a removal needs a heads-up.
export function referencesToOt(id) {
  const out = { species: 0, forms: 0, regional: 0, hallOfFame: 0, total: 0 };
  if (!id) return out;
  const slots = (rows) => (rows || []).reduce((n, r) => n + (r.normal?.ot_id === id) + (r.shiny?.ot_id === id), 0);
  out.species = slots(state.species_ownership);
  out.forms = slots(state.form_ownership);
  Object.values(state.per_game_ownership || {}).forEach((rows) => {
    out.regional += (rows || []).filter((r) => r.ot_id === id).length;
  });
  out.hallOfFame = (state.hall_of_fame || []).filter((r) => r.ot_id === id).length;
  out.total = out.species + out.forms + out.regional + out.hallOfFame;
  return out;
}

// Removing a row also clears everything that pointed at it, in one commit: a dangling
// ot_id would still count as "owned" in Stats while the origin could no longer be
// resolved. Slots go back to "not owned" (as setSpeciesSlot/setFormSlot/
// setPerGameSlot do with no OT); a Hall of Fame member stays on its team with no OT.
export function removeOtEntry(id) {
  const existing = index.otById.get(id);
  if (!existing) return;
  [...(state.species_ownership || []), ...(state.form_ownership || [])].forEach((r) => {
    if (r.normal?.ot_id === id) delete r.normal;
    if (r.shiny?.ot_id === id) delete r.shiny;
  });
  Object.keys(state.per_game_ownership || {}).forEach((dexId) => {
    state.per_game_ownership[dexId] = (state.per_game_ownership[dexId] || []).filter((r) => r.ot_id !== id);
  });
  (state.hall_of_fame || []).forEach((r) => { if (r.ot_id === id) r.ot_id = null; });
  state.ot_registry = state.ot_registry.filter((x) => x !== existing);
  commit({ reindex: true });
}

// ---- Challenges / Research Tasks completion (simple checklists) ----
//
// INVARIANT: progress is stored under keys derived from the reference JSON, not from
// stable ids, so those files are effectively a frozen contract with saved data:
//   challenges_completed      "<challenge id>::<tier index>"       (challenge_data.json)
//   research_mons_completed   "<task id>::<pokemon index>"         (reasearch_task_data.json)
//   pla_research_counts       "<regional_no>::<category>::<label>" (pla_research_data.json)
// Reordering a challenge's tiers or a task's pokemon, or rewording a PLA task label,
// silently shifts or orphans what users already ticked. Append new entries, never
// reorder or rename existing ones; if that is unavoidable, add a migration that
// rewrites the saved keys. The scrapers in .claude/scripts regenerate these files, so
// diff their output for reordered or reworded entries before committing it.
export function challengeTierKey(id, tier) { return `${id}::${tier}`; }
export function isChallengeTierDone(id, tier) { return index.challengesDone.has(challengeTierKey(id, tier)); }
export function setChallengeTierDone(id, tier, done) {
  const k = challengeTierKey(id, tier);
  if (done === index.challengesDone.has(k)) return;
  if (done) { state.challenges_completed.push(k); index.challengesDone.add(k); }
  else { state.challenges_completed = state.challenges_completed.filter((x) => x !== k); index.challengesDone.delete(k); }
  commit();
}

// A research task is ticked one required Pokémon at a time; there's no
// separate task-level flag — the task is "done" once every one of its
// Pokémon is (computed by the caller, which has the task's pokemon list).
export function researchMonKey(taskId, idx) { return `${taskId}::${idx}`; }
export function isResearchMonDone(taskId, idx) { return index.monsDone.has(researchMonKey(taskId, idx)); }
export function setResearchMonDone(taskId, idx, done) {
  const k = researchMonKey(taskId, idx);
  if (done === index.monsDone.has(k)) return;
  if (done) { state.research_mons_completed.push(k); index.monsDone.add(k); }
  else { state.research_mons_completed = state.research_mons_completed.filter((x) => x !== k); index.monsDone.delete(k); }
  commit();
}

// ---- PLA Hisuian Pokédex Research Level counts (own tracker, keyed by dex
// regional_no + task category + label, distinct from the HOME research tasks
// above). category alone isn't unique — a species can have several tasks in
// the same category (e.g. Rowlet has three separate "usedmoves" tasks, one
// each for Leafage/Roost/Aerial Ace), so label disambiguates them (verified
// unique per species across the scraped dataset). Each task tracks one raw
// count (e.g. "times caught"), same as the in-game Pokédex — a tier is
// complete once that count reaches its threshold amount, computed by the
// caller (src/views/pla_research.js), not stored here. ----
export function plaTaskKey(regionalNo, category, label) { return `${regionalNo}::${category}::${label}`; }
export function getPlaTaskCount(regionalNo, category, label) { return state.pla_research_counts[plaTaskKey(regionalNo, category, label)] || 0; }
export function setPlaTaskCount(regionalNo, category, label, count) {
  const k = plaTaskKey(regionalNo, category, label);
  const next = Math.max(0, Math.round(count) || 0);
  if (next === (state.pla_research_counts[k] || 0)) return;
  if (next === 0) delete state.pla_research_counts[k];
  else state.pla_research_counts[k] = next;
  commit();
}
