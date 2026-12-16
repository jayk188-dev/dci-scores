PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS competitions (
  slug TEXT PRIMARY KEY,
  season TEXT NOT NULL,
  event_name TEXT NOT NULL,
  location TEXT,
  date TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS corps (
  corps_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  division_name TEXT
);

CREATE TABLE IF NOT EXISTS performances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  competition_slug TEXT NOT NULL,
  corps_key TEXT NOT NULL,
  round TEXT,
  rank INTEGER,
  total_score REAL,
  subtotal_score REAL,
  UNIQUE (competition_slug, corps_key),
  FOREIGN KEY (competition_slug) REFERENCES competitions(slug) ON DELETE CASCADE,
  FOREIGN KEY (corps_key) REFERENCES corps(corps_key) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS caption_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  performance_id INTEGER NOT NULL,
  caption_name TEXT NOT NULL,
  caption_code TEXT,
  judge_name TEXT NOT NULL,
  score REAL,
  rank INTEGER,
  UNIQUE (performance_id, caption_name, judge_name),
  FOREIGN KEY (performance_id) REFERENCES performances(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_competitions_season ON competitions(season);
CREATE INDEX IF NOT EXISTS idx_competitions_event_name ON competitions(event_name);
CREATE INDEX IF NOT EXISTS idx_performances_corps_key ON performances(corps_key);
CREATE INDEX IF NOT EXISTS idx_performances_competition_slug ON performances(competition_slug);
CREATE INDEX IF NOT EXISTS idx_caption_scores_performance_id ON caption_scores(performance_id);
CREATE INDEX IF NOT EXISTS idx_caption_scores_caption_name ON caption_scores(caption_name);
CREATE INDEX IF NOT EXISTS idx_caption_scores_judge_name ON caption_scores(judge_name);