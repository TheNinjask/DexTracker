import { describe, it, expect } from 'vitest';
import { updateSaveFile, SCHEMA_VERSION, formKey, emptySave } from '../src/store.js';
import v1 from './fixtures/savefile-v1.json';

describe('updateSaveFile', () => {
  it('migrates a v1 save all the way to the current schema', () => {
    const { data, fromVersion, updated } = updateSaveFile(structuredClone(v1));
    expect(fromVersion).toBe(1);
    expect(updated).toBe(true);
    expect(SCHEMA_VERSION).toBe(4);

    // v1→v2: mark_game (a game id) became mark_id (a mark id).
    const ash = data.ot_registry.find((r) => r.ot === 'Ash');
    expect(ash).not.toHaveProperty('mark_game');
    expect(ash.mark_id).toBe('SV');

    // v2→v3: registry rows got ids; ownership points at them instead of ot/tid text.
    expect(ash.id).toBeTypeOf('string');
    expect(data.species_ownership[0].normal).toEqual({ ot_id: ash.id });
    expect(data.per_game_ownership['SV Dex'][0]).toMatchObject({ ot_id: ash.id, is_mine: true });
    expect(data.hall_of_fame[0]).toMatchObject({ ot_id: ash.id });
    expect(data.hall_of_fame[0]).not.toHaveProperty('ot');
  });

  it('auto-creates a registry row for an ot/tid pair that had none', () => {
    const { data } = updateSaveFile(structuredClone(v1));
    const misty = data.ot_registry.find((r) => r.ot === 'Misty');
    expect(misty).toMatchObject({ tid: '99999', is_mine: true, profile: 'N/A' });
    expect(data.species_ownership[1].shiny).toEqual({ ot_id: misty.id });
  });

  it('pins FireRed/LeafGreen rows without a mark to the explicit no-mark sentinel (v3→v4)', () => {
    const v3 = { meta: { schema_version: 3 }, ot_registry: [
      { id: 'a', game: 'FireRed', mark_id: '' },
      { id: 'b', game: 'LeafGreen', mark_id: 'RBY' },
      { id: 'c', game: 'Emerald' },
    ] };
    const { data, fromVersion } = updateSaveFile(structuredClone(v3));
    expect(fromVersion).toBe(3);
    expect(data.ot_registry.map((r) => r.mark_id)).toEqual(['none', 'RBY', undefined]);
  });

  it('is a no-op for a current-schema save', () => {
    const save = emptySave();
    const out = updateSaveFile(structuredClone(save));
    expect(out.updated).toBe(false);
    expect(out.data).toEqual(save);
  });

  it('refuses a save from a newer schema instead of downgrading it', () => {
    expect(() => updateSaveFile({ meta: { schema_version: SCHEMA_VERSION + 1 } })).toThrow(/newer DexTracker/);
  });
});

describe('formKey', () => {
  it('omits the base segment when there is no form_code_base so old keys stay valid', () => {
    expect(formKey('0019', '-a', 'Alolan')).toBe('0019|-a|Alolan');
    expect(formKey('0849', '-gi', 'Gigantamax', '-l')).toBe('0849|-gi|Gigantamax|-l');
  });
});
