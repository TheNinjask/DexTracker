import { describe, it, expect, beforeEach } from 'vitest';
import * as store from '../src/store.js';
import v1 from './fixtures/savefile-v1.json';

const withRegistry = (ids) => ({ ...store.emptySave(), ot_registry: ids.map((id) => ({ id, ot: id, tid: '1' })) });

// Start every test from an empty save with no rollback copy lying around.
beforeEach(() => { store.resetSave(); localStorage.clear(); });

describe('validateSave', () => {
  it.each([
    ['an array', []],
    ['a number', 5],
    ['null', null],
    ['an unrelated object (e.g. reference data)', { species: [], dexes: [] }],
  ])('rejects %s', (_name, value) => {
    expect(() => store.validateSave(value)).toThrow(/not a DexTracker savefile/);
  });

  it('rejects a table of the wrong type', () => {
    expect(() => store.validateSave({ ot_registry: {} })).toThrow(/must be a list/);
    expect(() => store.validateSave({ per_game_ownership: [] })).toThrow(/must be an object/);
  });

  it('rejects an invalid or newer schema_version', () => {
    expect(() => store.validateSave({ meta: { schema_version: 'x' }, ot_registry: [] })).toThrow(/invalid schema_version/);
    expect(() => store.validateSave({ meta: { schema_version: 0 }, ot_registry: [] })).toThrow(/invalid schema_version/);
    expect(() => store.validateSave({ meta: { schema_version: store.SCHEMA_VERSION + 1 }, ot_registry: [] })).toThrow(/newer DexTracker/);
  });

  it('accepts pre-versioning and current saves', () => {
    expect(() => store.validateSave(v1)).not.toThrow();
    expect(() => store.validateSave(store.emptySave())).not.toThrow();
  });
});

describe('summarizeSave', () => {
  it('counts the main tables, including regional entries across dexes', () => {
    const s = store.summarizeSave({ species_ownership: [1, 2], ot_registry: [1], per_game_ownership: { a: [1, 2], b: [3] } });
    expect(s).toBe('2 species, 0 forms, 3 regional entries, 1 OT entries, 0 Hall of Fame members, 0 profiles');
  });
});

describe('importSave', () => {
  it('leaves the loaded data and the rollback slot untouched when the import is rejected', () => {
    store.importSave(withRegistry(['a']));
    localStorage.clear(); // forget the rollback copy made by the line above
    expect(() => store.importSave([])).toThrow();
    expect(() => store.importSave({ meta: { schema_version: 99 }, ot_registry: [] })).toThrow();
    expect(store.state.ot_registry.map((r) => r.id)).toEqual(['a']);
    expect(store.hasPrevSave()).toBe(false);
  });

  it('keeps the replaced save and restorePrevSave swaps back and forth', () => {
    store.importSave(withRegistry(['a']));
    store.importSave(withRegistry(['b', 'c']));
    expect(store.hasPrevSave()).toBe(true);
    store.restorePrevSave();
    expect(store.state.ot_registry.map((r) => r.id)).toEqual(['a']);
    store.restorePrevSave();
    expect(store.state.ot_registry.map((r) => r.id)).toEqual(['b', 'c']);
  });

  it('keeps the previous save when starting a new one', () => {
    store.importSave(withRegistry(['a']));
    store.resetSave();
    expect(store.state.ot_registry).toEqual([]);
    store.restorePrevSave();
    expect(store.state.ot_registry.map((r) => r.id)).toEqual(['a']);
  });

  it('reports migration info only when the file was on an older schema', () => {
    expect(store.importSave(structuredClone(v1))).toMatchObject({ fromVersion: 1, toVersion: store.SCHEMA_VERSION });
    expect(store.importSave(store.emptySave())).toBeNull();
  });
});

describe('load', () => {
  it('keeps an unreadable stored save in the rollback slot instead of overwriting it', () => {
    const newer = JSON.stringify({ meta: { schema_version: store.SCHEMA_VERSION + 1 }, ot_registry: [{ id: 'z' }] });
    localStorage.setItem('dextracker.savefile.v1', newer);
    const r = store.load();
    expect(r.hadSave).toBe(false);
    expect(r.loadError).toMatch(/newer DexTracker/);
    expect(localStorage.getItem('dextracker.savefile.prev')).toBe(newer);
  });

  it('loads a stored current save without error', () => {
    store.importSave(withRegistry(['a']));
    const r = store.load();
    expect(r).toMatchObject({ hadSave: true, updateInfo: null, loadError: null });
    expect(store.state.ot_registry).toHaveLength(1);
  });
});
