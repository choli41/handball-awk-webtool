/*
 * xlsx.js – minimaler XLSX-Reader für die NDS-Exporte (ein Sheet, erste Zeile
 * = Kopf). Ohne externe Bibliothek: ZIP-Parsing von Hand, Deflate über das
 * native DecompressionStream('deflate-raw'), XML tolerant per Regex (die
 * Dateien sind maschinell erzeugt). Läuft im Browser und in Node (Tests).
 * Datensparsamkeit: liefert nur die Zellwerte an den Aufrufer; welche Spalten
 * verwendet werden, entscheidet logic.js (nur Personennummer/Name/Vorname).
 */
(function (global) {
  'use strict';

  // ---------------- ZIP ----------------

  function u16(view, off) { return view.getUint16(off, true); }
  function u32(view, off) { return view.getUint32(off, true); }

  /** Zentrale ZIP-Verzeichniseinträge lesen: name -> {method, start, csize} */
  function readZipEntries(buf) {
    var view = new DataView(buf);
    var bytes = new Uint8Array(buf);

    // End of Central Directory (Signatur 0x06054b50) von hinten suchen
    var eocd = -1;
    var min = Math.max(0, buf.byteLength - 65558);
    for (var i = buf.byteLength - 22; i >= min; i--) {
      if (u32(view, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) { throw new Error('Keine gültige Excel-Datei (ZIP-Ende fehlt).'); }
    var count = u16(view, eocd + 10);
    var cdOff = u32(view, eocd + 16);

    var entries = Object.create(null);
    var p = cdOff;
    var decoder = new TextDecoder('utf-8');
    for (var e = 0; e < count; e++) {
      if (p + 46 > buf.byteLength || u32(view, p) !== 0x02014b50) {
        throw new Error('Excel-Datei beschädigt (ZIP-Verzeichnis).');
      }
      var method = u16(view, p + 10);
      var csize = u32(view, p + 20);
      var nameLen = u16(view, p + 28);
      var extraLen = u16(view, p + 30);
      var commentLen = u16(view, p + 32);
      var localOff = u32(view, p + 42);
      var name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));

      // Datenbeginn steht im lokalen Header (eigene Name-/Extra-Längen!)
      if (localOff + 30 > buf.byteLength) {
        throw new Error('Excel-Datei beschädigt (ZIP-Offset ausserhalb der Datei).');
      }
      var lNameLen = u16(view, localOff + 26);
      var lExtraLen = u16(view, localOff + 28);
      var start = localOff + 30 + lNameLen + lExtraLen;
      if (start + csize > buf.byteLength) {
        throw new Error('Excel-Datei beschädigt (ZIP-Offset ausserhalb der Datei).');
      }
      entries[name] = { method: method, csize: csize, start: start };
      p += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  /** Einen ZIP-Eintrag als UTF-8-Text entpacken */
  function extractText(buf, entry) {
    var data = new Uint8Array(buf, entry.start, entry.csize);
    if (entry.method === 0) {
      return Promise.resolve(new TextDecoder('utf-8').decode(data));
    }
    if (entry.method !== 8) {
      return Promise.reject(new Error('Excel-Datei nutzt eine nicht unterstützte Kompression.'));
    }
    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject(new Error('Dieser Browser kann keine Excel-Dateien entpacken – ' +
        'bitte einen aktuellen Browser verwenden oder die Datei als CSV speichern.'));
    }
    // Dekompressionsgrösse begrenzen (Schutz vor Zip-Bomben: Deflate kann
    // ~1000:1 erreichen; ohne Limit friert der Tab an OOM ein).
    var MAX_XML_BYTES = 100 * 1024 * 1024;
    var stream = new Blob([data]).stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    var reader = stream.getReader();
    var chunks = [];
    var total = 0;
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) {
          var all = new Uint8Array(total);
          var off = 0;
          chunks.forEach(function (c) { all.set(c, off); off += c.length; });
          return new TextDecoder('utf-8').decode(all);
        }
        total += r.value.length;
        if (total > MAX_XML_BYTES) {
          reader.cancel();
          throw new Error('Excel-Datei ist unplausibel gross – Verarbeitung abgebrochen.');
        }
        chunks.push(r.value);
        return pump();
      });
    }
    return pump();
  }

  // ---------------- XML (tolerant, für maschinell erzeugte Dateien) ----------------

  function xmlDecode(s) {
    return s
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, h) { return String.fromCodePoint(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCodePoint(Number(d)); })
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  /** Alle <t>-Inhalte innerhalb eines Fragments zusammenfügen */
  function joinTexts(fragment) {
    var out = '';
    var re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    var m;
    while ((m = re.exec(fragment)) !== null) { out += xmlDecode(m[1]); }
    return out;
  }

  function parseSharedStrings(xml) {
    var strings = [];
    if (!xml) { return strings; }
    var re = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
    var m;
    while ((m = re.exec(xml)) !== null) { strings.push(joinTexts(m[1])); }
    return strings;
  }

  function attr(tag, name) {
    var m = new RegExp('\\b' + name + '="([^"]*)"').exec(tag);
    return m ? m[1] : null;
  }

  /** Spaltenreferenz "B2" -> 1 (A=0) */
  function colIndex(ref) {
    var idx = 0;
    for (var i = 0; i < ref.length; i++) {
      var c = ref.charCodeAt(i);
      if (c < 65 || c > 90) { break; }
      idx = idx * 26 + (c - 64);
    }
    return idx - 1;
  }

  /** Sheet-XML -> Array von Zeilen (Arrays von Strings, per Spaltenindex) */
  function parseSheet(xml, strings) {
    var rows = [];
    var rowRe = /<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g;
    var cellRe = /<c(\s[^>]*)?(?:\/>|>([\s\S]*?)<\/c>)/g;
    var rm;
    while ((rm = rowRe.exec(xml)) !== null) {
      var cells = [];
      var next = 0;
      var cm;
      while ((cm = cellRe.exec(rm[1])) !== null) {
        var tag = cm[1] || '';
        var inner = cm[2] || '';
        var ref = attr(tag, 'r');
        var col = ref !== null ? colIndex(ref) : next;
        // Excel-Maximum ist Spalte XFD (16384) – alles darüber ist manipuliert
        // und würde sonst ein Riesen-Array materialisieren (Tab-Freeze/OOM).
        if (col < 0 || col > 16383) {
          throw new Error('Excel-Datei beschädigt (ungültige Zellreferenz).');
        }
        next = col + 1;
        var type = attr(tag, 't');
        var value = '';
        if (type === 'inlineStr') {
          value = joinTexts(inner);
        } else {
          var vm = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inner);
          var raw = vm ? xmlDecode(vm[1]) : '';
          if (type === 's') {
            value = strings[Number(raw)] !== undefined ? strings[Number(raw)] : '';
          } else {
            value = raw;
          }
        }
        cells[col] = value;
      }
      // Lücken auffüllen, damit header/rows sauber zugeordnet werden
      for (var i = 0; i < cells.length; i++) {
        if (cells[i] === undefined) { cells[i] = ''; }
      }
      rows.push(cells);
    }
    return rows;
  }

  // ---------------- API ----------------

  /**
   * XLSX-ArrayBuffer -> {header, rows} wie SpCsv.parseDict:
   * erstes Sheet, erste Zeile = Kopf, Rest als Objekte.
   */
  function parseInner(buf) {
    var entries;
    try {
      entries = readZipEntries(buf);
    } catch (err) {
      return Promise.reject(err);
    }

    var sheetName = 'xl/worksheets/sheet1.xml';
    if (!entries[sheetName]) {
      var candidates = Object.keys(entries).filter(function (n) {
        return /^xl\/worksheets\/[^/]+\.xml$/.test(n);
      }).sort();
      if (candidates.length === 0) {
        return Promise.reject(new Error('Excel-Datei enthält kein Tabellenblatt.'));
      }
      sheetName = candidates[0];
    }

    var sharedPromise = entries['xl/sharedStrings.xml']
      ? extractText(buf, entries['xl/sharedStrings.xml'])
      : Promise.resolve('');

    return Promise.all([sharedPromise, extractText(buf, entries[sheetName])])
      .then(function (texts) {
        var strings = parseSharedStrings(texts[0]);
        var grid = parseSheet(texts[1], strings);
        if (grid.length === 0) { return { header: [], rows: [] }; }
        var header = grid[0].map(function (h) { return String(h).trim(); });
        var rows = [];
        for (var r = 1; r < grid.length; r++) {
          var rec = grid[r];
          var allEmpty = rec.every(function (v) { return v === ''; });
          if (allEmpty) { continue; }
          var obj = Object.create(null);
          for (var c = 0; c < header.length; c++) {
            obj[header[c]] = rec[c] !== undefined ? rec[c] : '';
          }
          rows.push(obj);
        }
        return { header: header, rows: rows };
      });
  }

  /**
   * Öffentliche Schnittstelle: übersetzt unerwartete Low-Level-Fehler
   * (z. B. RangeError bei kaputten ZIP-Offsets) in eine verständliche
   * deutsche Meldung. Bereits präzise eigene Meldungen bleiben erhalten.
   */
  function parse(buf) {
    return Promise.resolve().then(function () {
      return parseInner(buf);
    }).catch(function (err) {
      var msg = err && typeof err.message === 'string' ? err.message : '';
      if (/^(Excel-Datei|Keine gültige Excel|Dieser Browser)/.test(msg)) {
        throw err;                     // eigene, bereits verständliche Meldung
      }
      throw new Error('Excel-Datei konnte nicht gelesen werden – ' +
        'beschädigt oder kein gültiges .xlsx-Format.');
    });
  }

  var api = { parse: parse };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  global.SpXlsx = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
