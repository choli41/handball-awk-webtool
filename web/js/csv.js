/*
 * csv.js – CSV-Parsing und -Schreiben, kompatibel zum Python-csv-Modul
 * (Referenz: reference/spielerplus_to_js_import.py, DictReader/writer mit ';').
 * Klassisches Script (kein ES-Modul), damit die Seite auch via file:// läuft.
 */
(function (global) {
  'use strict';

  var DELIMITER = ';';
  var QUOTE = '"';

  /**
   * Parst CSV-Text in Zeilen-Arrays. Entfernt ein führendes BOM
   * (entspricht Python encoding="utf-8-sig"). Unterstützt Anführungszeichen
   * wie das Python-csv-Modul (Standard-Dialekt, doubled quotes).
   */
  function parseRecords(text) {
    if (text.charCodeAt(0) === 0xfeff) {
      text = text.slice(1);
    }
    var records = [];
    var row = [];
    var field = '';
    var inQuotes = false;
    var i = 0;
    var n = text.length;

    function endField() { row.push(field); field = ''; }
    function endRow() { endField(); records.push(row); row = []; }

    while (i < n) {
      var c = text[i];
      if (inQuotes) {
        if (c === QUOTE) {
          if (text[i + 1] === QUOTE) { field += QUOTE; i += 2; continue; }
          inQuotes = false; i += 1; continue;
        }
        field += c; i += 1; continue;
      }
      if (c === QUOTE && field === '') { inQuotes = true; i += 1; continue; }
      if (c === DELIMITER) { endField(); i += 1; continue; }
      if (c === '\r') {
        if (text[i + 1] === '\n') { i += 2; } else { i += 1; }
        endRow(); continue;
      }
      if (c === '\n') { i += 1; endRow(); continue; }
      field += c; i += 1;
    }
    // Letzte Zeile ohne abschliessenden Zeilenumbruch
    if (field !== '' || row.length > 0) { endRow(); }
    return records;
  }

  /**
   * Wie Python csv.DictReader: erste Zeile = Kopf, Rest als Objekte.
   * Fehlende Felder werden zu "" (Python: None -> im Script via `or ""`).
   */
  function parseDict(text) {
    var records = parseRecords(text);
    if (records.length === 0) { return { header: [], rows: [] }; }
    var header = records[0];
    var rows = [];
    for (var r = 1; r < records.length; r++) {
      var rec = records[r];
      // Leere Zeilen überspringen (wie DictReader bei komplett leerer Zeile)
      if (rec.length === 1 && rec[0] === '') { continue; }
      var obj = Object.create(null);   // Datei-Kopfzeilen nie auf Object.prototype
      for (var c = 0; c < header.length; c++) {
        obj[header[c]] = rec[c] !== undefined ? rec[c] : '';
      }
      rows.push(obj);
    }
    return { header: header, rows: rows };
  }

  /**
   * Ein Feld wie Python csv.writer (QUOTE_MINIMAL) kodieren:
   * Anführungszeichen nur, wenn Trenner, Quote oder Zeilenumbruch enthalten.
   */
  function encodeField(value) {
    var s = String(value);
    if (s.indexOf(DELIMITER) !== -1 || s.indexOf(QUOTE) !== -1 ||
        s.indexOf('\r') !== -1 || s.indexOf('\n') !== -1) {
      return QUOTE + s.split(QUOTE).join(QUOTE + QUOTE) + QUOTE;
    }
    return s;
  }

  /**
   * Erzeugt den CSV-Inhalt (ohne BOM) mit ';' und CRLF –
   * byte-identisch zu csv.writer(delimiter=";", lineterminator="\r\n").
   */
  function writeCsv(header, rows) {
    var lines = [header].concat(rows).map(function (row) {
      return row.map(encodeField).join(DELIMITER);
    });
    return lines.join('\r\n') + '\r\n';
  }

  var api = { parseRecords: parseRecords, parseDict: parseDict, writeCsv: writeCsv };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  global.SpCsv = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
