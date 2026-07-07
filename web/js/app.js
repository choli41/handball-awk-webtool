/*
 * app.js – UI-Anbindung: Dateien einlesen, Einstellungen auslesen, Logik
 * ausführen, Downloads anbieten.
 * Datenschutz: alles nur in-memory im Browser; kein Upload, keine Persistenz,
 * kein console.log mit Personendaten (siehe CLAUDE.md / docs/DATENSCHUTZ.md).
 */
(function () {
  'use strict';

  var files = { spielerplus: null, teilnehmende: null, leiter: null };
  var objectUrls = [];
  var hasResults = false;
  var processing = false;
  var manualAssignments = {};      // SP-Name -> Roster-Key | IGNORE_ASSIGNMENT
  var encodingNotes = [];          // Hinweise "Datei war nicht UTF-8"

  function el(id) { return document.getElementById(id); }

  var inputs = {
    spielerplus: el('spielerplus'),
    teilnehmende: el('teilnehmende'),
    leiter: el('leiter'),
  };
  var generateBtn = el('generate');
  var generateHint = el('generate-hint');
  var downloadsWrap = el('downloads-wrap');
  var downloadsEl = el('downloads');
  var unmatchedWrap = el('unmatched-wrap');
  var unmatchedList = el('unmatched-list');
  var logEl = el('log');

  // ------------------------------------------------------------------
  // Einstellungen (Phase 2): Standardwerte vorbelegen, beim Erzeugen lesen
  // ------------------------------------------------------------------

  var DATE_RE = /^\d{2}\.\d{2}\.\d{4}$/;
  var TIME_RE = /^\d{2}:\d{2}$/;
  var WEEKDAYS_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

  function initSettings() {
    var cfg = SpLogic.defaultConfig;
    el('cfg-ort').value = cfg.trainingOrt;
    el('cfg-dauer').value = cfg.trainingDauer;
    el('cfg-default-zeit').value = cfg.defaultTrainingTime;
    for (var d = 0; d < 7; d++) {
      var t = cfg.trainingTimeByWeekday[d];
      el('cfg-zeit-' + d).value = t !== undefined ? t : '';
      var o = (cfg.trainingOrtByWeekday || {})[d];
      el('cfg-ort-' + d).value = o !== undefined ? o : '';
    }
    el('cfg-zeit-overrides').value = Object.keys(cfg.trainingTimeOverrides)
      .map(function (k) { return k + ' ' + cfg.trainingTimeOverrides[k]; }).join('\n');
    el('cfg-typ-overrides').value = Object.keys(cfg.dateTypeOverrides)
      .map(function (k) { return k + ' ' + cfg.dateTypeOverrides[k]; }).join('\n');
    el('cfg-exclude').value = cfg.excludePersonennummern.join(', ');
    el('cfg-ng').value = cfg.wettkampfDauer ? 'NG2' : 'NG1';
    el('cfg-wk-dauer').value = cfg.wettkampfDauer;
    updateNgState();
    updateSettingsPreview();
    el('cfg-ng').addEventListener('change', updateNgState);
    // Geänderte Einstellungen: Vorschau aktualisieren, alte Ergebnisse verwerfen
    el('settings').addEventListener('change', function () {
      updateSettingsPreview();
      invalidateResults();
    });
  }

  function updateNgState() {
    el('cfg-wk-dauer').disabled = el('cfg-ng').value !== 'NG2';
  }

  /** Wirksame Kernwerte in der Summary-Zeile anzeigen (Punkt: verborgene Defaults) */
  function updateSettingsPreview() {
    var parts = [];
    parts.push('Ort: ' + (el('cfg-ort').value.trim() || '—'));
    parts.push((el('cfg-dauer').value || '—') + ' Min');
    var times = [];
    for (var d = 0; d < 7; d++) {
      var t = el('cfg-zeit-' + d).value.trim();
      if (t) { times.push(WEEKDAYS_SHORT[d] + ' ' + t); }
    }
    parts.push(times.length > 0 ? times.join(' / ') : 'Zeit ' + el('cfg-default-zeit').value);
    el('settings-preview').textContent = '– ' + parts.join(' · ');
  }

  function fail(msg, fieldId) {
    var err = new Error('Einstellungen: ' + msg);
    err.settingsFieldId = fieldId || null;
    throw err;
  }

  function requireMinutes(value, label, fieldId) {
    var s = String(value).trim();
    if (!/^\d+$/.test(s) || Number(s) < 1) {
      fail(label + ' muss eine ganze Minutenzahl sein (aktuell: "' + s + '").', fieldId);
    }
    return s;
  }

  /** Textarea-Zeilen "TT.MM.JJJJ <Wert>" -> Objekt {datum: wert} */
  function parseDateValueLines(text, label, fieldId, checkValue) {
    var out = {};
    text.split('\n').forEach(function (line, i) {
      var t = line.trim();
      if (!t) { return; }
      var parts = t.split(/\s+/);
      if (parts.length !== 2 || !DATE_RE.test(parts[0])) {
        fail(label + ', Zeile ' + (i + 1) + ': erwartet "TT.MM.JJJJ <Wert>", erhalten "' + t + '".', fieldId);
      }
      checkValue(parts[1], label, i + 1, fieldId);
      out[parts[0]] = parts[1];
    });
    return out;
  }

  function checkTime(value, label, line, fieldId) {
    if (!TIME_RE.test(value)) {
      fail(label + ', Zeile ' + line + ': Zeit "' + value + '" nicht im Format HH:MM.', fieldId);
    }
  }

  function checkTyp(value, label, line, fieldId) {
    if (value !== 'Training' && value !== 'Wettkampf') {
      fail(label + ', Zeile ' + line + ': Typ "' + value + '" muss Training oder Wettkampf sein.', fieldId);
    }
  }

  /** Liest das Formular in ein Config-Objekt (Struktur wie SpLogic.defaultConfig). */
  function buildConfig() {
    var ort = el('cfg-ort').value.trim();
    if (!ort) { fail('Trainings-Ort darf nicht leer sein (Pflichtfeld bei Training).', 'cfg-ort'); }

    var defaultZeit = el('cfg-default-zeit').value.trim();
    if (!TIME_RE.test(defaultZeit)) { fail('Standard-Trainingszeit fehlt oder ist ungültig.', 'cfg-default-zeit'); }

    var byWeekday = {};
    var ortByWeekday = {};
    for (var d = 0; d < 7; d++) {
      var t = el('cfg-zeit-' + d).value.trim();
      if (t) {
        if (!TIME_RE.test(t)) {
          fail('Trainingszeit für ' + WEEKDAYS_SHORT[d] + ' ist ungültig.', 'cfg-zeit-' + d);
        }
        byWeekday[d] = t;
      }
      var o = el('cfg-ort-' + d).value.trim();
      if (o) { ortByWeekday[d] = o; }
    }

    var wettkampfDauer = '';
    if (el('cfg-ng').value === 'NG2') {
      wettkampfDauer = requireMinutes(el('cfg-wk-dauer').value, 'Wettkampf-Dauer (NG 2)', 'cfg-wk-dauer');
    }

    var exclude = el('cfg-exclude').value.split(/[\s,;]+/)
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return s !== ''; });

    return {
      excludePersonennummern: exclude,
      presentStatuses: SpLogic.defaultConfig.presentStatuses,
      typeMap: SpLogic.defaultConfig.typeMap,
      dateTypeOverrides: parseDateValueLines(
        el('cfg-typ-overrides').value, 'Termine erzwingen', 'cfg-typ-overrides', checkTyp),
      trainingOrt: ort,
      trainingOrtByWeekday: ortByWeekday,
      trainingDauer: requireMinutes(el('cfg-dauer').value, 'Trainings-Dauer', 'cfg-dauer'),
      trainingTimeByWeekday: byWeekday,
      defaultTrainingTime: defaultZeit,
      trainingTimeOverrides: parseDateValueLines(
        el('cfg-zeit-overrides').value, 'Zeit-Ausnahmen', 'cfg-zeit-overrides', checkTime),
      wettkampfDauer: wettkampfDauer,
      manualAssignments: manualAssignments,
    };
  }

  // ------------------------------------------------------------------
  // Dateiauswahl (inkl. Drag & Drop) und Ablauf-Status
  // ------------------------------------------------------------------

  function missingFiles() {
    var missing = [];
    if (!files.spielerplus) { missing.push('Spielerplus-Anwesenheiten'); }
    if (!files.teilnehmende) { missing.push('NDS-Teilnehmende'); }
    return missing;
  }

  function updateButton() {
    var missing = missingFiles();
    generateBtn.disabled = missing.length > 0 || processing;
    if (processing) {
      generateHint.textContent = 'Verarbeite …';
    } else if (missing.length > 0) {
      generateHint.textContent = 'Es fehlen noch: ' + missing.join(', ') + '.';
    } else if (!files.leiter) {
      generateHint.textContent = 'Bereit. Hinweis: ohne Leiter-Export erscheinen keine Leiter in der AWK.';
    } else {
      generateHint.textContent = 'Bereit.';
    }
  }

  /** Alte Ergebnisse verwerfen, sobald Eingaben oder Einstellungen ändern */
  function invalidateResults() {
    if (!hasResults) { return; }
    hasResults = false;
    downloadsWrap.hidden = true;
    downloadsEl.textContent = '';
    unmatchedWrap.hidden = true;
    unmatchedList.textContent = '';
    objectUrls.forEach(function (u) { URL.revokeObjectURL(u); });
    objectUrls = [];
    logEl.textContent = 'Eingaben geändert – bitte neu erzeugen.';
  }

  function onFileChosen(key, file) {
    files[key] = file || null;
    inputs[key].closest('.drop').classList.toggle('loaded', !!file);
    manualAssignments = {};        // andere Dateien -> alte Zuordnungen ungültig
    invalidateResults();
    updateButton();
  }

  Object.keys(inputs).forEach(function (key) {
    var input = inputs[key];
    input.addEventListener('change', function () {
      onFileChosen(key, input.files[0]);
    });
    var drop = input.closest('.drop');
    drop.addEventListener('dragover', function (ev) {
      ev.preventDefault();
      drop.classList.add('dragging');
    });
    drop.addEventListener('dragleave', function () {
      drop.classList.remove('dragging');
    });
    drop.addEventListener('drop', function (ev) {
      ev.preventDefault();
      drop.classList.remove('dragging');
      if (ev.dataTransfer.files.length > 0) {
        input.files = ev.dataTransfer.files;
        onFileChosen(key, ev.dataTransfer.files[0]);
      }
    });
  });

  // ------------------------------------------------------------------
  // Verarbeitung & Ausgabe
  // ------------------------------------------------------------------

  /**
   * Datei einlesen: XLSX (Magic Bytes "PK") oder CSV. Liefert {header, rows}.
   * CSV: erst strikt als UTF-8; schlägt das fehl (typisch: aus Excel als
   * "CSV" gespeichert), als Windows-1252 lesen und im Protokoll vermerken –
   * sonst gingen Umlaute still kaputt und Namen würden nicht mehr matchen.
   */
  function parseInput(file, label) {
    return file.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf);
      if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
        return SpXlsx.parse(buf);
      }
      var text;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      } catch (err) {
        text = new TextDecoder('windows-1252').decode(buf);
        encodingNotes.push(label + ': Datei ist nicht UTF-8 – als Windows-1252 ' +
          '(Excel/Windows) gelesen. Umlaute bitte im Ergebnis kontrollieren.');
      }
      return SpCsv.parseDict(text);
    });
  }

  /**
   * NDS-Kopfzeilen normalisieren: der CSV-Export liefert GROSSBUCHSTABEN
   * (PERSONENNUMMER), der Excel-Export gemischte Schreibweise (Personennummer).
   */
  function normalizeNdsHeader(parsed) {
    var header = parsed.header.map(function (h) { return h.trim().toUpperCase(); });
    var rows = parsed.rows.map(function (row) {
      var obj = Object.create(null);
      parsed.header.forEach(function (h, i) { obj[header[i]] = row[h]; });
      return obj;
    });
    return { header: header, rows: rows };
  }

  function checkColumns(parsed, required, label) {
    var missing = required.filter(function (col) {
      return parsed.header.indexOf(col) === -1;
    });
    if (missing.length > 0) {
      throw new Error(label + ': erwartete Spalten fehlen (' + missing.join(', ') +
        '). Ist die richtige Datei gewählt?');
    }
  }

  function makeDownload(filename, header, rows, num, total) {
    var content = '\uFEFF' + SpCsv.writeCsv(header, rows);   // UTF-8 mit BOM, CRLF, ';'
    var blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    objectUrls.push(url);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.textContent = num + '/' + total + ' – ' + filename;
    a.className = 'button-link';
    a.addEventListener('click', function () { a.classList.add('done'); });
    return a;
  }

  function keyToDisplay(key) {
    return key.split(SpLogic.KEY_SEP).join(' ');
  }

  // ---------- Protokoll: strukturierte Blöcke statt Textwüste ----------

  /** blocks: [{cls, title, lines, collapsible}] */
  function renderLog(blocks) {
    logEl.textContent = '';
    blocks.forEach(function (b) {
      var wrap = document.createElement('div');
      wrap.className = 'log-block' + (b.cls ? ' ' + b.cls : '');
      var body = document.createElement('div');
      body.textContent = (b.lines || []).join('\n');
      if (b.collapsible) {
        var det = document.createElement('details');
        var sum = document.createElement('summary');
        sum.textContent = b.title;
        det.appendChild(sum);
        det.appendChild(body);
        wrap.appendChild(det);
      } else {
        if (b.title) {
          var title = document.createElement('div');
          title.className = 'log-title';
          title.textContent = b.title;
          wrap.appendChild(title);
        }
        if (b.lines && b.lines.length > 0) { wrap.appendChild(body); }
      }
      logEl.appendChild(wrap);
    });
  }

  function renderError(message) {
    renderLog([{ cls: 'log-warn', title: 'FEHLER', lines: [message] }]);
  }

  /** Warnungen zuoberst, dann Validierung, Zahlen, Pro-Person-Liste einklappbar */
  function buildLogBlocks(result, config, leiterFehlt) {
    var blocks = [];

    if (result.unmatched.length > 0) {
      blocks.push({
        cls: 'log-warn',
        title: 'Nicht zuordenbare Spielerplus-Namen – diese Personen FEHLEN in der AWK:',
        lines: result.unmatched.map(function (n) { return '- ' + n; })
          .concat(['-> Oben im Abschnitt «Nicht zuordenbare Namen» zuordnen,',
            '   oder Person im NDS ergänzen bzw. Schreibweise prüfen.']),
      });
    }

    var assignedLines = [];
    Object.keys(manualAssignments).forEach(function (name) {
      var target = manualAssignments[name];
      if (target === SpLogic.IGNORE_ASSIGNMENT) {
        assignedLines.push('- ' + name + ' -> ignoriert (bewusst weggelassen)');
      } else if (result.roster.has(target)) {
        var e = result.roster.get(target);
        assignedLines.push('- ' + name + ' -> ' + e[1] + ', ' + e[2] + ' (' + e[0] + ')');
      }
    });
    if (assignedLines.length > 0) {
      blocks.push({ title: 'Manuell zugeordnet:', lines: assignedLines });
    }

    if (encodingNotes.length > 0) {
      blocks.push({
        title: 'Kodierungshinweis:',
        lines: encodingNotes.map(function (n) { return '- ' + n; }),
      });
    }

    if (result.ambiguous.length > 0) {
      blocks.push({
        cls: 'log-warn',
        title: 'Mehrdeutige Namen im NDS (gleicher Vor-/Nachname) – erster Treffer verwendet:',
        lines: result.ambiguous.map(function (a) {
          return '- ' + keyToDisplay(a.key) + ': ' + a.entries.map(function (e) {
            return e[0] + ' (' + e[1] + ')';
          }).join(', ');
        }),
      });
    }

    if (leiterFehlt) {
      blocks.push({
        cls: 'log-warn',
        title: 'Kein NDS-Leiter-Export gewählt – ohne Leiter fortgesetzt.',
        lines: [],
      });
    }

    if (result.skipped.length > 0) {
      blocks.push({
        title: 'Nicht als J+S-Aktivität gewertet (Typ ignoriert):',
        lines: result.skipped.map(function (s) {
          return '- ' + SpLogic.fmtDate(s.date) + '  [' + s.etype + ']  ' + s.eventName;
        }).concat(['-> Soll einer zählen: Einstellungen > Sonderfälle > "TT.MM.JJJJ Training" eintragen.']),
      });
    }

    if (config.excludePersonennummern.length > 0) {
      blocks.push({
        title: 'Ausgeschlossen (Personennummern):',
        lines: [config.excludePersonennummern.join(', ')],
      });
    }

    if (result.problems.length > 0) {
      blocks.push({
        cls: 'log-warn',
        title: 'BASPO-Validierung: Probleme gefunden – NICHT importieren:',
        lines: result.problems.map(function (p) { return '! ' + p; }),
      });
    }

    blocks.push({
      lines: ['Aktivitäten: ' + result.aktRows.length + ' Zeilen',
        'AWK: ' + result.awkRows.length + ' Zeilen'],
    });

    // Anwesenheiten pro Person (nur In-App-Anzeige, kein Logging)
    var perPnr = new Map();
    result.awkRows.forEach(function (r) {
      perPnr.set(r[0], (perPnr.get(r[0]) || 0) + 1);
    });
    var namesByPnr = new Map();
    result.roster.forEach(function (e) {
      namesByPnr.set(e[0], { name: e[1], funktion: e[2] });
    });
    if (perPnr.size > 0) {
      var personLines = Array.from(perPnr.entries()).sort(function (a, b) {
        var ia = namesByPnr.get(a[0]) || { funktion: '' };
        var ib = namesByPnr.get(b[0]) || { funktion: '' };
        var la = ia.funktion !== 'Leiter/in' ? 1 : 0;
        var lb = ib.funktion !== 'Leiter/in' ? 1 : 0;
        return (la - lb) || (b[1] - a[1]);
      }).map(function (entry) {
        var info = namesByPnr.get(entry[0]) || { name: '?', funktion: '?' };
        return info.funktion + '  ' + info.name + ' (' + entry[0] + ')  ' + entry[1];
      });
      blocks.push({
        collapsible: true,
        title: 'Anwesenheiten pro Person anzeigen (' + perPnr.size + ')',
        lines: personLines,
      });
    }

    if (result.problems.length === 0) {
      blocks.push({ cls: 'log-ok', lines: ['Validierung: OK (alle BASPO-Pflichtfeldregeln erfüllt).'] });
    }
    return blocks;
  }

  // ---------- Nicht zuordenbare Namen: Review-/Korrektur-Panel (Phase 3) ----------

  // Roster-Keys enthalten \u0000 (KEY_SEP) und überleben den Roundtrip durch
  // DOM-Attributwerte nicht – darum sind die <option>-Werte Indizes in dieses
  // Array, die eigentlichen Keys bleiben im JS-Speicher.
  var panelRosterKeys = [];

  /**
   * Panel mit einer Zeile je nicht zuordenbarem bzw. bereits manuell
   * zugeordnetem Namen: Auswahl einer NDS-Person, Ignorieren oder offen lassen.
   */
  function renderUnmatchedPanel(result) {
    var names = result.unmatched.slice();
    Object.keys(manualAssignments).forEach(function (n) {
      if (names.indexOf(n) === -1) { names.push(n); }
    });
    names.sort();

    unmatchedList.textContent = '';
    if (names.length === 0) {
      unmatchedWrap.hidden = true;
      return;
    }

    // NDS-Personen als Optionen (Leiter zuerst, dann alphabetisch)
    var persons = Array.from(result.roster.entries()).sort(function (a, b) {
      var la = a[1][2] !== 'Leiter/in' ? 1 : 0;
      var lb = b[1][2] !== 'Leiter/in' ? 1 : 0;
      return (la - lb) || (a[1][1] < b[1][1] ? -1 : a[1][1] > b[1][1] ? 1 : 0);
    });
    panelRosterKeys = persons.map(function (entry) { return entry[0]; });

    names.forEach(function (name) {
      var row = document.createElement('div');
      row.className = 'assign-row';
      var label = document.createElement('span');
      label.className = 'assign-name';
      label.textContent = name;
      var select = document.createElement('select');
      select.setAttribute('data-name', name);
      select.setAttribute('aria-label', 'Zuordnung für ' + name);

      var optNone = document.createElement('option');
      optNone.value = '';
      optNone.textContent = 'Nicht zugeordnet (fehlt in der AWK)';
      select.appendChild(optNone);
      var optIgnore = document.createElement('option');
      optIgnore.value = SpLogic.IGNORE_ASSIGNMENT;
      optIgnore.textContent = 'Ignorieren (bewusst weglassen)';
      select.appendChild(optIgnore);
      persons.forEach(function (entry, idx) {
        var opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = entry[1][1] + ' · ' + entry[1][2] + ' (' + entry[1][0] + ')';
        select.appendChild(opt);
      });

      var current = manualAssignments[name];
      if (current === SpLogic.IGNORE_ASSIGNMENT) {
        select.value = current;
      } else if (current !== undefined) {
        var idx = panelRosterKeys.indexOf(current);
        select.value = idx >= 0 ? String(idx) : '';   // Ziel ggf. nicht mehr im Roster
      } else {
        select.value = '';
      }

      row.appendChild(label);
      row.appendChild(select);
      unmatchedList.appendChild(row);
    });
    unmatchedWrap.hidden = false;
  }

  el('apply-assignments').addEventListener('click', function () {
    unmatchedList.querySelectorAll('select[data-name]').forEach(function (select) {
      var name = select.getAttribute('data-name');
      if (select.value === '') {
        delete manualAssignments[name];
      } else if (select.value === SpLogic.IGNORE_ASSIGNMENT) {
        manualAssignments[name] = SpLogic.IGNORE_ASSIGNMENT;
      } else {
        manualAssignments[name] = panelRosterKeys[Number(select.value)];
      }
    });
    runGenerate();
  });

  // ---------- Erzeugen ----------

  function runGenerate() {
    // Einstellungen zuerst: Formularfehler sofort melden, Feld zeigen
    var config;
    try {
      config = buildConfig();
    } catch (err) {
      renderError(err.message);
      if (err.settingsFieldId) {
        el('settings').open = true;
        el(err.settingsFieldId).focus();
      }
      return;
    }

    hasResults = false;
    downloadsWrap.hidden = true;
    downloadsEl.textContent = '';
    objectUrls.forEach(function (u) { URL.revokeObjectURL(u); });
    objectUrls = [];
    encodingNotes = [];
    processing = true;               // Doppelklick-Schutz
    updateButton();
    logEl.textContent = 'Verarbeite …';

    Promise.all([
      parseInput(files.spielerplus, 'Spielerplus-Export'),
      parseInput(files.teilnehmende, 'NDS-Teilnehmende'),
      files.leiter ? parseInput(files.leiter, 'NDS-Leiter') : Promise.resolve(null),
    ]).then(function (parsedFiles) {
      var sp = parsedFiles[0];
      var tn = normalizeNdsHeader(parsedFiles[1]);
      var lei = parsedFiles[2] !== null ? normalizeNdsHeader(parsedFiles[2]) : null;

      checkColumns(sp, ['event_type', 'event_name', 'event_date_start',
        'user_participation', 'user_name'], 'Spielerplus-Export');
      checkColumns(tn, ['PERSONENNUMMER', 'NAME', 'VORNAME'], 'NDS-Teilnehmende');
      if (lei) { checkColumns(lei, ['PERSONENNUMMER', 'NAME', 'VORNAME'], 'NDS-Leiter'); }

      var result = SpLogic.processAll(config, sp.rows, tn.rows, lei ? lei.rows : null);

      renderLog(buildLogBlocks(result, config, !files.leiter));
      renderUnmatchedPanel(result);

      downloadsEl.appendChild(makeDownload('aktivitaeten_jugendausbildung.csv',
        SpLogic.HEADER_AKTIVITAETEN, result.aktRows, 1, 2));
      downloadsEl.appendChild(makeDownload('anwesenheitskontrolle_jugendausbildung.csv',
        SpLogic.HEADER_AWK, result.awkRows, 2, 2));
      downloadsWrap.hidden = false;
      hasResults = true;
    }).catch(function (err) {
      renderError(err.message);
    }).then(function () {
      processing = false;
      updateButton();
    });
  }

  generateBtn.addEventListener('click', runGenerate);

  // Das Vereinslogo ist club-spezifisch und nicht Teil des öffentlichen Repos.
  // Fehlt die Datei (z. B. in einem Fork oder bevor ein eigenes Logo hinterlegt
  // wurde), das Bild ausblenden statt ein Broken-Image anzuzeigen.
  var brandLogo = document.querySelector('.brand-logo');
  if (brandLogo) {
    var hideLogo = function () { brandLogo.remove(); };
    if (brandLogo.complete && brandLogo.naturalWidth === 0) {
      hideLogo();                    // schon fehlgeschlagen, bevor der Listener griff
    } else {
      brandLogo.addEventListener('error', hideLogo);
    }
  }

  initSettings();
  updateButton();
})();
