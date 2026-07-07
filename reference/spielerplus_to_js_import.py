#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
spielerplus_to_js_import.py
===========================

Erzeugt aus einem Spielerplus-Anwesenheiten-Export die beiden J+S-Importdateien:

  1. aktivitaeten_jugendausbildung.csv          (Aktivitaeten-Import)
  2. anwesenheitskontrolle_jugendausbildung.csv (AWK-Import / Anwesenheitskontrolle)

Die PERSONENNUMMER kommt NICHT mehr aus einer Hand-Liste, sondern wird per
Namensabgleich aus den NDS-Exporten gezogen:

  - NDS-Export "Teilnehmende"  -> FUNKTION "Teilnehmer/in"
  - NDS-Export "Leiter"        -> FUNKTION "Leiter/in"

Ablauf im Alltag
----------------
Vor dem Lauf brauchst du drei Dateien (siehe CONFIG):
  - den frischen Spielerplus-Export
  - den aktuellen NDS-Teilnehmenden-Export
  - den aktuellen NDS-Leiter-Export

    python3 spielerplus_to_js_import.py \\
        Spielerplus-Anwesenheiten.csv \\
        20260707_Teilnehmende_4003425.csv \\
        20260707_Leiter_4003425.csv

Ohne Argumente werden die Pfade aus dem CONFIG-Block verwendet.

Namensabgleich: Spielerplus liefert "Vorname ... Nachname" (Nachname = letztes
Wort). Gematcht wird ueber (erstes Vornamen-Wort, letztes Nachnamen-Wort), damit
z. B. "Jan Steiner" (SP) und "Jan Luca / Steiner" (NDS) zusammenfinden und
zwei Personen mit gleichem Nachnamen ueber den Vornamen getrennt bleiben.

BASPO-Regeln ("Import der Anwesenheitskontrolle", 11.09.2023):
  - Training:  ZEIT, DAUER, ORT sind Pflicht.
  - Wettkampf: ZEIT und ORT muessen leer sein; DAUER nur bei NG 2.
  - DAUER in Minuten als ganze Zahl (90 ist in allen NG gueltig).
"""

import csv
import sys
import datetime
import unicodedata
from collections import defaultdict

# ==========================================================================
# CONFIG  --  hier pflegst du alles, was NICHT aus den Exporten kommt
# ==========================================================================

# --- Eingaben (per Argument ueberschreibbar) ----------------------------
SPIELERPLUS_CSV  = "Spielerplus-Anwesenheiten.csv"
NDS_TEILNEHMENDE = "20260707_Teilnehmende_4003425.csv"   # -> Teilnehmer/in
NDS_LEITER       = "20260707_Leiter_4003425.csv"         # -> Leiter/in

# --- Ausgaben -----------------------------------------------------------
OUT_AKTIVITAETEN = "aktivitaeten_jugendausbildung.csv"
OUT_AWK          = "anwesenheitskontrolle_jugendausbildung.csv"

# --- Personen bewusst ausschliessen (per PERSONENNUMMER) ----------------
# Bewusst ausgeschlossene Personen; leeren, falls alle mit sollen.
# Ausgeschlossene werden im Lauf-Protokoll aufgelistet.
EXCLUDE_PERSONENNUMMERN = set()   # z. B. {"1234567"} um einzelne Personen auszuschliessen

# --- Welche Spielerplus-Status gelten als "anwesend" --------------------
PRESENT_STATUSES = {"STATUS_CONFIRMED"}
STATUS_PRIORITY = [
    "STATUS_CONFIRMED", "STATUS_UNSURE", "STATUS_NOT_CHOOSED",
    "STATUS_NOT_NOMINATED", "STATUS_ABSENCE", "STATUS_REJECTED", "STATUS_UNEXCUSED",
]

# --- Spielerplus event_type -> J+S AKTIVITAETSTYP -----------------------
# None => Typ wird standardmaessig ignoriert (z. B. Info-Events).
TYPE_MAP = {
    "training": "Training",
    "game":     "Wettkampf",
    "event":    None,
    "tournament": "Wettkampf",
}

# --- Datum-Overrides: sonst uebersprungene Termine erzwingen ------------
# Der "Info-Event" am 10.04.2026 war faktisch ein Training.
DATE_TYPE_OVERRIDES = {
    "10.04.2026": "Training",
}

# --- Trainings-Angaben (Pflichtfelder) ----------------------------------
TRAINING_ORT   = "Gymnasium Laufen"
TRAINING_DAUER = "90"                                   # Minuten
TRAINING_TIME_BY_WEEKDAY = {0: "20:45", 4: "19:15"}     # Mo 20:45, Fr 19:15
DEFAULT_TRAINING_TIME = "20:00"
TRAINING_TIME_OVERRIDES = {
    "12.01.2026": "19:15",
    "16.01.2026": "20:45",
}

# --- Wettkampf-Dauer (NG 1/4/5: leer; NG 2: Minuten eintragen) ----------
WETTKAMPF_DAUER = ""

# --- Kopfzeilen exakt wie die J+S-Vorlagen (Aktivitaeten AE, AWK Ae) -----
HEADER_AKTIVITAETEN = ["AKTIVITAETSTYP", "DATUM", "ZEIT", "DAUER", "ORT", "FOKUS"]
HEADER_AWK = ["PERSONENNUMMER", "FUNKTION", "DATUM", "AKTIVITÄTSTYP", "ZEIT", "DAUER", "ORT"]

# ==========================================================================
# LOGIK  --  ab hier normalerweise nichts mehr aendern
# ==========================================================================

def norm(s):
    return unicodedata.normalize("NFC", s or "").strip().casefold()


def name_key(vorname, nachname):
    """(erstes Vornamen-Wort, letztes Nachnamen-Wort)"""
    v = norm(vorname).split()
    n = norm(nachname).split()
    if not v or not n:
        return None
    return (v[0], n[-1])


def sp_name_key(full):
    """Spielerplus 'Vorname ... Nachname' -> (erstes Wort, letztes Wort)"""
    t = norm(full).split()
    if len(t) < 2:
        return None
    return (t[0], t[-1])


def load_nds(path, funktion):
    """Liest einen NDS-Export -> dict key -> list of (pnr, anzeigename, funktion)."""
    index = defaultdict(list)
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f, delimiter=";")
        for row in reader:
            pnr = (row.get("PERSONENNUMMER") or "").strip()
            vor = (row.get("VORNAME") or "").strip()
            nam = (row.get("NAME") or "").strip()
            if not pnr:
                continue
            key = name_key(vor, nam)
            if key:
                index[key].append((pnr, f"{vor} {nam}".strip(), funktion))
    return index


def parse_date(s):
    return datetime.datetime.strptime(s, "%d-%m-%Y").date()


def fmt_date(d):
    return d.strftime("%d.%m.%Y")


def map_type(event_type, dt):
    raw = TYPE_MAP.get(event_type, "SKIP_UNKNOWN")
    if raw in (None, "SKIP_UNKNOWN"):
        return DATE_TYPE_OVERRIDES.get(fmt_date(dt), raw)
    return raw


def build_roster(nds_index):
    """Aus den NDS-Indexen ein flaches dict key -> (pnr, name, funktion) bauen.
    Liefert zusaetzlich mehrdeutige Treffer und bewusst ausgeschlossene Keys."""
    roster = {}
    ambiguous = []
    excluded_keys = set()
    merged = defaultdict(list)
    for idx in nds_index:
        for key, entries in idx.items():
            merged[key].extend(entries)
    for key, entries in merged.items():
        kept = [e for e in entries if e[0] not in EXCLUDE_PERSONENNUMMERN]
        if not kept:
            excluded_keys.add(key)     # nur wegen EXCLUDE weggefallen
            continue
        if len(kept) > 1:
            ambiguous.append((key, kept))
        roster[key] = kept[0]
    return roster, ambiguous, excluded_keys


def load_spielerplus(path):
    records, skipped = [], set()
    sp_names = set()
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f, delimiter=";")
        for row in reader:
            name = row["user_name"].strip()
            sp_names.add(name)
            dt = parse_date(row["event_date_start"].strip())
            etype = row["event_type"].strip()
            typ = map_type(etype, dt)
            if typ in (None, "SKIP_UNKNOWN"):
                skipped.add((dt, etype, row["event_name"].strip()))
                continue
            records.append({
                "date": dt, "typ": typ,
                "status": row["user_participation"].strip(),
                "name": name,
            })
    return records, skipped, sp_names


def training_time(dt):
    key = fmt_date(dt)
    if key in TRAINING_TIME_OVERRIDES:
        return TRAINING_TIME_OVERRIDES[key]
    return TRAINING_TIME_BY_WEEKDAY.get(dt.weekday(), DEFAULT_TRAINING_TIME)


def activity_fields(dt, typ):
    if typ == "Training":
        return training_time(dt), TRAINING_DAUER, TRAINING_ORT
    return "", WETTKAMPF_DAUER, ""


def build(records, roster, excluded_keys):
    """Erzeugt Aktivitaeten- und AWK-Zeilen. Matcht SP-Namen gegen den Roster."""
    activities = set()
    present = defaultdict(set)          # (date, typ) -> set(match-key)
    unmatched = set()                   # SP-Namen ohne NDS-Treffer

    for r in records:
        key = sp_name_key(r["name"])
        if key not in roster:
            if key not in excluded_keys:   # bewusst Ausgeschlossene nicht melden
                unmatched.add(r["name"])
            continue
        act = (r["date"], r["typ"])
        activities.add(act)
        if r["status"] in PRESENT_STATUSES:
            present[act].add(key)

    # Aktivitaeten-Zeilen (neueste zuerst, wie in der J+S-Vorlage)
    akt_rows = []
    for dt, typ in sorted(activities, key=lambda k: (k[0], k[1]), reverse=True):
        zeit, dauer, ort = activity_fields(dt, typ)
        akt_rows.append([typ, fmt_date(dt), zeit, dauer, ort, ""])

    # AWK-Zeilen (chronologisch; pro Tag Leiter zuerst, dann Personennummer)
    awk_rows = []
    for dt, typ in sorted(activities, key=lambda k: (k[0], k[1])):
        zeit, dauer, ort = activity_fields(dt, typ)
        rows_here = []
        for key in present.get((dt, typ), set()):
            pnr, _name, funk = roster[key]
            rows_here.append([pnr, funk, fmt_date(dt), typ, zeit, dauer, ort])
        rows_here.sort(key=lambda x: (x[1] != "Leiter/in", x[0]))
        awk_rows.extend(rows_here)

    return akt_rows, awk_rows, unmatched


def validate_awk(rows):
    problems = []
    for i, r in enumerate(rows, start=2):
        pnr, funk, datum, typ, zeit, dauer, ort = r
        # Schutz vor Formel-Injection aus manipulierten NDS-Dateien: eine echte
        # Personennummer ist rein numerisch (aendert keine Ausgabebytes).
        if not pnr.isdigit():
            problems.append(f"Zeile {i}: PERSONENNUMMER '{pnr}' ist nicht numerisch"
                            " - NDS-Datei pruefen (moeglicher Manipulationsversuch)")
        if funk not in ("Teilnehmer/in", "Leiter/in"):
            problems.append(f"Zeile {i}: FUNKTION '{funk}' ungueltig")
        if typ == "Training":
            if not zeit:  problems.append(f"Zeile {i} ({datum}): ZEIT fehlt (Pflicht bei Training)")
            if not dauer: problems.append(f"Zeile {i} ({datum}): DAUER fehlt (Pflicht)")
            if not ort:   problems.append(f"Zeile {i} ({datum}): ORT fehlt (Pflicht bei Training)")
        elif typ == "Wettkampf":
            if zeit: problems.append(f"Zeile {i} ({datum}): ZEIT bei Wettkampf nicht erlaubt")
            if ort:  problems.append(f"Zeile {i} ({datum}): ORT bei Wettkampf nicht erlaubt")
    return problems


def write_csv(path, header, rows):
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, delimiter=";", lineterminator="\r\n")
        w.writerow(header)
        w.writerows(rows)


def main():
    args = sys.argv[1:]
    src   = args[0] if len(args) > 0 else SPIELERPLUS_CSV
    f_tn  = args[1] if len(args) > 1 else NDS_TEILNEHMENDE
    f_lei = args[2] if len(args) > 2 else NDS_LEITER

    nds_indexes = []
    try:
        nds_indexes.append(load_nds(f_tn, "Teilnehmer/in"))
    except FileNotFoundError:
        print(f"FEHLER: NDS-Teilnehmenden-Export nicht gefunden: {f_tn}")
        sys.exit(1)
    try:
        nds_indexes.append(load_nds(f_lei, "Leiter/in"))
    except FileNotFoundError:
        print(f"WARNUNG: NDS-Leiter-Export nicht gefunden ({f_lei}) -> ohne Leiter fortgesetzt.\n")

    roster, ambiguous, excluded_keys = build_roster(nds_indexes)
    if ambiguous:
        print("WARNUNG: Mehrdeutige Namen im NDS (gleicher Vor-/Nachname) - erster Treffer verwendet:")
        for key, entries in ambiguous:
            print(f"  {key}: " + ", ".join(f"{p} ({n})" for p, n, _ in entries))
        print()

    records, skipped, sp_names = load_spielerplus(src)

    if skipped:
        print("HINWEIS: Diese Termine wurden NICHT als J+S-Aktivitaet gewertet (Typ ignoriert):")
        for dt, etype, ename in sorted(skipped):
            print(f"  - {fmt_date(dt)}  [{etype}]  {ename}")
        print('  -> Soll einer zaehlen, in DATE_TYPE_OVERRIDES eintragen, '
              'z. B. "10.04.2026": "Training".\n')

    akt_rows, awk_rows, unmatched = build(records, roster, excluded_keys)

    if unmatched:
        print("HINWEIS: Diese Spielerplus-Namen konnten KEINER NDS-Person zugeordnet werden")
        print("         (nicht im Teilnehmenden-/Leiter-Export, ausgeschlossen, oder Schreibweise):")
        for n in sorted(unmatched):
            print(f"  - {n}")
        print("  -> Fehlt jemand, im NDS ergaenzen oder Schreibweise pruefen.\n")

    problems = validate_awk(awk_rows)
    if problems:
        print("VALIDIERUNG: Probleme gefunden:")
        for p in problems:
            print("  ! " + p)
        print()

    write_csv(OUT_AKTIVITAETEN, HEADER_AKTIVITAETEN, akt_rows)
    write_csv(OUT_AWK, HEADER_AWK, awk_rows)

    per = defaultdict(int)
    names_by_pnr = {}
    for key, (pnr, name, funk) in roster.items():
        names_by_pnr[pnr] = (name, funk)
    for r in awk_rows:
        per[r[0]] += 1

    print(f"Aktivitaeten geschrieben: {OUT_AKTIVITAETEN}  ({len(akt_rows)} Zeilen)")
    print(f"AWK geschrieben:          {OUT_AWK}  ({len(awk_rows)} Zeilen)")
    if EXCLUDE_PERSONENNUMMERN:
        print("Ausgeschlossen (EXCLUDE_PERSONENNUMMERN): " + ", ".join(sorted(EXCLUDE_PERSONENNUMMERN)))
    print("Anwesenheiten pro Person:")
    for pnr, c in sorted(per.items(), key=lambda x: (names_by_pnr.get(x[0], ("", ""))[1] != "Leiter/in", -x[1])):
        name, funk = names_by_pnr.get(pnr, ("?", "?"))
        print(f"  {funk:14s} {name:20s} ({pnr})  {c}")
    if not problems:
        print("\nValidierung: OK (alle BASPO-Pflichtfeldregeln erfuellt).")


if __name__ == "__main__":
    main()
