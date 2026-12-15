import { DatabaseSync } from 'node:sqlite';
import fs from 'fs';
import path from 'path';
import db from './db.js';

const KAGGLE_DB_PATH = path.resolve('data/kaggle_dci.db');

if (!fs.existsSync(KAGGLE_DB_PATH)) {
  console.error(`Missing dataset file at: ${KAGGLE_DB_PATH}`);
  process.exit(1);
}

const sourceDb = new DatabaseSync(KAGGLE_DB_PATH, { readOnly: true });

const upsertCorps = db.prepare(`
  INSERT INTO corps (id, name, division) VALUES (?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET name=excluded.name, division=excluded.division
`);

const upsertEvent = db.prepare(`
  INSERT INTO events (id, season, name, event_date, location) VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET name=excluded.name, event_date=excluded.event_date, location=excluded.location
`);

const upsertPerf = db.prepare(`
  INSERT INTO performances (event_id, corps_id, rank, total_score, general_effect, visual, music)
  VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(event_id, corps_id) DO UPDATE SET
    rank=excluded.rank,
    total_score=excluded.total_score,
    general_effect=excluded.general_effect,
    visual=excluded.visual,
    music=excluded.music
`);

function ingestFromKaggle() {
  const rows = sourceDb
    .prepare(`
      SELECT
        cs.competition_slug AS event_id,
        COALESCE(comp.season, 0) AS season,
        COALESCE(comp.event_name, cs.competition_slug) AS event_name,
        COALESCE(comp.date, '') AS event_date,
        COALESCE(comp.location, '') AS location,
        cs.corps_key AS corps_key,
        COALESCE(cs.corps_name, c.name, cs.corps_key) AS corps_name,
        COALESCE(cs.division_name, c.division_name, 'World Class') AS division_name,
        cs.rank AS rank,
        cs.total_score AS total_score,
        (
          SELECT MAX(cat.score)
          FROM category_scores cat
          WHERE cat.competition_slug = cs.competition_slug
            AND cat.corps_key = cs.corps_key
            AND LOWER(cat.category_name) LIKE '%general effect%'
        ) AS general_effect,
        (
          SELECT MAX(cat.score)
          FROM category_scores cat
          WHERE cat.competition_slug = cs.competition_slug
            AND cat.corps_key = cs.corps_key
            AND LOWER(cat.category_name) LIKE '%visual%'
        ) AS visual,
        (
          SELECT MAX(cat.score)
          FROM category_scores cat
          WHERE cat.competition_slug = cs.competition_slug
            AND cat.corps_key = cs.corps_key
            AND (
              LOWER(cat.category_name) LIKE '%music%'
              OR LOWER(cat.category_name) LIKE '%brass%'
              OR LOWER(cat.category_name) LIKE '%percussion%'
            )
        ) AS music
      FROM corps_scores cs
      LEFT JOIN competitions comp ON cs.competition_slug = comp.slug
      LEFT JOIN corps c ON cs.corps_key = c.corps_key
      WHERE cs.total_score IS NOT NULL
    `)
    .all();

  console.log(`Found ${rows.length} score rows. Importing into dci.db...`);

  db.exec('BEGIN');
  try {
    let imported = 0;
    for (const r of rows) {
      let season = parseInt(r.season, 10) || 0;
      if (!season && r.event_date) {
        const match = String(r.event_date).match(/\b(19|20)\d{2}\b/);
        if (match) season = parseInt(match[0], 10);
      }

      const eventId = String(r.event_id);
      const corpsId = String(r.corps_key);

      upsertEvent.run(
        eventId,
        season,
        String(r.event_name),
        String(r.event_date),
        String(r.location)
      );

      upsertCorps.run(
        corpsId,
        String(r.corps_name),
        String(r.division_name)
      );

      upsertPerf.run(
        eventId,
        corpsId,
        r.rank != null ? parseInt(r.rank, 10) : null,
        parseFloat(r.total_score) || 0,
        r.general_effect != null ? parseFloat(r.general_effect) : null,
        r.visual != null ? parseFloat(r.visual) : null,
        r.music != null ? parseFloat(r.music) : null
      );

      imported++;
    }
    db.exec('COMMIT');
    console.log(`Successfully imported ${imported} performances into dci.db!`);
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

ingestFromKaggle();