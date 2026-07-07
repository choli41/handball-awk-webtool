#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Erzeugt XLSX-Test-Fixtures (erfundene Daten) mit derselben Struktur wie die
echten NDS-Excel-Exporte: ein Sheet 'data', SharedStrings, gemischte
Kopfzeilen (Personennummer/Name/Vorname/...). Inhaltlich identisch mit den
CSV-Fixtures, damit die Ausgaben byte-identisch bleiben muessen."""

import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).parent / "fixtures"

HEADER = ["Personennummer", "Name", "Vorname", "Geburtsdatum", "PLZ",
          "Ort (rechtl. Sitz)", "Funktion"]

TEILNEHMENDE = [
    ["1000001", "Frei", "Luca", "01.01.2009", "4000", "Musterstadt", "Teilnehmer"],
    ["1000002", "Frei", "Nino", "02.02.2009", "4000", "Musterstadt", "Teilnehmer"],
    ["1000003", "Steiner", "Jan Luca", "03.03.2010", "4000", "Musterstadt", "Teilnehmer"],
    ["1000004", "Müller", "Léa", "04.04.2010", "4000", "Musterstadt", "Teilnehmer"],
    ["1000005", "Mustermann", "Max", "05.05.2009", "4000", "Musterstadt", "Teilnehmer"],
    ["1000006", "Mustermann", "Max", "06.06.2011", "4000", "Musterstadt", "Teilnehmer"],
]

LEITER = [
    ["2000001", "Trainer", "Reto", "07.07.1990", "4000", "Musterstadt", "J+S-Leiter"],
]

NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'


def col_letter(i):
    out = ""
    i += 1
    while i:
        i, rem = divmod(i - 1, 26)
        out = chr(65 + rem) + out
    return out


def build(path, rows):
    grid = [HEADER] + rows
    strings = []
    lookup = {}
    for row in grid:
        for val in row:
            if val not in lookup:
                lookup[val] = len(strings)
                strings.append(val)

    sst = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
           f'<sst {NS} count="{sum(len(r) for r in grid)}" uniqueCount="{len(strings)}">'
           + "".join(f"<si><t>{escape(s)}</t></si>" for s in strings) + "</sst>")

    rows_xml = []
    for r, row in enumerate(grid, start=1):
        cells = "".join(
            f'<c r="{col_letter(c)}{r}" t="s"><v>{lookup[val]}</v></c>'
            for c, val in enumerate(row))
        rows_xml.append(f'<row r="{r}">{cells}</row>')
    sheet = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
             f'<worksheet {NS}><sheetData>' + "".join(rows_xml) +
             "</sheetData></worksheet>")

    workbook = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
                f'<workbook {NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                f'<sheets><sheet name="data" sheetId="1" r:id="rId1"/></sheets></workbook>')
    wb_rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
               '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
               '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
               '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
               '</Relationships>')
    rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            '</Relationships>')
    types = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
             '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
             '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
             '<Default Extension="xml" ContentType="application/xml"/>'
             '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
             '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
             '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
             '</Types>')

    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", types)
        z.writestr("_rels/.rels", rels)
        z.writestr("xl/workbook.xml", workbook)
        z.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        z.writestr("xl/sharedStrings.xml", sst)
        z.writestr("xl/worksheets/sheet1.xml", sheet)
    print(f"geschrieben: {path}")


if __name__ == "__main__":
    build(HERE / "NDS_Teilnehmende.xlsx", TEILNEHMENDE)
    build(HERE / "NDS_Leiter.xlsx", LEITER)
