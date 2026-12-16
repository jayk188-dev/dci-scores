import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT_DIR = path.resolve(__dirname, '..');
const SOURCE_DB_PATH = path.join(ROOT_DIR, 'data', 'kaggle_dci.db');
const TARGET_DB_PATH = path.join(ROOT_DIR, 'dci.db');
const SCHEMA_PATH = path.join(ROOT_DIR, 'schema.sql');

if (!fs.existsSync(SOURCE_DB_PATH)) {
  console.error(`Source database not found at ${SOURCE_DB_PATH}`);
  process.exit(1);
}

for (const suffix of ['', '-shm', '-wal']) {
  const filePath = `${TARGET_DB_PATH}${suffix}`;
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

const sourceDb = new DatabaseSync(SOURCE_DB_PATH, { readOnly: true });
const targetDb = new DatabaseSync(TARGET_DB_PATH);

const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
targetDb.exec(schemaSql);

const sourceCompetitions = sourceDb
  .prepare(`
    SELECT slug, season, event_name, location, date
    FROM competitions
    WHERE slug IS NOT NULL AND season IS NOT NULL AND event_name IS NOT NULL
  `)
  .all();

const sourceCorps = sourceDb
  .prepare(`
    SELECT corps_key, name, division_name
    FROM corps
    WHERE corps_key IS NOT NULL AND name IS NOT NULL
  `)
  .all();

const sourceCorpsScores = sourceDb
  .prepare(`
    SELECT competition_slug, corps_key, round, rank, total_score, subtotal_score
    FROM corps_scores
  `)
  .all();

const judgesRows = sourceDb
  .prepare(`
    SELECT judge_id, first_name, last_name, display_name
    FROM judges
  `)
  .all();

const judgeNameById = new Map();
for (const j of judgesRows) {
  const fullName = [j.first_name, j.last_name].map((s) => (s || '').trim()).filter(Boolean).join(' ');
  const resolved = (j.display_name || '').trim() || fullName || j.judge_id;
  judgeNameById.set(j.judge_id, resolved);
}

const sourceJudgeScores = sourceDb
  .prepare(`
    SELECT competition_slug, corps_key, caption_name, normalized_caption_name, judge_id, score, rank
    FROM judge_scores
    WHERE caption_name IS NOT NULL AND TRIM(caption_name) != ''
  `)
  .all();

const insertCompetition = targetDb.prepare(`
  INSERT OR IGNORE INTO competitions (slug, season, event_name, location, date)
  VALUES (?, ?, ?, ?, ?)
`);

const insertCorps = targetDb.prepare(`
  INSERT OR IGNORE INTO corps (corps_key, name, division_name)
  VALUES (?, ?, ?)
`);

const insertPerformance = targetDb.prepare(`
  INSERT OR IGNORE INTO performances (competition_slug, corps_key, round, rank, total_score, subtotal_score)
  VALUES (?, ?, ?, ?, ?, ?)
`);

const selectPerformanceId = targetDb.prepare(`
  SELECT id FROM performances WHERE competition_slug = ? AND corps_key = ?
`);

const insertCaptionScore = targetDb.prepare(`
  INSERT OR IGNORE INTO caption_scores (performance_id, caption_name, caption_code, judge_name, score, rank)
  VALUES (?, ?, ?, ?, ?, ?)
`);

targetDb.exec('BEGIN');
try {
  for (const c of sourceCompetitions) {
    insertCompetition.run(c.slug, String(c.season).trim(), c.event_name.trim(), c.location || null, c.date || '');
  }

  for (const corpsRow of sourceCorps) {
    insertCorps.run(corpsRow.corps_key, corpsRow.name.trim(), corpsRow.division_name || null);
  }

  const perfIdByKey = new Map();
  for (const ps of sourceCorpsScores) {
    insertPerformance.run(
      ps.competition_slug,
      ps.corps_key,
      ps.round || null,
      ps.rank ?? null,
      ps.total_score ?? null,
      ps.subtotal_score ?? null
    );
    const found = selectPerformanceId.get(ps.competition_slug, ps.corps_key);
    if (found) {
      perfIdByKey.set(`${ps.competition_slug}::${ps.corps_key}`, found.id);
    }
  }

  let captionInserted = 0;
  for (const js of sourceJudgeScores) {
    const perfId = perfIdByKey.get(`${js.competition_slug}::${js.corps_key}`);
    if (!perfId) continue;

    const captionName = js.caption_name.trim();
    const captionCode = (js.normalized_caption_name || '').trim() || null;
    const judgeName = judgeNameById.get(js.judge_id) || js.judge_id || 'Unknown Judge';

    insertCaptionScore.run(
      perfId,
      captionName,
      captionCode,
      judgeName,
      js.score ?? null,
      js.rank ?? null
    );
    captionInserted += 1;
  }

  targetDb.exec('COMMIT');
  console.log(
    `Ingestion complete: ${sourceCompetitions.length} competitions, ${sourceCorps.length} corps, ${perfIdByKey.size} performances, ${captionInserted} caption judge rows.`
  );
} catch (err) {
  targetDb.exec('ROLLBACK');
  console.error('Ingestion failed:', err);
  process.exit(1);
} finally {
  sourceDb.close();
  targetDb.close();
}