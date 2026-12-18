import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.resolve(__dirname, '..', 'dci.db');

const db = new DatabaseSync(DB_PATH, { readOnly: true });

app.use(express.static(path.resolve(__dirname, '..', 'public')));

const CLEAN_EVENT_NAME_SQL = "LTRIM(TRIM(comp.event_name), '''')";

const SORT_COLUMNS = {
  year: 'CAST(comp.season AS INTEGER)',
  date: 'comp.date',
  tournament: CLEAN_EVENT_NAME_SQL,
  corps_name: 'co.name',
  division_name: 'co.division_name',
  round: 'p.round',
  total_score: 'p.total_score',
  overall_rank: 'p.rank',
  caption_name: 'cs.caption_name',
  judge_name: 'cs.judge_name',
  caption_score: 'cs.score',
  caption_rank: 'cs.rank',
};

function parseListParam(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return [];
  return [...new Set(
    rawValue
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  )];
}

function buildInClause(columnSql, values, conditions, params) {
  if (!values.length) return;
  const placeholders = values.map(() => '?').join(', ');
  conditions.push(`${columnSql} IN (${placeholders})`);
  params.push(...values);
}

app.get('/favicon.ico', (req, res) => res.status(204).end());

app.get('/api/filters', (req, res) => {
  try {
    const years = db
      .prepare(`
        SELECT DISTINCT comp.season
        FROM competitions comp
        INNER JOIN performances p ON p.competition_slug = comp.slug
        WHERE comp.season IS NOT NULL AND TRIM(comp.season) != ''
        ORDER BY comp.season DESC
      `)
      .all()
      .map((r) => r.season);

    const corps = db
      .prepare(`
        SELECT DISTINCT co.name
        FROM corps co
        INNER JOIN performances p ON p.corps_key = co.corps_key
        WHERE co.name IS NOT NULL AND TRIM(co.name) != ''
        ORDER BY co.name ASC
      `)
      .all()
      .map((r) => r.name);

    const tournaments = db
      .prepare(`
        SELECT DISTINCT ${CLEAN_EVENT_NAME_SQL} AS event_name
        FROM competitions comp
        INNER JOIN performances p ON p.competition_slug = comp.slug
        WHERE comp.event_name IS NOT NULL AND TRIM(comp.event_name) != ''
        ORDER BY event_name ASC
      `)
      .all()
      .map((r) => r.event_name);

    const captions = db
      .prepare(`
        SELECT DISTINCT caption_name
        FROM caption_scores
        WHERE caption_name IS NOT NULL AND TRIM(caption_name) != ''
        ORDER BY caption_name ASC
      `)
      .all()
      .map((r) => r.caption_name);

    const judges = db
      .prepare(`
        SELECT DISTINCT judge_name
        FROM caption_scores
        WHERE judge_name IS NOT NULL
          AND TRIM(judge_name) != ''
          AND judge_name != 'Unknown Judge'
        ORDER BY judge_name ASC
      `)
      .all()
      .map((r) => r.judge_name);

    const judgeCaptionRows = db
      .prepare(`
        SELECT DISTINCT
          judge_name,
          caption_name,
          COALESCE(NULLIF(TRIM(caption_code), ''), '') AS caption_code
        FROM caption_scores
        WHERE judge_name IS NOT NULL
          AND TRIM(judge_name) != ''
          AND judge_name != 'Unknown Judge'
          AND caption_name IS NOT NULL
          AND TRIM(caption_name) != ''
        ORDER BY judge_name ASC, caption_name ASC
      `)
      .all();

    const judgeCaptions = {};
    for (const row of judgeCaptionRows) {
      if (!judgeCaptions[row.judge_name]) {
        judgeCaptions[row.judge_name] = [];
      }
      judgeCaptions[row.judge_name].push({
        name: row.caption_name,
        code: row.caption_code,
      });
    }

    res.json({ years, corps, tournaments, captions, judges, judgeCaptions });
  } catch (err) {
    console.error('Error loading filters:', err);
    res.status(500).json({ error: 'Failed to load filter options' });
  }
});

app.get('/api/search-suggestions', (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 1) {
      return res.json({ suggestions: [] });
    }

    const like = `%${q}%`;

    const suggestions = db
      .prepare(`
        SELECT kind, value, COUNT(*) AS hits
        FROM (
          SELECT 'Tournament' AS kind, ${CLEAN_EVENT_NAME_SQL} AS value
          FROM competitions comp
          INNER JOIN performances p ON p.competition_slug = comp.slug
          WHERE ${CLEAN_EVENT_NAME_SQL} LIKE ?

          UNION ALL

          SELECT 'Corps' AS kind, co.name AS value
          FROM corps co
          INNER JOIN performances p ON p.corps_key = co.corps_key
          WHERE co.name LIKE ?

          UNION ALL

          SELECT 'Caption' AS kind, cs.caption_name AS value
          FROM caption_scores cs
          WHERE cs.caption_name LIKE ?

          UNION ALL

          SELECT 'Judge' AS kind, cs.judge_name AS value
          FROM caption_scores cs
          WHERE cs.judge_name LIKE ?
            AND cs.judge_name != 'Unknown Judge'
        )
        GROUP BY kind, value
        ORDER BY hits DESC, value ASC
        LIMIT 12
      `)
      .all(like, like, like, like);

    res.json({ suggestions });
  } catch (err) {
    console.error('Error fetching search suggestions:', err);
    res.status(500).json({ error: 'Failed to load search suggestions' });
  }
});

app.get('/api/scores', (req, res) => {
  try {
    const years = parseListParam(req.query.years);
    const corpsList = parseListParam(req.query.corps);
    const tournaments = parseListParam(req.query.tournaments);
    const captions = parseListParam(req.query.captions);
    const judgesList = parseListParam(req.query.judges);
    const searchTerms = parseListParam(req.query.searches);

    const hasCaptionOrJudgeFilter =
      captions.length > 0 || judgesList.length > 0 || searchTerms.length > 0;

    const conditions = [];
    const params = [];

    buildInClause('comp.season', years, conditions, params);
    buildInClause('co.name', corpsList, conditions, params);
    buildInClause(CLEAN_EVENT_NAME_SQL, tournaments, conditions, params);
    buildInClause('cs.caption_name', captions, conditions, params);
    buildInClause('cs.judge_name', judgesList, conditions, params);

    for (const term of searchTerms) {
      const like = `%${term}%`;
      conditions.push(`(
        ${CLEAN_EVENT_NAME_SQL} LIKE ?
        OR co.name LIKE ?
        OR co.division_name LIKE ?
        OR cs.caption_name LIKE ?
        OR cs.judge_name LIKE ?
      )`);
      params.push(like, like, like, like, like);
    }

    const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 100, 1), 1000);
    const requestedPage = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);

    const baseFromSql = hasCaptionOrJudgeFilter
      ? `
        FROM performances p
        JOIN competitions comp ON comp.slug = p.competition_slug
        JOIN corps co ON co.corps_key = p.corps_key
        JOIN caption_scores cs ON cs.performance_id = p.id
        ${whereSql}
      `
      : `
        FROM performances p
        JOIN competitions comp ON comp.slug = p.competition_slug
        JOIN corps co ON co.corps_key = p.corps_key
        ${whereSql}
      `;

    const countRow = db
      .prepare(`SELECT COUNT(*) AS total ${baseFromSql}`)
      .get(...params);
    const total = countRow ? countRow.total : 0;
    const totalPages = Math.max(Math.ceil(total / limit), 1);
    const page = Math.min(requestedPage, totalPages);
    const offset = (page - 1) * limit;

    const requestedSortKey = String(req.query.sortBy || 'date');
    const sortExpr = SORT_COLUMNS[requestedSortKey] || SORT_COLUMNS.date;
    const sortDir = String(req.query.sortDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const nullsLastExpr = `${sortExpr} IS NULL ASC, ${sortExpr} ${sortDir}`;

    const selectSql = hasCaptionOrJudgeFilter
      ? `
        SELECT
          comp.season AS year,
          ${CLEAN_EVENT_NAME_SQL} AS tournament,
          comp.date,
          co.name AS corps_name,
          co.division_name,
          p.round,
          p.total_score,
          p.rank AS overall_rank,
          cs.caption_name,
          cs.caption_code,
          cs.judge_name,
          cs.score AS caption_score,
          cs.rank AS caption_rank
        ${baseFromSql}
        ORDER BY ${nullsLastExpr}, comp.date DESC, p.total_score DESC, cs.caption_name ASC
        LIMIT ? OFFSET ?
      `
      : `
        SELECT
          comp.season AS year,
          ${CLEAN_EVENT_NAME_SQL} AS tournament,
          comp.date,
          co.name AS corps_name,
          co.division_name,
          p.round,
          p.total_score,
          p.rank AS overall_rank,
          NULL AS caption_name,
          NULL AS caption_code,
          NULL AS judge_name,
          NULL AS caption_score,
          NULL AS caption_rank
        ${baseFromSql}
        ORDER BY ${nullsLastExpr}, comp.date DESC, p.total_score DESC
        LIMIT ? OFFSET ?
      `;

    const rows = db.prepare(selectSql).all(...params, limit, offset);
    res.json({
      count: rows.length,
      total,
      page,
      limit,
      totalPages,
      rows,
    });
  } catch (err) {
    console.error('Error querying scores:', err);
    res.status(500).json({ error: 'Failed to query scores' });
  }
});

app.listen(PORT, () => {
  console.log(`DCI Scores server running at http://localhost:${PORT}`);
});