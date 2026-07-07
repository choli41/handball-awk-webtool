/*
 * logic.js – 1:1-Port der Fachlogik aus reference/spielerplus_to_js_import.py
 * (Source of Truth). Keine eigenen Regeln erfinden; Abweichungen nur nach Rückfrage.
 * Klassisches Script (kein ES-Modul), damit die Seite auch via file:// läuft.
 */
(function (global) {
  'use strict';

  // ========================================================================
  // CONFIG – Spiegel des CONFIG-Blocks im Referenz-Script.
  // Phase 2 macht diese Werte im UI einstellbar (nur in-memory).
  // ========================================================================
  var defaultConfig = {
    excludePersonennummern: [],                 // z. B. ["1234567"]
    presentStatuses: ['STATUS_CONFIRMED'],
    typeMap: {
      training: 'Training',
      game: 'Wettkampf',
      event: null,
      tournament: 'Wettkampf',
    },
    // Sonst übersprungene Termine erzwingen, z. B. { "10.04.2026": "Training" }
    dateTypeOverrides: { '10.04.2026': 'Training' },
    trainingOrt: 'Gymnasium Laufen',
    // Erweiterung gegenüber dem Referenz-Script (auf Wunsch der Trainer):
    // Ort je Wochentag; leer/fehlt = trainingOrt. Mit leerem Muster identisches
    // Verhalten wie die Referenz.
    trainingOrtByWeekday: {},                   // z. B. { 4: 'Halle West' }
    trainingDauer: '90',                        // Minuten
    trainingTimeByWeekday: { 0: '20:45', 4: '19:15' },   // Mo=0 … So=6
    defaultTrainingTime: '20:00',
    trainingTimeOverrides: {
      '12.01.2026': '19:15',
      '16.01.2026': '20:45',
    },
    wettkampfDauer: '',                         // NG 2: Minuten, sonst leer
    // Erweiterung (ROADMAP Phase 3): manuelle Zuordnung nicht zuordenbarer
    // Spielerplus-Namen. rawName -> Roster-Key oder IGNORE_ASSIGNMENT.
    // Mit leerer Tabelle identisches Verhalten wie die Referenz.
    manualAssignments: {},
  };

  var IGNORE_ASSIGNMENT = '__ignore__';

  var HEADER_AKTIVITAETEN = ['AKTIVITAETSTYP', 'DATUM', 'ZEIT', 'DAUER', 'ORT', 'FOKUS'];
  var HEADER_AWK = ['PERSONENNUMMER', 'FUNKTION', 'DATUM', 'AKTIVITÄTSTYP', 'ZEIT', 'DAUER', 'ORT'];

  var SKIP_UNKNOWN = 'SKIP_UNKNOWN';
  var KEY_SEP = '\u0000';

  // ========================================================================
  // Hilfsfunktionen (Namensabgleich, Datum)
  // ========================================================================

  function norm(s) {
    return (s || '').normalize('NFC').trim().toLowerCase();
  }

  function splitWords(s) {
    return norm(s).split(/\s+/).filter(function (w) { return w !== ''; });
  }

  /** (erstes Vornamen-Wort, letztes Nachnamen-Wort) als String-Schlüssel */
  function nameKey(vorname, nachname) {
    var v = splitWords(vorname);
    var n = splitWords(nachname);
    if (v.length === 0 || n.length === 0) { return null; }
    return v[0] + KEY_SEP + n[n.length - 1];
  }

  /** Spielerplus "Vorname … Nachname" -> (erstes Wort, letztes Wort) */
  function spNameKey(full) {
    var t = splitWords(full);
    if (t.length < 2) { return null; }
    return t[0] + KEY_SEP + t[t.length - 1];
  }

  /** "TT-MM-JJJJ" -> UTC-Date (nur Datum) */
  function parseDate(s) {
    var m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
    if (!m) { throw new Error('Ungültiges Datum: "' + s + '" (erwartet TT-MM-JJJJ)'); }
    return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function fmtDate(d) {
    return pad2(d.getUTCDate()) + '.' + pad2(d.getUTCMonth() + 1) + '.' + d.getUTCFullYear();
  }

  /** Wochentag mit Montag=0 (wie Python date.weekday()) */
  function weekday(d) {
    return (d.getUTCDay() + 6) % 7;
  }

  function cmpStr(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  // ========================================================================
  // Kernlogik – Funktionsnamen entsprechen dem Referenz-Script
  // ========================================================================

  /** NDS-Zeilen (geparst) -> Map key -> [[pnr, anzeigename, funktion], …] */
  function loadNds(rows, funktion) {
    var index = new Map();
    rows.forEach(function (row) {
      var pnr = (row['PERSONENNUMMER'] || '').trim();
      var vor = (row['VORNAME'] || '').trim();
      var nam = (row['NAME'] || '').trim();
      if (!pnr) { return; }
      var key = nameKey(vor, nam);
      if (key) {
        if (!index.has(key)) { index.set(key, []); }
        index.get(key).push([pnr, (vor + ' ' + nam).trim(), funktion]);
      }
    });
    return index;
  }

  function mapType(config, eventType, dt) {
    var raw = Object.prototype.hasOwnProperty.call(config.typeMap, eventType)
      ? config.typeMap[eventType]
      : SKIP_UNKNOWN;
    if (raw === null || raw === SKIP_UNKNOWN) {
      var override = config.dateTypeOverrides[fmtDate(dt)];
      return override !== undefined ? override : raw;
    }
    return raw;
  }

  /**
   * NDS-Indexe -> flacher Roster (key -> [pnr, name, funktion]).
   * Liefert zusätzlich mehrdeutige Treffer und bewusst ausgeschlossene Keys.
   */
  function buildRoster(config, ndsIndexes) {
    var exclude = new Set(config.excludePersonennummern);
    var merged = new Map();
    ndsIndexes.forEach(function (idx) {
      idx.forEach(function (entries, key) {
        if (!merged.has(key)) { merged.set(key, []); }
        Array.prototype.push.apply(merged.get(key), entries);
      });
    });
    var roster = new Map();
    var ambiguous = [];
    var excludedKeys = new Set();
    merged.forEach(function (entries, key) {
      var kept = entries.filter(function (e) { return !exclude.has(e[0]); });
      if (kept.length === 0) {
        excludedKeys.add(key);          // nur wegen Ausschluss weggefallen
        return;
      }
      if (kept.length > 1) { ambiguous.push({ key: key, entries: kept }); }
      roster.set(key, kept[0]);
    });
    return { roster: roster, ambiguous: ambiguous, excludedKeys: excludedKeys };
  }

  /** Spielerplus-Zeilen (geparst) -> Records + übersprungene Termine */
  function loadSpielerplus(config, rows) {
    var records = [];
    var skipped = new Map();            // dedupliziert wie das Python-Set
    rows.forEach(function (row) {
      var name = (row['user_name'] || '').trim();
      var dt = parseDate((row['event_date_start'] || '').trim());
      var etype = (row['event_type'] || '').trim();
      var typ = mapType(config, etype, dt);
      if (typ === null || typ === SKIP_UNKNOWN) {
        var ename = (row['event_name'] || '').trim();
        skipped.set(fmtDate(dt) + '\u0000' + etype + '\u0000' + ename,
          { date: dt, etype: etype, eventName: ename });
        return;
      }
      records.push({
        date: dt, typ: typ,
        status: (row['user_participation'] || '').trim(),
        name: name,
      });
    });
    var skippedList = Array.from(skipped.values()).sort(function (a, b) {
      return (a.date - b.date) || cmpStr(a.etype, b.etype) || cmpStr(a.eventName, b.eventName);
    });
    return { records: records, skipped: skippedList };
  }

  function trainingTime(config, dt) {
    var key = fmtDate(dt);
    if (Object.prototype.hasOwnProperty.call(config.trainingTimeOverrides, key)) {
      return config.trainingTimeOverrides[key];
    }
    var byDay = config.trainingTimeByWeekday[weekday(dt)];
    return byDay !== undefined ? byDay : config.defaultTrainingTime;
  }

  function trainingLocation(config, dt) {
    var byWeekday = (config.trainingOrtByWeekday || {})[weekday(dt)];
    return byWeekday !== undefined && byWeekday !== '' ? byWeekday : config.trainingOrt;
  }

  /** -> [zeit, dauer, ort] */
  function activityFields(config, dt, typ) {
    if (typ === 'Training') {
      return [trainingTime(config, dt), config.trainingDauer, trainingLocation(config, dt)];
    }
    return ['', config.wettkampfDauer, ''];
  }

  /**
   * Erzeugt Aktivitäten- und AWK-Zeilen. Matcht SP-Namen gegen den Roster.
   */
  function build(config, records, roster, excludedKeys) {
    var presentStatuses = new Set(config.presentStatuses);
    var activities = new Map();         // actKey -> {date, typ}
    var present = new Map();            // actKey -> Set(matchKey)
    var unmatched = new Set();          // SP-Namen ohne NDS-Treffer

    var manual = config.manualAssignments || {};

    records.forEach(function (r) {
      var key = spNameKey(r.name);
      if (key === null || !roster.has(key)) {
        var assigned = Object.prototype.hasOwnProperty.call(manual, r.name)
          ? manual[r.name] : undefined;
        if (assigned === IGNORE_ASSIGNMENT) { return; }  // bewusst ignoriert
        if (assigned !== undefined && roster.has(assigned)) {
          key = assigned;                                // manuell zugeordnet
        } else {
          if (key === null || !excludedKeys.has(key)) {  // Ausgeschlossene nicht melden
            unmatched.add(r.name);
          }
          return;
        }
      }
      var actKey = r.date.getTime() + KEY_SEP + r.typ;
      activities.set(actKey, { date: r.date, typ: r.typ });
      if (presentStatuses.has(r.status)) {
        if (!present.has(actKey)) { present.set(actKey, new Set()); }
        present.get(actKey).add(key);
      }
    });

    var acts = Array.from(activities.entries());
    var cmpAct = function (a, b) {
      return (a[1].date - b[1].date) || cmpStr(a[1].typ, b[1].typ);
    };

    // Aktivitäten-Zeilen (neueste zuerst, wie in der J+S-Vorlage)
    var aktRows = acts.slice().sort(function (a, b) { return -cmpAct(a, b); })
      .map(function (entry) {
        var act = entry[1];
        var f = activityFields(config, act.date, act.typ);
        return [act.typ, fmtDate(act.date), f[0], f[1], f[2], ''];
      });

    // AWK-Zeilen (chronologisch; pro Tag Leiter zuerst, dann Personennummer)
    var awkRows = [];
    acts.slice().sort(cmpAct).forEach(function (entry) {
      var actKey = entry[0];
      var act = entry[1];
      var f = activityFields(config, act.date, act.typ);
      var rowsHere = [];
      (present.get(actKey) || new Set()).forEach(function (key) {
        var e = roster.get(key);        // [pnr, name, funktion]
        rowsHere.push([e[0], e[2], fmtDate(act.date), act.typ, f[0], f[1], f[2]]);
      });
      rowsHere.sort(function (a, b) {
        var la = a[1] !== 'Leiter/in' ? 1 : 0;
        var lb = b[1] !== 'Leiter/in' ? 1 : 0;
        return (la - lb) || cmpStr(a[0], b[0]);
      });
      Array.prototype.push.apply(awkRows, rowsHere);
    });

    return {
      aktRows: aktRows,
      awkRows: awkRows,
      unmatched: Array.from(unmatched).sort(cmpStr),
    };
  }

  /** BASPO-Pflichtfeldregeln (Zeilennummern wie in der Datei, Kopf = Zeile 1) */
  function validateAwk(rows) {
    var problems = [];
    rows.forEach(function (r, i) {
      var line = i + 2;
      var funk = r[1], datum = r[2], typ = r[3], zeit = r[4], dauer = r[5], ort = r[6];
      // Schutz vor Formel-Injection aus manipulierten NDS-Dateien: eine echte
      // Personennummer ist rein numerisch (ändert keine Ausgabebytes, nur Protokoll).
      if (!/^\d+$/.test(r[0])) {
        problems.push('Zeile ' + line + ": PERSONENNUMMER '" + r[0] +
          "' ist nicht numerisch – NDS-Datei prüfen (möglicher Manipulationsversuch)");
      }
      if (funk !== 'Teilnehmer/in' && funk !== 'Leiter/in') {
        problems.push('Zeile ' + line + ": FUNKTION '" + funk + "' ungültig");
      }
      if (typ === 'Training') {
        if (!zeit) { problems.push('Zeile ' + line + ' (' + datum + '): ZEIT fehlt (Pflicht bei Training)'); }
        if (!dauer) { problems.push('Zeile ' + line + ' (' + datum + '): DAUER fehlt (Pflicht)'); }
        if (!ort) { problems.push('Zeile ' + line + ' (' + datum + '): ORT fehlt (Pflicht bei Training)'); }
      } else if (typ === 'Wettkampf') {
        if (zeit) { problems.push('Zeile ' + line + ' (' + datum + '): ZEIT bei Wettkampf nicht erlaubt'); }
        if (ort) { problems.push('Zeile ' + line + ' (' + datum + '): ORT bei Wettkampf nicht erlaubt'); }
      }
    });
    return problems;
  }

  /**
   * Gesamtablauf wie main() im Referenz-Script: aus drei geparsten
   * CSV-Inhalten die Ausgabezeilen und alle Protokoll-Infos erzeugen.
   * leiterRows darf null sein (Referenz: Warnung, weiter ohne Leiter).
   */
  function processAll(config, spielerplusRows, teilnehmendeRows, leiterRows) {
    var ndsIndexes = [loadNds(teilnehmendeRows, 'Teilnehmer/in')];
    if (leiterRows !== null && leiterRows !== undefined) {
      ndsIndexes.push(loadNds(leiterRows, 'Leiter/in'));
    }
    var rosterResult = buildRoster(config, ndsIndexes);
    var spResult = loadSpielerplus(config, spielerplusRows);
    var built = build(config, spResult.records, rosterResult.roster, rosterResult.excludedKeys);
    return {
      aktRows: built.aktRows,
      awkRows: built.awkRows,
      unmatched: built.unmatched,
      skipped: spResult.skipped,
      ambiguous: rosterResult.ambiguous,
      problems: validateAwk(built.awkRows),
      roster: rosterResult.roster,
    };
  }

  var api = {
    defaultConfig: defaultConfig,
    HEADER_AKTIVITAETEN: HEADER_AKTIVITAETEN,
    HEADER_AWK: HEADER_AWK,
    KEY_SEP: KEY_SEP,
    IGNORE_ASSIGNMENT: IGNORE_ASSIGNMENT,
    norm: norm,
    nameKey: nameKey,
    spNameKey: spNameKey,
    parseDate: parseDate,
    fmtDate: fmtDate,
    loadNds: loadNds,
    mapType: mapType,
    buildRoster: buildRoster,
    loadSpielerplus: loadSpielerplus,
    trainingTime: trainingTime,
    trainingLocation: trainingLocation,
    activityFields: activityFields,
    build: build,
    validateAwk: validateAwk,
    processAll: processAll,
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  global.SpLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
