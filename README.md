# App Mobile - Supabase API

## Descrizione del Progetto
appmobile è un'applicazione mobile per la localizzazione e gestione di oggetti. Il progetto utilizza Supabase come backend-as-a-service per fornire funzionalità di autenticazione, database e API serverless.

## Struttura del Progetto

```
appmobile_supabase_api/
   .env                    # Variabili d'ambiente Supabase
   .gitignore             # File da ignorare in git
   package.json           # Dipendenze del progetto
   tsconfig.json          # Configurazione TypeScript
   .vscode/              # Configurazioni VS Code
      extensions.json
      settings.json
   supabase/
       functions/        # Edge Functions Supabase
           add-comment/              # Aggiunge commenti 
           add-object/              # Aggiunge nuove object con badge upgrade
           add-object-image/       # Carica immagini per object
           add-object-rating/      # Aggiunge/aggiorna valutazioni object
           add-object-review/      # Aggiunge recensioni testuali object
           approve-object/         # Approva object (admin)
           create-user-profile/      # Crea profilo utente automatico
           delete-user/              # Elimina account utente (GDPR)
           export-user-data/         # Export dati utente (GDPR Art. 20)
           get-comments/             # Recupera commenti di una object
           get-object/             # Recupera dettagli object specifica
           get-object-all/         # Recupera object nel raggio geografico
           get-object-image/       # Recupera immagini di una object
           get-object-ratings/     # Recupera valutazioni di una object
           get-object-reviews/     # Recupera recensioni di una object
           get-object-to-approve/  # Lista object da approvare
           get-object-by-user/    # Recupera object create dall'utente
           get-user/                # Recupera profilo utente con badge
           get-user-consents/       # Recupera consensi privacy utente
           update-user/             # Aggiorna username utente
           update-user-consents/    # Aggiorna consensi privacy utente
```

## Tecnologie Utilizzate
- **Supabase**: Backend-as-a-service per database PostgreSQL, autenticazione e hosting
- **Supabase Storage**: Bucket `object_image` per archiviazione immagini
- **Deno**: Runtime JavaScript/TypeScript per le Edge Functions
- **TypeScript**: Linguaggio di programmazione tipizzato
- **@supabase/supabase-js**: SDK JavaScript per Supabase

## Dipendenze
### Dependencies
- `@supabase/supabase-js@2.52.1`: Client Supabase per JavaScript/TypeScript
- `dotenv@17.2.0`: Gestione variabili d'ambiente
- `ts-node-dev@2.0.0`: Sviluppo TypeScript con hot-reload
- `typescript@5.8.3`: Compilatore TypeScript

### Dev Dependencies
- `supabase@2.31.8`: CLI di Supabase per sviluppo locale

## Funzionalità API

### 1. Gestione Utenti
- **create-user-profile** (`supabase/functions/create-user-profile/index.ts:1`)
  - Crea automaticamente un profilo utente quando viene registrato un nuovo account
  - Inserisce dati di default: premium: false, badge_id: 1, role: 2
  - Inizializza statistiche utente (object aggiunte, bottiglie salvate)

- **get-user** (`supabase/functions/get-user/index.ts`)
  - Recupera i dati del profilo utente autenticato
  - Include statistiche, badge e descrizione badge tramite JOIN
  - Richiede autenticazione JWT

- **update-user** (`supabase/functions/update-user/index.ts`)
  - Permette all'utente di aggiornare il proprio username
  - Validazione formato username (3-30 caratteri, alfanumerici e underscore)
  - Controllo unicità username
  - Richiede autenticazione JWT

- **delete-user** (`supabase/functions/delete-user/index.ts`) **[NUOVA - GDPR]**
  - Permette all'utente di eliminare completamente il proprio account
  - Conformità GDPR: cancellazione totale di tutti i dati personali
  - Elimina in ordine: immagini storage, recensioni, rating, metadati immagini, preferiti, commenti, object, profilo, account Auth
  - Operazione irreversibile con rollback automatico in caso di errore
  - Utilizza Service Role Key per operazioni privilegiate
  - Richiede autenticazione JWT dell'utente che richiede la cancellazione

- **export-user-data** (`supabase/functions/export-user-data/index.ts`) **[NUOVA - GDPR Art. 20]**
  - Genera export completo dei dati personali dell'utente in formato JSON
  - Conformità GDPR Art. 20: diritto alla portabilità dei dati
  - Include: profilo utente, object create, commenti, rating, recensioni, preferiti, immagini
  - Export strutturato con metadata, statistiche e note legali
  - Opzione sviluppo: ritorna dati direttamente nella response
  - Opzione produzione (TODO): salva su Storage e invia link via email con scadenza 7 giorni
  - Richiede autenticazione JWT

- **get-user-consents** (`supabase/functions/get-user-consents/index.ts`) **[AGGIORNATA - Privacy]**
  - Recupera stato privacy e consensi correnti dell'utente
  - Query su tabelle `users` (privacy_accepted, privacy_version, privacy_accepted_at) e `privacy_consents`
  - Ritorna: privacy_accepted, privacy_version, privacy_accepted_at, consents (oggetto dinamico per tipo)
  - Mappa gli ultimi consensi per tipo dalla tabella privacy_consents
  - Valori di default: privacy_accepted: false, privacy_version: '1.0'
  - Richiede autenticazione JWT

- **update-user-consents** (`supabase/functions/update-user-consents/index.ts`) **[AGGIORNATA - Privacy]**
  - Aggiorna i consensi privacy dell'utente con audit trail completo
  - Input: consents (oggetto chiave-valore, es: {analytics: true, marketing: false}), privacy_version (opzionale)
  - Aggiorna tabella `users`: privacy_accepted=true, privacy_version, privacy_accepted_at
  - Inserisce record in `privacy_consents` per ogni consenso con IP e User-Agent
  - Validazione tipo parametri obbligatoria (consents deve essere oggetto)
  - Supporta consensi dinamici (analytics, marketing, cookies, ecc.)
  - Richiede autenticazione JWT

### 2. Gestione object
- **add-object** (`supabase/functions/add-object/index.ts:1`)
  - Permette agli utenti autenticati di aggiungere nuove object
  - Richiede: nome, latitudine, longitudine (opzionale: descrizione)
  - Le object vengono create con stato `approved: false`
  - **NUOVO**: Controllo duplicati per combinazione nome/lat/lng
  - **NUOVO**: Sistema automatico di upgrade badge basato su object aggiunte
  - **NUOVO**: Aggiornamento statistiche utente

- **get-object** (`supabase/functions/get-object/index.ts:1`)
  - Recupera i dettagli di una object specifica tramite ID UUID
  - **MODIFICATO**: Ora include statistiche rating complete
  - **NUOVO**: Include campo `is_favorite` e rating utente corrente
  - **NUOVO**: Distribuzione stelle e statistiche qualità/pulizia
  - Validazione UUID per object_id

- **get-object-all** (`supabase/functions/get-object-all/index.ts`) **[AGGIORNATA]**
  - Recupera object nel raggio di 5km da coordinate specificate
  - **NUOVO**: Supporta filtri rating (min_rating, min_water_quality, min_cleanliness)
  - **NUOVO**: Include statistiche rating per ogni object
  - Include sia object approvate che in approvazione
  - Campo `is_favorite` per ogni object
  - Calcolo distanze tramite formula di Haversine

- **approve-object** (`supabase/functions/approve-object/index.ts`)
  - Permette l'approvazione delle object da parte degli amministratori
  - Cambia lo stato da `approved: false` a `approved: true`

- **get-object-to-approve** (`supabase/functions/get-object-to-approve/index.ts`)
  - Recupera la lista delle object in attesa di approvazione
  - Utilizzato dagli amministratori per il processo di moderazione

- **get-object-by-user** (`supabase/functions/get-object-by-user/index.ts`) **[NUOVA]**
  - Recupera tutte le object create dall'utente autenticato
  - Include statistiche rating per ogni object (avg_rating, total_ratings, total_reviews)
  - Statistiche aggregate: totale object, approvate/pending, rating ricevuti, media complessiva
  - Paginazione completa (limit 1-100, offset >= 0)
  - Ordinamento cronologico (più recenti prima)
  - Richiede autenticazione JWT

### 3. Sistema di Commenti
- **add-comment** (`supabase/functions/add-comment/index.ts:1`)
  - Permette agli utenti autenticati di aggiungere commenti alle object
  - **MODIFICATO**: Campo `content` invece di `comment`
  - Validazione lunghezza (1-500 caratteri) e formato UUID object_id
  - **NUOVO**: Filtro linguaggio scurrile con lista parole inappropriate
  - Salva automaticamente `user_id` e timestamp

- **get-comments** (`supabase/functions/get-comments/index.ts`)
  - Recupera tutti i commenti associati a una specifica object
  - **NUOVO**: Include username dell'autore tramite JOIN con tabella users
  - **MODIFICATO**: Campo `content` invece di `comment`
  - Ordinamento cronologico (dal più vecchio al più recente)
  - Richiede autenticazione utente

### 4. Gestione Immagini 
- **add-object-image** (`supabase/functions/add-object-image/index.ts`) **[NUOVA]**
  - Caricamento immagini per object su Supabase Storage
  - Bucket: `object_image`
  - Validazioni: tipo file (JPEG, PNG, WebP), dimensioni (1KB-5MB)
  - Struttura file: `{object_id}/{user_id}_{timestamp}.{ext}`
  - Salvataggio metadati in tabella `object_images`
  - Rollback automatico in caso di errore
  - Richiede autenticazione utente

- **get-object-image** (`supabase/functions/get-object-image/index.ts`) **[NUOVA]**
  - Recupera lista immagini associate a una object specifica
  - Include metadati: dimensioni, tipo MIME, data, username autore
  - Ordinamento cronologico (dalla più recente)
  - Richiede autenticazione utente

### 5. Sistema Preferiti
- **update-object-favorite** (`supabase/functions/update-object-favorite/index.ts`) **[NUOVA]**
  - Permette di aggiungere/rimuovere object dai preferiti dell'utente
  - Input: `{object_id: UUID, is_favorite: boolean}`
  - `is_favorite: true` → Aggiunge ai preferiti (gestisce duplicati con codice 23505)
  - `is_favorite: false` → Rimuove dai preferiti
  - Verifica esistenza object prima dell'operazione
  - Ritorna lista completa object preferite dopo l'operazione
  - Validazione UUID e tipi parametri
  - Richiede autenticazione utente

- Relazione many-to-many tra utenti e object tramite tabella `object_favorites`
- Campo `is_favorite` aggiunto automaticamente in `get-object` e `get-object-all`

### 6. Sistema di Valutazione e Recensioni 
- **add-object-rating** (`supabase/functions/add-object-rating/index.ts`) **[NUOVA]**
  - Permette agli utenti di aggiungere/aggiornare valutazioni per object (1-5 stelle)
  - Supporta rating complessivo + qualità acqua + pulizia
  - Un rating per utente per object (upsert automatico)
  - Trigger automatico per aggiornamento statistiche cached
  - Validazione completa e controllo esistenza object

- **add-object-review** (`supabase/functions/add-object-review/index.ts`) **[NUOVA]**
  - Permette di aggiungere recensioni testuali collegate ai rating
  - Richiede rating esistente dello stesso utente
  - Filtro linguaggio inappropriato integrato
  - Una recensione per utente per object
  - Validazione titolo opzionale e contenuto (10-1000 caratteri)

- **get-object-ratings** (`supabase/functions/get-object-ratings/index.ts`) **[NUOVA]**
  - Recupera tutti i rating di una object con dati utente
  - Include statistiche aggregate e distribuzione stelle
  - Paginazione completa (limit/offset)
  - Ordinamento cronologico (più recenti prima)

- **get-object-reviews** (`supabase/functions/get-object-reviews/index.ts`) **[NUOVA]**
  - Recupera tutte le recensioni di una object con rating associato
  - Include dati autore e rating collegato
  - Paginazione e ordinamento personalizzabile
  - Statistiche lunghezza media recensioni

## Struttura Database AGGIORNATA

### Tabella `objects`

### Tabella `users`

### Tabella `privacy_consents` 

### Tabella `object_comments` 

### Tabella `badges`

### Tabella `object_favorites`

### Tabella `object_images` 

### Tabella `object_ratings` 

### Tabella `object_reviews` 

## Supabase Storage
### Bucket `object_image`
- Archiviazione immagini delle object

## Autenticazione e Sicurezza
Tutte le Edge Functions utilizzano:
- **Row Level Security (RLS)**: Implementato a livello database
- **JWT Authentication**: Token forniti da Supabase Auth tramite header `Authorization`
- **Service Role Key**: Per operazioni privilegiate (upload storage, eliminazione account)
- **User Context**: Verifica dell'utente autenticato prima di ogni operazione
- **Validazione Input**: UUID, lunghezze testi, formati file
- **Filtri Contenuto**: Anti-spam per commenti con linguaggio inappropriato
- **GDPR Compliance**: Funzionalità di eliminazione completa account utente

## CORS Configuration 
Tutte le Edge Functions includono header CORS per supportare richieste cross-origin:
- Gestione automatica richieste preflight OPTIONS
- Supporto completo per app web e mobile

## Sistema Badge e Gamification 
- **Badge automatici**: Assegnazione automatica in base a object aggiunte
- **Soglie progressive**: Configurabili tramite tabella `badges`
- **Statistiche utente**: Tracking automatico delle attività
- **Upgrade real-time**: Notifica immediata di avanzamento badge

## Configurazione Ambiente
Il file `.env` contiene:
- `SUPABASE_URL`: URL del progetto Supabase
- `SUPABASE_ANON_KEY`: Chiave pubblica per il client
- `SUPABASE_SERVICE_ROLE_KEY`: Chiave privata per operazioni server-side

## Sviluppo e Deploy
- Le Edge Functions sono scritte in TypeScript/Deno
- Deploy tramite Supabase CLI: `npx supabase functions deploy [function-name]`
- Supporto per sviluppo locale con hot-reload
- Configurazione TypeScript per target ES2020
- **CORS headers**: Configurati su tutte le funzioni per compatibilità web
- **Error Handling**: Gestione robusta degli errori con rollback automatico
- **Validazione**: Input validation completa su tutti gli endpoint
