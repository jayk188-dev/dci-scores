\# DCI Statistics Project — Context



\## Purpose

Build a web application to explore, summarize, and query Drum Corps International (DCI) competition statistics across all tournaments—not just Finals—and across corps and seasons. The architecture uses a relational database (`node:sqlite` / `DatabaseSync` with SQLite locally to avoid Windows native build/Python issues, with a planned migration to PostgreSQL later for scalability and richer multi-year queries) paired with an Express backend and a browser UI on `http://localhost:3000`.



\## Current Project Structure

```text

DCIScores/

├── data/

│   └── kaggle\_dci.db        # Source Kaggle SQLite dataset (read-only input)

├── dci.db                   # App's normalized local SQLite database (generated)

├── schema.sql               # Normalized SQLite/Postgres-compatible schema

├── package.json             # Node project config \& npm scripts (ingest, start)

├── src/

│   ├── db.js                # Database connection \& schema initialization

│   ├── ingest.js            # Reads from data/kaggle\_dci.db \& upserts into dci.db

│   └── server.js            # Express backend + statistical query endpoints

└── public/

&#x20;   ├── index.html           # Localhost web UI (http://localhost:3000)

&#x20;   └── app.js               # Frontend data fetching \& table rendering

