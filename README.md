# MedLavoro CRM

CRM per la gestione della **sorveglianza sanitaria** in uno studio di medicina del lavoro:
aziende clienti, dipendenti, medici competenti, protocolli di accertamento, visite,
calendario e scadenze.

## Stack

- **React 19 + Vite + TypeScript**
- **Tailwind CSS v4 + shadcn/ui** (componenti), **wouter** (routing)
- **Supabase**: database PostgreSQL, autenticazione (email + password) e sicurezza RLS
- **TanStack React Query** per lo stato dei dati
- **FullCalendar** per il calendario, **jsPDF** per gli export

Non c'è un backend separato: il frontend parla direttamente con Supabase.
La logica di business vive nel database (viste, funzioni e trigger).

## Avvio in locale

```bash
npm install
cp .env.example .env      # inserisci URL e anon key del tuo progetto Supabase
npm run dev
```

Apri l'indirizzo mostrato da Vite e accedi con un utente creato in
**Supabase → Authentication → Users**.

### Script disponibili

| Comando | Cosa fa |
|---|---|
| `npm run dev` | avvia l'app in sviluppo |
| `npm run build` | build di produzione in `dist/` |
| `npm run preview` | anteprima della build |
| `npm run typecheck` | controllo dei tipi TypeScript |

## Variabili d'ambiente

| Variabile | Dove trovarla |
|---|---|
| `VITE_SUPABASE_URL` | Supabase → Project Settings → API → *Project URL* |
| `VITE_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → chiave *anon / publishable* |

La chiave anon è pubblica per definizione: la protezione dei dati è garantita dalle
**policy RLS** sul database, non dalla segretezza della chiave.

## Struttura

```
src/
  pages/        Dashboard, Aziende, Dipendenti, Medici, Protocolli,
                Visite, Calendario, Scadenze, Mansioni
  components/   Layout + componenti UI (shadcn/ui)
  lib/
    api.ts      layer dati: hook React Query + tipi, sopra Supabase
    supabase.ts client Supabase
    useAuth.ts  autenticazione (email + password)
```

## Funzionamento del dominio

- Ogni **azienda** ha un **medico competente** assegnato (un medico segue più aziende).
- Ogni **dipendente** ha un **protocollo** con un intervallo in mesi.
- La **prossima scadenza** si calcola dall'**ultima visita `effettuata`** + l'intervallo
  del protocollo: si sposta quindi solo quando una visita viene convalidata, ripartendo
  dalla data effettiva.
- Nel **calendario** le prossime visite previste compaiono in automatico (in arancione):
  cliccandole si programma la visita reale.

## Note

- `node_modules/`, `dist/` e `.env` sono esclusi dal versionamento (`.gitignore`).
- Le credenziali Supabase non sono nel repository: vanno impostate come variabili d'ambiente.
