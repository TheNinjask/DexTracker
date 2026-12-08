import { describe, it, expect, beforeEach } from 'vitest';
import * as store from '../src/store.js';

beforeEach(() => { store.resetSave(); });

describe('recipes', () => {
  it('addRecipe appends and persists, removeRecipe deletes by index', () => {
    store.addRecipe({ name: 'A', berries: ['x'] });
    store.addRecipe({ name: 'B', berries: [] });
    expect(store.state.cooking_recipes.map((r) => r.name)).toEqual(['A', 'B']);
    expect(JSON.parse(localStorage.getItem('dextracker.savefile.v1')).cooking_recipes).toHaveLength(2);

    store.removeRecipe(0);
    expect(store.state.cooking_recipes.map((r) => r.name)).toEqual(['B']);
  });

  it('removeRecipe ignores an out-of-range index', () => {
    store.addRecipe({ name: 'A', berries: [] });
    store.removeRecipe(5);
    store.removeRecipe(-1);
    expect(store.state.cooking_recipes).toHaveLength(1);
  });

  it('notifies listeners like every other store write', () => {
    let calls = 0;
    const off = store.onChange(() => calls++);
    store.addRecipe({ name: 'A', berries: [] });
    store.removeRecipe(0);
    off();
    expect(calls).toBe(2);
  });
});

describe('devOn', () => {
  it('follows the loaded savefile\'s meta.dev_mode flag', () => {
    expect(store.devOn()).toBe(false);
    store.importSave({ ...store.emptySave(), meta: { schema_version: store.SCHEMA_VERSION, dev_mode: true } });
    expect(store.devOn()).toBe(true);
    store.resetSave();
    expect(store.devOn()).toBe(false);
  });
});
