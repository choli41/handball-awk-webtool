/*
 * run_test.mjs – erzeugt die zwei Ausgabedateien mit der JS-Logik aus den
 * Test-Fixtures (erfundene Daten). Zum Byte-Vergleich gegen die Ausgaben des
 * Python-Referenz-Scripts, siehe tests/README oder ROADMAP Phase 1 (DoD).
 *
 *   node tests/run_test.mjs <ausgabe-verzeichnis>
 */
import { createRequire } from 'module';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const SpCsv = require(join(__dirname, '..', 'web', 'js', 'csv.js'));
const SpLogic = require(join(__dirname, '..', 'web', 'js', 'logic.js'));

const outDir = process.argv[2];
if (!outDir) {
  console.error('Aufruf: node tests/run_test.mjs <ausgabe-verzeichnis>');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

function readFixture(name) {
  return readFileSync(join(__dirname, 'fixtures', name), 'utf8');
}

const sp = SpCsv.parseDict(readFixture('Spielerplus-Anwesenheiten.csv'));
const tn = SpCsv.parseDict(readFixture('NDS_Teilnehmende.csv'));
const lei = SpCsv.parseDict(readFixture('NDS_Leiter.csv'));

const result = SpLogic.processAll(SpLogic.defaultConfig, sp.rows, tn.rows, lei.rows);

function writeOut(name, header, rows) {
  const content = '\uFEFF' + SpCsv.writeCsv(header, rows);   // UTF-8 mit BOM
  writeFileSync(join(outDir, name), Buffer.from(content, 'utf8'));
}

writeOut('aktivitaeten_jugendausbildung.csv', SpLogic.HEADER_AKTIVITAETEN, result.aktRows);
writeOut('anwesenheitskontrolle_jugendausbildung.csv', SpLogic.HEADER_AWK, result.awkRows);

console.log('Aktivitaeten-Zeilen:', result.aktRows.length);
console.log('AWK-Zeilen:', result.awkRows.length);
console.log('Nicht zuordenbar:', JSON.stringify(result.unmatched));
console.log('Uebersprungen:', JSON.stringify(result.skipped.map(
  (s) => `${SpLogic.fmtDate(s.date)} [${s.etype}] ${s.eventName}`)));
console.log('Mehrdeutig:', JSON.stringify(result.ambiguous.map(
  (a) => a.entries.map((e) => e[0]).join(','))));
console.log('Validierungsprobleme:', JSON.stringify(result.problems));
if (result.problems.length > 0) { process.exit(1); }
