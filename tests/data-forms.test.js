import { describe, it, expect, beforeEach } from 'vitest';
import { REF, findForm } from '../src/data.js';

// The two real shapes of a shared form_code in reference_data.json.
const zy10 = { national_no: '0718', form: '10%', form_code: '-10', name: 'Zygarde' };
const zy10pc = { national_no: '0718', form: '10% - Power Construct', form_code: '-10', name: 'Zygarde' };
const toxA = { national_no: '0849', form: 'Gigantamax', form_code: '-gi', name: 'Toxtricity' };
const toxL = { national_no: '0849', form: 'Gigantamax', form_code: '-gi', form_code_base: '-l', name: 'Toxtricity' };
const alola = { national_no: '0019', form: 'Alolan', form_code: '-a', name: 'Rattata' };

beforeEach(() => { REF.forms = [zy10, zy10pc, toxA, toxL, alola]; });

describe('findForm', () => {
  it('tells apart forms that share a form_code by form name', () => {
    expect(findForm('0718', '-10', '10%')).toBe(zy10);
    expect(findForm('0718', '-10', '10% - Power Construct')).toBe(zy10pc);
  });

  it('tells apart forms that share form_code and name by form_code_base', () => {
    expect(findForm('0849', '-gi', 'Gigantamax', '-l')).toBe(toxL);
    expect(findForm('0849', '-gi', 'Gigantamax', '')).toBe(toxA);
    expect(findForm('0849', '-gi', 'Gigantamax')).toBe(toxA);
  });

  it('falls back to the first entry for rows saved without a name match', () => {
    // e.g. a Hall of Fame row from before form_code_base existed, or a renamed form.
    expect(findForm('0718', '-10', undefined)).toBe(zy10);
    expect(findForm('0718', '-10', 'Old name')).toBe(zy10);
    expect(findForm('0849', '-gi', 'Gigantamax', '-zzz')).toBe(toxA);
  });

  it('returns null for a form_code the species has no entry for (a custom form)', () => {
    expect(findForm('0019', '-custom', 'Mine')).toBeNull();
    expect(findForm('9999', '-a', 'Alolan')).toBeNull();
  });
});
