CREATE TABLE IF NOT EXISTS corps (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    division TEXT
);

CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    season INTEGER NOT NULL,
    name TEXT NOT NULL,
    event_date TEXT NOT NULL,
    location TEXT
);

CREATE TABLE IF NOT EXISTS performances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL,
    corps_id TEXT NOT NULL,
    rank INTEGER,
    total_score REAL NOT NULL,
    general_effect REAL,
    visual REAL,
    music REAL,
    FOREIGN KEY (event_id) REFERENCES events(id),
    FOREIGN KEY (corps_id) REFERENCES corps(id),
    UNIQUE(event_id, corps_id)
);
