// Integrity check for every file under public/data/. Run from the repo root:
//   node .claude/skills/dex-data/scripts/validate.mjs
// Exits 1 when a hard error is found; prints warnings otherwise. Checks
// padding, uniqueness, and every cross-file reference the app resolves at
// runtime (species <- forms/mappings/tasks, dexes -> image_sources ->
// variants, games -> marks, hyperspace codes -> species/forms, ...).
import { readFileSync } from 'node:fs';

const D = (f) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'));
const ref = D('reference_data.json'), cook = D('cooking_data.json'), tools = D('tools_data.json'),
  hz = D('hyperspace_wild_zone.json'), ch = D('challenge_data.json'), rs = D('reasearch_task_data.json'),
  pp = D('palpark_data.json'), pla = D('pla_research_data.json');

let errors = 0, warnings = 0;
const err = (m) => { errors++; console.log('ERROR  ' + m); };
const warn = (m) => { warnings++; console.log('warn   ' + m); };
const dups = (a) => [...new Set(a.filter((x, i) => a.indexOf(x) !== i))];
const pad4 = (v) => String(v).replace(/\D/g, '').padStart(4, '0');
const isPad = (v) => /^\d{4}$/.test(v || '');

// ---- reference_data ----
const nat = new Set(ref.species.map((s) => s.national_no));
dups(ref.species.map((s) => s.national_no)).forEach((n) => err(`duplicate species ${n}`));
ref.species.forEach((s) => {
  if (!isPad(s.national_no)) err(`species national_no not 4-digit: ${s.national_no}`);
  if (!s.name) err(`species ${s.national_no} has no name`);
  [s.type1, s.type2].forEach((t) => { if (t && !ref.types.some((x) => x.name === t)) err(`species ${s.national_no} unknown type ${t}`); });
});
const formKeys = ref.forms.map((f) => `${f.national_no}|${f.form_code}|${f.form}|${f.form_code_base || ''}`);
dups(formKeys).forEach((k) => err(`duplicate form key ${k}`));
ref.forms.forEach((f) => {
  if (!nat.has(f.national_no)) err(`form ${f.name}/${f.form} references unknown species ${f.national_no}`);
  if (!f.box_group) warn(`form ${f.name}/${f.form} has no box_group (falls back to "Forms")`);
});
const markIds = new Set(ref.marks.map((m) => m.id));
if (markIds.has('none')) err('mark id "none" is reserved for the registry NO_MARK sentinel');
dups(ref.games.map((g) => g.id.toLowerCase())).forEach((g) => err(`duplicate game id (case-insensitive) ${g}`));
ref.games.forEach((g) => { if (g.mark_id && !markIds.has(g.mark_id)) err(`game ${g.id} -> unknown mark ${g.mark_id}`); });
const dexIds = new Set(ref.dexes.map((d) => d.id));
dups(ref.dexes.map((d) => d.id)).forEach((d) => err(`duplicate dex id ${d}`));
ref.dexes.forEach((d) => {
  const src = ref.image_sources[d.sprite_source];
  if (!src) { err(`dex ${d.id} -> unknown sprite_source ${d.sprite_source}`); return; }
  [d.main_variant, d.other_variant].forEach((v) => { if (v && !src[v]) err(`dex ${d.id} variant ${v} missing on source ${d.sprite_source}`); });
  const hardcoded = ['Nat Dex', 'Shiny Nat Dex', 'Nat Form Dex', 'Shiny Nat Form Dex'];
  if (!hardcoded.includes(d.id) && !ref.dex_mappings[d.id]) warn(`dex ${d.id} has no dex_mappings entry (will be empty in Box View)`);
});
Object.entries(ref.dex_mappings).forEach(([dexId, rows]) => {
  if (!dexIds.has(dexId)) err(`dex_mappings for unknown dex ${dexId}`);
  const dex = ref.dexes.find((d) => d.id === dexId) || {};
  dups(rows.map((r) => r.national_no)).forEach((n) => err(`${dexId}: duplicate national_no ${n}`));
  if (dex.has_regional_no) dups(rows.map((r) => r.regional_no)).forEach((n) => err(`${dexId}: duplicate regional_no ${n}`));
  rows.forEach((r) => {
    if (!isPad(r.national_no)) err(`${dexId}: national_no not 4-digit: ${JSON.stringify(r)}`);
    if (dex.has_regional_no && !isPad(r.regional_no)) err(`${dexId}: regional_no not 4-digit: ${JSON.stringify(r)}`);
    if (!nat.has(r.national_no)) err(`${dexId}: unknown species ${r.national_no}`);
  });
});
Object.entries(ref.image_sources).forEach(([n, v]) => Object.entries(v).forEach(([variant, t]) => {
  if (!/^https?:\/\//.test(t.prefix || '')) err(`image_sources.${n}.${variant} prefix is not a URL`);
}));

// ---- other files ----
const formNatCode = new Set(ref.forms.map((f) => f.national_no + '|' + f.form_code));
const resolves = (natNo, code) => (code ? formNatCode.has(pad4(natNo) + '|' + code) : nat.has(pad4(natNo)));

dups(cook.berries.map((b) => b.id)).forEach((b) => err(`duplicate berry id ${b}`));
cook.berries.forEach((b) => { if (!/^[a-z]+$/.test(b.id)) err(`berry id must be lowercase letters (used as sprite filename): ${b.id}`); });

tools.tools.forEach((t) => {
  if (!tools.games.some((g) => g.id === t.game_id)) err(`tool ${t.id} -> unknown game ${t.game_id}`);
  if (!['cooking', 'hyperspace', 'palpark', 'pla-research'].includes(t.view)) warn(`tool ${t.id} view "${t.view}" has no renderer in src/views/tools.js TOOL_VIEWS`);
});

hz.zones.forEach((z, i) => {
  if (!ref.types.some((t) => t.name === z.type)) err(`zone #${i} unknown type ${z.type}`);
  if (![1, 2, 3, 4, 5].includes(z.star)) err(`zone #${i} bad star ${z.star}`);
  z.species.forEach((c) => { const d = c.indexOf('-'); const n = d < 0 ? c : c.slice(0, d); const fc = d < 0 ? '' : c.slice(d); if (!resolves(n, fc)) err(`zone #${i} species code ${c} does not resolve`); });
});

dups(ch.challenges.map((c) => c.id)).forEach((c) => err(`duplicate challenge id ${c}`));
ch.challenges.forEach((c) => {
  if (!ch.sections.some((s) => s.id === c.section)) err(`challenge ${c.id} unknown section ${c.section}`);
  if (!c.tiers || !c.tiers.length) err(`challenge ${c.id} has no tiers`);
});
dups(rs.tasks.map((t) => t.id)).forEach((t) => err(`duplicate research task id ${t}`));
rs.tasks.forEach((t) => {
  if (!rs.games.some((g) => g.id === t.game)) err(`task ${t.id} unknown game ${t.game}`);
  if (!t.pokemon || !t.pokemon.length) err(`task ${t.id} has no pokemon (would count as done)`);
  (t.pokemon || []).forEach((p) => {
    if (!nat.has(p.national_no)) err(`task ${t.id}: unknown species ${p.national_no} (${p.name})`);
    else if (p.form_code && !formNatCode.has(p.national_no + '|' + p.form_code)) warn(`task ${t.id}: ${p.name}${p.form_code} not in forms (icon falls back to base)`);
  });
});
rs.games.forEach((g) => dups(rs.tasks.filter((t) => t.game === g.id).map((t) => t.no)).forEach((n) => err(`research ${g.id}: duplicate task no ${n}`)));

const expected = Array.from({ length: 386 }, (_, i) => String(i + 1).padStart(4, '0'));
const ppNats = new Set(pp.species.map((s) => s.national_no));
expected.filter((n) => !ppNats.has(n)).forEach((n) => err(`palpark missing species ${n}`));
pp.species.forEach((s) => { if (!pp.areas.some((a) => a.id === s.area)) err(`palpark ${s.national_no} unknown area ${s.area}`); });
pp.areas.forEach((a) => { if (!a.slots || a.slots.length < 6) warn(`palpark area ${a.id} has ${(a.slots || []).length} slots (6 recommended)`); });

dups(pla.species.map((s) => s.regional_no)).forEach((n) => err(`pla duplicate regional_no ${n}`));
pla.species.forEach((s) => {
  if (!nat.has(s.national_no)) err(`pla ${s.name}: unknown species ${s.national_no}`);
  if (s.form_code && !formNatCode.has(s.national_no + '|' + s.form_code)) warn(`pla ${s.name}${s.form_code} not in forms`);
  dups(s.tasks.map((t) => t.category + '::' + t.label)).forEach((k) => err(`pla ${s.name}: duplicate task key ${k} (savefile key collision)`));
  s.tasks.forEach((t) => {
    if (!pla.categories.some((c) => c.id === t.category)) err(`pla ${s.name}: unknown category ${t.category}`);
    if (!t.tiers.length) err(`pla ${s.name}/${t.label}: no tiers`);
    if (t.tiers.some((v, i) => i && v <= t.tiers[i - 1])) err(`pla ${s.name}/${t.label}: tiers not increasing`);
  });
});

console.log(`\n${errors} error(s), ${warnings} warning(s)`);
process.exit(errors ? 1 : 0);
