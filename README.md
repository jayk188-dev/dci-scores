# DCI Scores Explorer

A web application for exploring, filtering, sorting, and querying Drum Corps International (DCI) competition statistics across all tournaments—not just Finals—as well as corps, seasons, captions, and judges.

## Architecture & Stack

- **Backend:** Cloudflare Worker (`src/worker.js`) for production; Node.js + Express (`src/server.js`) for local development
- **Database:** Cloudflare D1 (`dci-scores`) in production; local SQLite via Node's built-in `node:sqlite` (`DatabaseSync`) in `src/db.js` for local development
- **Ingestion:** Read-only source import from `data/kaggle_dci.db` into the normalized local `dci.db` via `src/ingest.js`
- **Frontend:** Vanilla HTML/CSS/JS in `public/` served on `https://dciscore.com` (and `dci-scores-explorer.jay-kim188.workers.dev`) in production, or `http://localhost:3000` locally
- **Domain & Hosting:** Registered at `dciscore.com` via Cloudflare Registrar; deployed with Wrangler (`dci-scores-explorer`)

## Project Structure

```text
DCIScores/
├── data/
│   └── kaggle_dci.db        # Source Kaggle SQLite dataset (read-only input)
├── dci.db                   # App's normalized local SQLite database (generated)
├── schema.sql               # Normalized SQLite/Postgres-compatible schema
├── wrangler.jsonc           # Cloudflare Worker & D1 binding config
├── package.json             # Node project config & npm scripts (ingest, start)
├── src/
│   ├── db.js                # Local database connection & schema initialization
│   ├── ingest.js            # Reads from data/kaggle_dci.db & upserts into dci.db
│   ├── server.js            # Express backend + statistical query endpoints
│   └── worker.js            # Cloudflare Worker API & asset entry point
└── public/
    ├── index.html           # Web UI
    └── app.js               # Frontend data fetching & table rendering