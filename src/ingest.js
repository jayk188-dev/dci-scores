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

const ALLOWED_DIVISIONS = new Set([
  'World Class',
  'Open Class',
  'All Age Class',
  'All-Age - Open Class',
  'All-Age - A Class',
  'International Class',
]);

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

function cleanJudgeName(rawName) {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return null;
  if (!/[A-Za-zÀ-ÖØ-öø-ÿ]{2,}/.test(trimmed)) return null;
  const normalized = trimmed.toLowerCase().replace(/\./g, '');
  if (['na', 'n/a', 'none', 'null', 'unknown', 'tbd'].includes(normalized)) {
    return null;
  }
  return trimmed;
}

function cleanCorpsName(rawName) {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return null;

  // Reject quoted show titles, year-prefixed items, or parenthetical performer/ensemble entries like "AJ Grover (Gold)"
  if (/^["']/.test(trimmed)) return null;
  if (/^\d{4}\b/.test(trimmed)) return null;
  if (/\([^)]*\)\s*$/.test(trimmed)) return null;

  // Reject soloists, small ensembles, and non-corps school/showband labels
  if (
    /\b(quintet|quartet|trio|duet|solo|ensemble|high school|showband|round-up band)\b/i.test(
      trimmed
    )
  ) {
    return null;
  }

  return trimmed;
}

const sourceCompetitions = sourceDb
  .prepare(`
    SELECT slug, season, event_name, location, date
    FROM competitions
    WHERE slug IS NOT NULL AND season IS NOT NULL AND event_name IS NOT NULL
  `)
  .all();

const rawCorpsRows = sourceDb
  .prepare(`
    SELECT
      c.corps_key,
      c.name,
      COALESCE(NULLIF(TRIM(c.division_name), ''), NULLIF(TRIM(cs.division_name), '')) AS resolved_division
    FROM corps c
    INNER JOIN corps_scores cs ON cs.corps_key = c.corps_key
    WHERE c.corps_key IS NOT NULL
      AND c.name IS NOT NULL
      AND TRIM(c.name) != ''
      AND COALESCE(c.is_other_type, 0) = 0
  `)
  .all();

const corpsByKey = new Map();
for (const row of rawCorpsRows) {
  const div = (row.resolved_division || '').trim();
  if (!ALLOWED_DIVISIONS.has(div)) continue;

  const cleanedName = cleanCorpsName(row.name);
  if (!cleanedName) continue;

  if (!corpsByKey.has(row.corps_key)) {
    corpsByKey.set(row.corps_key, {
      corps_key: row.corps_key,
      name: cleanedName,
      division_name: div,
    });
  }
}

const sourceCorpsScores = sourceDb
  .prepare(`
    SELECT competition_slug, corps_key, round, rank, total_score, subtotal_score
    FROM corps_scores
  `)
  .all()
  .filter((ps) => corpsByKey.has(ps.corps_key));

const judgesRows = sourceDb
  .prepare(`
    SELECT judge_id, first_name, last_name, display_name
    FROM judges
  `)
  .all();

const judgeNameById = new Map();
for (const j of judgesRows) {
  const fullName = [j.first_name, j.last_name]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' ');
  const resolved =
    cleanJudgeName(j.display_name) ||
    cleanJudgeName(fullName) ||
    'Unknown Judge';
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

  for (const corpsRow of corpsByKey.values()) {
    insertCorps.run(corpsRow.corps_key, corpsRow.name, corpsRow.division_name);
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
    const judgeName = cleanJudgeName(judgeNameById.get(js.judge_id)) || 'Unknown Judge';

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
    `Ingestion complete: ${sourceCompetitions.length} competitions, ${corpsByKey.size} corps, ${perfIdByKey.size} performances, ${captionInserted} caption judge rows.`
  );
} catch (err) {
  targetDb.exec('ROLLBACK');
  console.error('Ingestion failed:', err);
  process.exit(1);
} finally {
  sourceDb.close();
  targetDb.close();
}