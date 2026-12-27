# Deploy su Synology NAS con MariaDB 10, Tavily e SearXNG

Questa guida spiega passo passo come portare **NutriPiano Web** sul tuo Synology NAS (DSM 7.x), collegarla al database **MariaDB 10** residente sul NAS, attivare le ricerche ricette con **Tavily** e **SearXNG** (self-hosted sul NAS) e installarla come **PWA** (**NutriPiano**) su Android e iPhone.

## 1. Esportare il progetto e i tuoi dati attuali

1. **Dati della dieta**: nell'app attuale apri **Dati → Esporta backup JSON** e salva il file `nutripiano-piano-dieta.json` (potrai reimportarlo sul NAS appena avviata l'app).
2. **Codice sorgente**: scarica il progetto (ZIP o sincronizzazione GitHub) ed estrailo in una cartella sul NAS, ad esempio `/volume1/docker/tavola`.
   - Assicurati che nella cartella siano presenti `Dockerfile`, `docker-compose.yml`, `package.json`, `server.ts`, `server/`, `src/`, `public/`, `database/schema.sql` e `searxng/settings.yml`.
   - Crea anche una cartella vuota chiamata **`data`** dentro `/volume1/docker/tavola` (richiesta da Container Manager per il volume `./data:/app/data`).
   - Verifica che esista la cartella **`searxng`** con dentro il file `settings.yml` (richiesta dal container `nutripiano-searxng`).
   - Non serve copiare `node_modules/` o `dist/` (vengono creati dal container).

## 2. Preparare MariaDB 10 sul Synology NAS

1. Dal **Centro Pacchetti**, installa e avvia **MariaDB 10** (se non l'hai già fatto) e **phpMyAdmin**.
2. Apri **MariaDB 10**:
   - Annota la porta (di solito `3306`).
   - Spunta **Abilita connessione TCP/IP** e salva.
3. Apri **phpMyAdmin**, accedi come `root` e:
   - Vai su **Importa** e carica il file `database/schema.sql` (crea il database `tavola_dieta` e tutte le tabelle, inclusa la gestione multi-utente).
   - Vai su **Account utente → Aggiungi account utente** e crea un utente dedicato (es. `tavola_user`) con:
     - **Nome host**: `%` (necessario perché il container Docker ha un IP interno diverso da `localhost`) oppure la subnet Docker (es. `172.%`).
     - **Privilegi** solo sul database `tavola_dieta`: `SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX`.
4. **Firewall Synology**: se hai il firewall attivo (**Pannello di controllo → Sicurezza → Firewall**), consenti la porta `3306/TCP` dalla rete locale e dalla rete Docker (`172.16.0.0/12`).

## 3. Creare il file `.env` sul NAS (Tavily + SearXNG)

Dentro `/volume1/docker/tavola` crea un file chiamato `.env` (partendo da `.env.example`):

```env
APP_URL=https://dieta.tuodominio.it
DB_HOST=192.168.1.10
DB_PORT=3306
DB_USER=tavola_user
DB_PASSWORD=LA_TUA_PASSWORD_SICURA
DB_NAME=tavola_dieta

# Motori di ricerca ricette (puoi usarli entrambi!)
# auto = prova prima Tavily, poi fallback automatico su SearXNG
SEARCH_PROVIDER=auto

# Opzionale: API key gratuita da https://tavily.com (1.000 crediti/mese senza carta)
TAVILY_API_KEY=tvly-LA_TUA_CHIAVE_TAVILY

# SearXNG gira nello stesso docker-compose sulla rete interna Docker
SEARXNG_URL=http://searxng:8080

# Chiave casuale lunga per SearXNG (es. generata con: openssl rand -hex 32)
SEARXNG_SECRET=metti-qui-una-stringa-casuale-molto-lunga
```

- **Come funzionano insieme**:
  - Con `SEARCH_PROVIDER=auto`, l'app usa **Tavily** come motore principale e passa automaticamente a **SearXNG** se Tavily non è configurato, non risponde o esaurisci i crediti mensili.
  - Dentro la finestra **Collega una ricetta → Cerca web** puoi anche scegliere manualmente **Auto**, **Tavily** o **SearXNG**.
  - **SearXNG** non è esposto su Internet: comunica solo internamente con il container dell'app sulla rete Docker.
  - Se lasci vuoto `TAVILY_API_KEY`, tutte le ricerche funzioneranno comunque gratis con **SearXNG**.

## 4. Avviare l'app e SearXNG con Container Manager

1. Apri **Container Manager → Progetto → Crea**.
2. Imposta:
   - **Nome progetto**: `tavola`
   - **Percorso**: `/volume1/docker/tavola`
   - **Origine**: *Usa `docker-compose.yml` esistente*
3. Completa la procedura guidata e attendi la compilazione dell'immagine (verranno avviati sia `tavola-dieta` che `nutripiano-searxng`).
4. Apri `http://192.168.1.10:3000` dal browser e controlla nella scheda **Dati** che risulti connesso a **MariaDB** e quali motori di ricerca (**Tavily** / **SearXNG**) risultino attivi.
5. Se avevi esportato `nutripiano-piano-dieta.json`, vai su **Dati → Importa piano JSON** per caricare il tuo piano, le ricette e le misurazioni.

> **Nota**: all'avvio il server crea e aggiorna automaticamente tutte le tabelle mancanti (incluse `app_users`, `app_user_sessions`, `shopping_items` e la colonna `user_id` sulle installazioni precedenti). Tutti i dati già presenti restano conservati nel **Profilo principale** (`default`).

## 5. Abilitare HTTPS e installare la PWA su cellulare

I browser su Android e iPhone richiedono **HTTPS** per l'installazione come app (PWA):

1. In **Pannello di controllo → Accesso esterno → DDNS** configura un dominio (es. `dieta.tuonome.synology.me`) o usa un tuo dominio personale.
2. In **Pannello di controllo → Portale di accesso → Avanzate → Proxy inverso → Crea**:
   - **Sorgente**: `HTTPS` · Hostname `dieta.tuonome.synology.me` · Porta `443`
   - **Destinazione**: `HTTP` · Hostname `localhost` · Porta `3000`
3. In **Pannello di controllo → Sicurezza → Certificato**, aggiungi/assegna un certificato **Let's Encrypt** al dominio del proxy inverso.
4. Sul router apri/inoltra solo la porta **443** verso il NAS (non esporre né la porta `3306` di MariaDB né la porta `8080` di SearXNG su Internet!).
5. Apri `https://dieta.tuonome.synology.me` dal cellulare:
   - **Android (Chrome)**: premi **Installa app** nell'app o dal menu del browser.
   - **iPhone (Safari)**: tocca **Condividi → Aggiungi alla schermata Home**.

## 6. Aggiornamenti futuri e backup

- **Aggiornare l'app**: sovrascrivi i file in `/volume1/docker/tavola` (senza cancellare `.env` e `data/`), poi in **Container Manager → Progetto → tavola → Azione → Compila** (Build).
- **Backup**: oltre a **Dati → Esporta backup JSON**, puoi programmare il backup di MariaDB 10 tramite **Hyper Backup** sul NAS.
