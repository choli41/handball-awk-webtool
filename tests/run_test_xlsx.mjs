/*
 * run_test_xlsx.mjs – wie run_test.mjs, aber mit den XLSX-Fixtures für die
 * NDS-Dateien (inkl. Header-Normalisierung wie in app.js). Die Ausgaben
 * müssen byte-identisch zu denen der CSV-Variante sein.
 * Optional: drittes Argument = Pfad zu einer echten NDS-XLSX; davon werden
 * NUR Aggregate ausgegeben (keine Personendaten).
 *
 *   node tests/run_test_xlsx.mjs <ausgabe-verzeichnis> [echte-datei.xlsx]
 */
import { createRequire } from 'module';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const SpCsv = require(join(__dirname, '..', 'web', 'js', 'csv.js'));
const SpXlsx = require(join(__dirname, '..', 'web', 'js', 'xlsx.js'));
const SpLogic = require(join(__dirname, '..', 'web', 'js', 'logic.js'));

const outDir = process.argv[2];
if (!outDir) {
  console.error('Aufruf: node tests/run_test_xlsx.mjs <ausgabe-verzeichnis> [echte-datei.xlsx]');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

function toArrayBuffer(buf) {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

// Wie app.js normalizeNdsHeader()
function normalizeNdsHeader(parsed) {
  const header = parsed.header.map((h) => h.trim().toUpperCase());
  const rows = parsed.rows.map((row) => {
    const obj = {};
    parsed.header.forEach((h, i) => { obj[header[i]] = row[h]; });
    return obj;
  });
  return { header, rows };
}

const sp = SpCsv.parseDict(
  readFileSync(join(__dirname, 'fixtures', 'Spielerplus-Anwesenheiten.csv'), 'utf8'));
const tn = normalizeNdsHeader(await SpXlsx.parse(
  toArrayBuffer(readFileSync(join(__dirname, 'fixtures', 'NDS_Teilnehmende.xlsx')))));
const lei = normalizeNdsHeader(await SpXlsx.parse(
  toArrayBuffer(readFileSync(join(__dirname, 'fixtures', 'NDS_Leiter.xlsx')))));

const result = SpLogic.processAll(SpLogic.defaultConfig, sp.rows, tn.rows, lei.rows);

function writeOut(name, header, rows) {
  const content = '\uFEFF' + SpCsv.writeCsv(header, rows);
  writeFileSync(join(outDir, name), Buffer.from(content, 'utf8'));
}
writeOut('aktivitaeten_jugendausbildung.csv', SpLogic.HEADER_AKTIVITAETEN, result.aktRows);
writeOut('anwesenheitskontrolle_jugendausbildung.csv', SpLogic.HEADER_AWK, result.awkRows);

console.log('Aktivitaeten-Zeilen:', result.aktRows.length);
console.log('AWK-Zeilen:', result.awkRows.length);
console.log('Validierungsprobleme:', JSON.stringify(result.problems));

// Optional: echte Datei – NUR Aggregate ausgeben (Datenschutz!)
const realFile = process.argv[3];
if (realFile) {
  const parsed = await SpXlsx.parse(toArrayBuffer(readFileSync(realFile)));
  const norm = normalizeNdsHeader(parsed);
  const required = ['PERSONENNUMMER', 'NAME', 'VORNAME'];
  const idx = SpLogic.loadNds(norm.rows, 'Leiter/in');
  console.log('--- Echte Datei (nur Aggregate) ---');
  console.log('Kopfzeile normalisiert:', JSON.stringify(norm.header));
  console.log('Pflichtspalten vorhanden:', required.every((c) => norm.header.includes(c)));
  console.log('Datenzeilen:', norm.rows.length);
  console.log('Roster-Einträge (mit PNR und Namens-Schlüssel):', idx.size);
}
if (result.problems.length > 0) { process.exit(1); }
