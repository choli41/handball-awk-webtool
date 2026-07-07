# Deployment

Die Seite ist eine reine statische Site ohne Build-Schritt: der Ordner `web/`
ist 1:1 das Deployment-Artefakt. `dist/awk-webtool.zip` enthält denselben Inhalt
als Upload-Paket (mit `Compress-Archive -Path web\* …` neu erzeugbar).

**Live:** https://awk.choli41.ch (Custom-Domain, CNAME auf
`awk-webtool.pages.dev`; Cloudflare-Pages-Projekt `awk-webtool`,
erstes Deployment 07.07.2026).

## Variante A: Wrangler CLI (empfohlen)

Der Token in `~/.config/cloudflare/token` hat seit 07.07.2026 die Berechtigung
**Account → Cloudflare Pages → Edit** (läuft am 05.10.2026 ab).

```bash
export CLOUDFLARE_API_TOKEN=$(cat ~/.config/cloudflare/token)
source ~/.config/cloudflare/config && export CLOUDFLARE_ACCOUNT_ID
npx --yes wrangler pages deploy web --project-name awk-webtool --branch main --commit-dirty=true
```

## Variante B: Dashboard – Direct Upload

1. [Cloudflare Dashboard](https://dash.cloudflare.com) → **Workers & Pages** →
   Projekt `awk-webtool` → **Create new deployment**.
2. `dist/awk-webtool.zip` (oder den Ordner `web/`) hineinziehen → **Deploy**.

## Eigene Domain

Eingerichtet am 07.07.2026: `awk.choli41.ch` (Custom-Domain am Pages-Projekt
plus proxied CNAME in der Zone choli41.ch – beides per API mit dem
hinterlegten Token).

## Einbettung in die Vereins-Website (optional)

Als iframe, z. B. auf einer Unterseite von sgwl.ch:

```html
<iframe src="https://awk.choli41.ch" title="AWK Webtool"
  style="width:100%;min-height:1200px;border:0"></iframe>
```

## Checkliste vor jeder Veröffentlichung (siehe docs/DATENSCHUTZ.md)

- [ ] `web/` enthält keine Testdaten (kein `testdata/`-Ordner).
- [ ] Seite öffnen, Dateien verarbeiten, **Netzwerk-Tab**: kein einziger
      Request an fremde Hosts, insbesondere keiner mit Dateiinhalten
      (Fonts und Logo sind lokal gebundelt).
- [ ] Erzeugte Aktivitäten-Datei stichprobenweise gegen die Referenz prüfen
      (`node tests/run_test.mjs` + Python-Referenz, siehe .claude/skills/verify).
