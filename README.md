# Scacchi di Cris

PWA statica sui progressi Chess.com di **cdiscla**. Nessun backend: un workflow orario scarica l'API pubblica, scrive JSON compatti e GitHub Pages serve il sito.

**Sito:** https://crisdisclafani.github.io/chess-dashboard/

## Username

L'unico punto da cambiare è `config.json`:

```json
{ "username": "cdiscla" }
```

Lo script orario e la pagina leggono quel file.

## Dati

| File | Contenuto |
| --- | --- |
| `data/summary.json` | Profilo e rating ufficiali (rapid, blitz, bullet, daily) |
| `data/games.json` | Partite compatte, senza PGN |
| `data/ratings-history.json` | Snapshot append-only dei rating, solo quando i numeri cambiano |
| `data/archive-state.json` | Mesi già scaricati per intero |

Il workflow [Aggiorna dati Chess.com](.github/workflows/fetch-chess-data.yml) parte ogni ora (cron UTC) e si può lanciare a mano. Ha `contents: write`. Fa commit solo se i JSON sono diversi. Dopo il primo giro riscarica soltanto il mese corrente e quello precedente.

Le richieste a Chess.com sono in sequenza, con uno User-Agent descrittivo. Un HTTP 429 aspetta e riprova.

## Interfaccia

Tutto in italiano, ora di Roma. In assenza di rete la pagina usa l'ultimo archivio salvato dal service worker. Se il browser è online, il rating in testata viene riletto dall'API pubblica (supporta CORS) e, se quella chiamata fallisce, resta il JSON.

Grafici: Chart.js, incluso nel repo. Caratteri: Outfit e Fraunces (SIL Open Font License).

## Pubblicazione

I file sono sulla radice di `main`, pronti per GitHub Pages. Il token disponibile a questo agente non ha il permesso di amministrazione e non può attivare Pages da solo (l'API risponde 403).

In **Settings → Pages** scegli **Deploy from a branch**, branch `main`, cartella `/ (root)`, e salva:

https://github.com/crisdisclafani/chess-dashboard/settings/pages

Il sito esce su https://crisdisclafani.github.io/chess-dashboard/

## PWA

`manifest.webmanifest`, icone e `sw.js`. Su Android si installa dal browser. Su iPhone: Condividi → Aggiungi a Home.
