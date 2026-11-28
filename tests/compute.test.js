import { describe, it, expect, beforeEach } from 'vitest';
import { REF, rebuildIndexes } from '../src/data.js';
import * as store from '../src/store.js';
import { computeStats, buildDexEntries } from '../src/compute.js';

// loadReferenceData() fetches over HTTP, which a unit test must not do, so seed the
// REF singleton by hand with just enough species/forms/dexes to exercise the maths.
function seedRef() {
  REF.species = [
    { national_no: '0001', name: 'Bulbasaur', type1: 'Grass', type2: 'Poison' },
    { national_no: '0004', name: 'Charmander', type1: 'Fire', type2: null },
    { national_no: '0007', name: 'Squirtle', type1: 'Water', type2: null },
  ];
  REF.forms = [{ national_no: '0004', form: 'Gigantamax', form_code: '-gi', name: 'Charmander', box_group: 'Gigantamax' }];
  REF.types = [];
  REF.games = [{ id: 'Scarlet', icon_url: null, mark_id: 'SV' }, { id: 'Go', icon_url: null, mark_id: 'GO' }];
  REF.marks = [];
  REF.dexes = [
    { id: 'Nat Dex', name: 'National Dex', has_regional_no: true, sprite_source: 'home', main_variant: 'normal', other_variant: 'art' },
    { id: 'Mini Dex', name: 'Mini', has_regional_no: true, sprite_source: 'home', main_variant: 'normal', other_variant: 'shiny' },
  ];
  REF.dexMappings = { 'Mini Dex': [
    { regional_no: '0001', national_no: '0007' },
    { regional_no: '0002', national_no: '0004', form_code: '-gi' },
  ] };
  REF.imageSources = { home: { normal: { prefix: 'https://x/', suffix: '.png' }, art: { prefix: 'https://x/art/', suffix: '.png' } } };
  rebuildIndexes();
}

const save = () => ({
  meta: { schema_version: store.SCHEMA_VERSION },
  ot_registry: [
    { id: 'me', ot: 'Ash', tid: '1', game: 'Scarlet', is_mine: true, is_go: false },
    { id: 'go', ot: 'Ash', tid: '2', game: 'Go', is_mine: true, is_go: true },
  ],
  species_ownership: [
    { national_no: '0001', normal: { ot_id: 'me' } },
    { national_no: '0004', normal: { ot_id: 'go' }, shiny: { ot_id: 'me' } },
  ],
  per_game_ownership: { 'Mini Dex': [{ national_no: '0007', regional_no: '0001', ot_id: 'me', is_mine: true }] },
});

beforeEach(() => { seedRef(); store.importSave(save()); });

describe('computeStats', () => {
  it('tallies owned / missing / GO for the National Dex', () => {
    const s = computeStats();
    expect(s.national).toEqual({ total: 3, owned: 2, missing: 1, go: 1 });
    expect(s.shinyNational).toEqual({ total: 3, owned: 1, missing: 2, go: 0 });
    expect(s.forms.total).toBe(1);
  });

  it('groups owned species by origin game', () => {
    const by = Object.fromEntries(computeStats().bySource.map((r) => [r.game, r]));
    expect(by.Scarlet).toMatchObject({ normal: 1, shiny: 1 });
    expect(by.Go).toMatchObject({ normal: 1, shiny: 0 });
  });

  it('reports per-game completion for every mapped dex', () => {
    const mini = computeStats().perGame.find((d) => d.id === 'Mini Dex');
    expect(mini).toMatchObject({ total: 2, owned: 1, pct: 50 });
  });
});

describe('buildDexEntries', () => {
  it('uses the mapping order and form codes for a per-game dex', () => {
    const { entries, hasRegional } = buildDexEntries('Mini Dex');
    expect(hasRegional).toBe(true);
    expect(entries.map((e) => e.name)).toEqual(['Squirtle', 'Charmander']);
    expect(entries[1].formCode).toBe('-gi');
    expect(entries[1].slotKind).toBe('pergame');
  });

  it('flags species that have alternate forms on the National Dex', () => {
    const { entries } = buildDexEntries('Nat Dex');
    expect(entries.find((e) => e.national_no === '0004').formCount).toBe(1);
    expect(entries.find((e) => e.national_no === '0001').formCount).toBe(0);
  });

  it('returns an empty result for an unknown dex', () => {
    expect(buildDexEntries('Nope')).toMatchObject({ dex: null, entries: [] });
  });
});

describe('store setters', () => {
  it('setSpeciesSlot links and clears a slot', () => {
    store.setSpeciesSlot('0007', false, 'me');
    expect(store.getSpeciesSlot('0007', false)).toEqual({ ot_id: 'me' });
    store.setSpeciesSlot('0007', false, null);
    expect(store.getSpeciesSlot('0007', false)).toBeUndefined();
  });

  it('setChallengeTierDone is idempotent', () => {
    store.setChallengeTierDone('c1', 0, true);
    store.setChallengeTierDone('c1', 0, true);
    expect(store.state.challenges_completed).toEqual(['c1::0']);
    store.setChallengeTierDone('c1', 0, false);
    expect(store.state.challenges_completed).toEqual([]);
  });
});
