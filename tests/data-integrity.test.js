import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';

// Runs the same cross-file validator used by hand (npm run validate) so a bad edit
// to public/data/*.json fails `npm test` and CI instead of breaking lookups at runtime.
describe('public/data integrity', () => {
  it('passes the reference-data validator', () => {
    const r = spawnSync(process.execPath, ['scripts/validate-data.mjs'], { encoding: 'utf8' });
    const errors = r.stdout.split('\n').filter((l) => l.startsWith('ERROR'));
    expect(errors, errors.join('\n')).toEqual([]);
    expect(r.status).toBe(0);
  });
});
