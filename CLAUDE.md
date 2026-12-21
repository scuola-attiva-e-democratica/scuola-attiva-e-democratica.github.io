# Scuola Attiva e Democratica – note per chi lavora al sito

Sito e app (PWA) dei rappresentanti degli studenti dell'Istituto Paritario Marsilio Ficino.
Online su https://scuola-attiva-e-democratica.github.io (GitHub Pages, ramo `main`, cartella principale).
Ogni push su `main` va online in circa un minuto. Il proprietario scrive in italiano: rispondere in italiano, semplice.

## Regole del progetto
- Tutto gratis: niente servizi a pagamento, niente piani che chiedono la carta.
- Partecipazione prima di tutto: niente codici, niente passaggi in più per votare.
- Niente dati personali di studenti o docenti oltre a quelli già pubblicati (nomi degli eletti nel programma).
- Account proprietario: rappresentanti.ficino@gmail.com. Non vota e non sceglie la classe; dal pannello decide chi gestisce il sito (`config/admins`, email personali dei rappresentanti, che votano come tutti). Passaggio di consegne: il proprietario toglie i vecchi e aggiunge i nuovi.

## File
- `index.html`: tutto il sito (HTML, CSS, contenuti e script delle pagine).
- `fb-src.js`: sorgente di votazioni, proposte e accesso con Google (Firebase). **Non modificare `fb.js` a mano**: si genera da `fb-src.js`:
  ```
  mkdir -p /tmp/fbbuild && cd /tmp/fbbuild && npm init -y >/dev/null && npm i firebase esbuild >/dev/null
  cp <repo>/fb-src.js app.js && npx esbuild app.js --bundle --format=esm --minify --target=es2020 --outfile=<repo>/fb.js
  ```
- `firestore.rules`: regole del database. Se cambiano, rigenerare `regole.html` (il testo va dentro `<pre id="r">`, con l'HTML escapato) e chiedere al proprietario di ripubblicarle su Firebase (Firestore → Regole → Modifica regole → incolla → Pubblica). Firebase non si tocca da qui.
- `devices/{id}`: statistiche anonime per il pannello (app installata, notifiche, accesso, classe), una per telefono o computer.
- `sw.js`: service worker, prima la rete sempre ricontrollata, copia offline solo senza rete.
- `aggiorna-versione.py`: **lanciarlo prima di ogni commit**. Cambia la versione in `index.html` (anche `fb.js?v=`), `version.json` e `sw.js`: chi ha il sito o l'app aperti si aggiorna da solo appena ci torna.
- `manifest.webmanifest`, `icon-*.png`, `shot-*.webp`: app installabile e anteprime della finestra di installazione.
- `og.jpg`: anteprima del link su WhatsApp. `locandina.html` / `locandina.pdf`: locandina con QR code. `qr.svg`: QR del sito.
- `kensington-AAAA-AA-nN.pdf/.webp`: numeri del giornale «I giardini di Kensington» (due all'anno). Elenco in `const ISSUES` (il primo è l'ultimo uscito, in evidenza), sommario dell'ultimo in `const TOC`. PDF alleggeriti con pikepdf (solo immagini), copertine webp 480px.

## Dati su Firebase (progetto scuola-attiva-e-democratica, Firestore europe-west8)
- `users/{uid}`: classe (`1M`–`3M`, `1L`–`5L`) e, per il liceo, indirizzo `ind` (`C` classico, `S` scientifico: classi uniche, divise solo in alcune materie). Si scelgono una volta; chi era iscritto prima aggiunge l'indirizzo una volta sola. Li cambia solo l'admin.
- `polls/{id}` con `votes/{uid}`: un voto per account, solo classi ammesse, `max` scelte (1–3).
- `proposals/{id}` con `signs/{uid}`: stato `firme|esame|voto|ok|no`, risposta pubblica `r`.
- Soglia firme: 30 del liceo (metà più uno di 58).

## Prima di pubblicare
Controllare le pagine da telefono (360 px) e computer, tema chiaro e scuro, senza errori in console né scorrimento orizzontale.

## Dispense (pagina #dispense)
- Fonte: cartella pubblica «Dispense pronte» del Drive «Appunti Ficino» (id 11j20ohk15lTMcixI0edMsTo0CvqqEOym). Struttura: Classe > Classico|Scientifico > Materia (> Potenziamento > lingua) > "NN - Argomento.pdf", materiali collegati "NNb - ...".
- `dispense.json` è generato da `.github/workflows/dispense.yml` (ogni ora, 6-21 UTC) con `dispense/aggiorna.mjs`, che usa il segreto FIREBASE_SA con scope drive.readonly. Legge SOLO la cartella pubblica: le cartelle private (foto, gestione) non vanno mai linkate né elencate.
- Le dispense non dicono chi le ha scritte: non mostrare mai autori o proprietari dei file.
- Classico e scientifico sono una classe unita: sul sito le materie comuni e il potenziamento si vedono in tutte e due le sezioni anche se nel Drive sono in una sola (SPLIT = Latino, Greco, Matematica, Fisica).
- Firestore: `helpers/{uid}` (chi si offre per caricare gli appunti: cls, ind, mat, email; lo leggono solo gli admin) e `reports/{id}` (segnalazioni di errori, solo admin). Nel pannello: box #dispAdm.
- Attenzione ai nomi di classe CSS: `.top` è l'header del sito, `.vote` la fascia del Programma. Le classi della pagina dispense iniziano con d (dtop, dnew, dq, dbar).
