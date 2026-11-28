import { describe, it, expect, beforeEach } from 'vitest';
import * as store from '../src/store.js';

// "me" is linked from every kind of place; "other" must survive removing "me".
const save = () => ({
  meta: { schema_version: store.SCHEMA_VERSION },
  ot_registry: [
    { id: 'me', ot: 'Ash', tid: '1' },
    { id: 'other', ot: 'Misty', tid: '2' },
  ],
  species_ownership: [
    { national_no: '0001', normal: { ot_id: 'me' }, shiny: { ot_id: 'other' } },
    { national_no: '0004', normal: { ot_id: 'me' }, shiny: { ot_id: 'me' } },
  ],
  form_ownership: [{ national_no: '0004', form: 'Gigantamax', form_code: '-gi', normal: { ot_id: 'me' } }],
  per_game_ownership: {
    'Mini Dex': [
      { national_no: '0007', regional_no: '0001', ot_id: 'me', is_mine: true },
      { national_no: '0001', regional_no: '0002', ot_id: 'other', is_mine: true },
    ],
  },
  hall_of_fame: [
    { team_id: 't1', game: 'Scarlet', national_no: '0006', ot_id: 'me' },
    { team_id: 't1', game: 'Scarlet', national_no: '0025', ot_id: 'other' },
  ],
});

beforeEach(() => { store.importSave(save()); });

describe('referencesToOt', () => {
  it('counts every kind of link, each shiny/normal slot separately', () => {
    expect(store.referencesToOt('me')).toEqual({ species: 3, forms: 1, regional: 1, hallOfFame: 1, total: 6 });
    expect(store.referencesToOt('other')).toEqual({ species: 1, forms: 0, regional: 1, hallOfFame: 1, total: 3 });
  });

  it('is zero for an unused or missing id', () => {
    store.upsertOtEntry({ ot: 'Brock', tid: '3' });
    const unused = store.state.ot_registry.find((r) => r.ot === 'Brock').id;
    expect(store.referencesToOt(unused).total).toBe(0);
    expect(store.referencesToOt('nope').total).toBe(0);
    expect(store.referencesToOt(null).total).toBe(0);
  });
});

describe('removeOtEntry', () => {
  it('removes the row and clears every link to it, leaving other trainers alone', () => {
    store.removeOtEntry('me');
    expect(store.state.ot_registry.map((r) => r.id)).toEqual(['other']);
    expect(store.getOtEntryById('me')).toBeUndefined();

    expect(store.getSpeciesSlot('0001', false)).toBeUndefined();
    expect(store.getSpeciesSlot('0001', true)).toEqual({ ot_id: 'other' });
    expect(store.getSpeciesSlot('0004', false)).toBeUndefined();
    expect(store.getSpeciesSlot('0004', true)).toBeUndefined();
    expect(store.getFormSlot('0004', '-gi', 'Gigantamax', false)).toBeUndefined();

    // Regional rows for that trainer are dropped (as setPerGameSlot(null) does) and the
    // lookup index agrees; the other trainer's row stays.
    expect(store.getPerGameRow('Mini Dex', '0007')).toBeUndefined();
    expect(store.getPerGameRow('Mini Dex', '0001')).toMatchObject({ ot_id: 'other' });

    // A Hall of Fame member stays on its team, just without an OT.
    expect(store.state.hall_of_fame).toHaveLength(2);
    expect(store.state.hall_of_fame[0].ot_id).toBeNull();
    expect(store.state.hall_of_fame[1].ot_id).toBe('other');
    expect(store.referencesToOt('me').total).toBe(0);
  });

  it('persists the cleared state', () => {
    store.removeOtEntry('me');
    const saved = JSON.parse(localStorage.getItem('dextracker.savefile.v1'));
    expect(JSON.stringify(saved)).not.toContain('"me"');
  });

  it('does nothing for an unknown id', () => {
    const before = JSON.stringify(store.state);
    store.removeOtEntry('nope');
    expect(JSON.stringify(store.state)).toBe(before);
  });
});
