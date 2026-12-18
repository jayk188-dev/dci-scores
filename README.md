# DCI Scores Explorer

A web application for exploring, filtering, sorting, and querying Drum Corps International (DCI) competition statistics across all tournaments—not just Finals—as well as corps, seasons, captions, and judges.

## Architecture & Stack

- **Backend:** Node.js + Express (`src/server.js`)
- **Database:** Local SQLite via Node's built-in `node:sqlite` (`DatabaseSync`) in `src/db.js`, avoiding Windows native build / Python toolchains (with PostgreSQL compatibility in mind for future multi-year scaling)
- **Ingestion:** Read-only source import from `data/kaggle_dci.db` into the normalized local `dci.db` via `src/ingest.js`
- **Frontend:** Vanilla HTML/CSS/JS served from `public/index.html` and `public/app.js` on `http://localhost:3000`

## Project Structure

```text
DCIScores/
├── data/
│   └── kaggle_dci.db        # Source Kaggle SQLite dataset (read-only input)
├── dci.db                   # App's normalized local SQLite database (generated)
├── schema.sql               # Normalized SQLite/Postgres-compatible schema
├── package.json             # Node project config & npm scripts (ingest, start)
├── src/
│   ├── db.js                # Database connection & schema initialization
│   ├── ingest.js            # Reads from data/kaggle_dci.db & upserts into dci.db
│   └── server.js            # Express backend + statistical query endpoints
└── public/
    ├── index.html           # Localhost web UI (http://localhost:3000)
    └── app.js               # Frontend data fetching & table rendering