/*
 * parity.mjs – Akzeptanztest: führt das Python-Referenz-Script und den
 * JS-Port (CSV- und XLSX-Pfad) auf den Fixtures aus und vergleicht die
 * Ausgabedateien BYTE-GENAU. Exit-Code 0 = identisch.
 *
 *   node tests/parity.mjs
 *
 * Voraussetzungen: python3 (oder python) und Node 18+ im PATH.
 */
import { spawnSync } from 'child_process';
import { readFileSync, mkdtempSync } from 'fs';
import { dirname, join } from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repo = join(__dirname, '..');
const fixtures = join(__dirname, 'fixtures');

function run(cmd, args, opts) {
  const res = spawnSync(cmd, args, Object.assign({ encoding: 'utf8' }, opts));
  if (res.error || res.status !== 0) {
    console.error(`FEHLER: ${cmd} ${args.join(' ')}`);
    console.error(res.stdout || '', res.stderr || '', res.error || '');
    process.exit(1);
  }
  return res;
}

// 1. Python-Referenz (schreibt in CWD)
const pyDir = mkdtempSync(join(tmpdir(), 'awk-py-'));
const python = spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python';
run(python, [
  join(repo, 'reference', 'spielerplus_to_js_import.py'),
  join(fixtures, 'Spielerplus-Anwesenheiten.csv'),
  join(fixtures, 'NDS_Teilnehmende.csv'),
  join(fixtures, 'NDS_Leiter.csv'),
], { cwd: pyDir });

// 2. JS-Port: CSV-Pfad und XLSX-Pfad
const jsCsvDir = mkdtempSync(join(tmpdir(), 'awk-js-csv-'));
const jsXlsxDir = mkdtempSync(join(tmpdir(), 'awk-js-xlsx-'));
run('node', [join(__dirname, 'run_test.mjs'), jsCsvDir]);
run('node', [join(__dirname, 'run_test_xlsx.mjs'), jsXlsxDir]);

// 3. Byte-Vergleich
const FILES = ['aktivitaeten_jugendausbildung.csv', 'anwesenheitskontrolle_jugendausbildung.csv'];
let ok = true;
for (const variant of [['CSV', jsCsvDir], ['XLSX', jsXlsxDir]]) {
  for (const f of FILES) {
    const expected = readFileSync(join(pyDir, f));
    const actual = readFileSync(join(variant[1], f));
    const same = expected.equals(actual);
    console.log(`${same ? 'OK       ' : 'VERSCHIEDEN'}  [${variant[0]}] ${f}`);
    if (!same) { ok = false; }
  }
}
if (!ok) {
  console.error('\nFEHLGESCHLAGEN: Ausgaben weichen von der Python-Referenz ab.');
  process.exit(1);
}
console.log('\nParität OK: alle Ausgaben byte-identisch zur Referenz.');
