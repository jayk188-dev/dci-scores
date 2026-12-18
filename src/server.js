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

const METRIC_PREFIXES = [
  { key: 'caption_score', prefix: 'caption score' },
  { key: 'caption_rank', prefix: 'caption rank' },
  { key: 'total_score', prefix: 'total score' },
  { key: 'overall_rank', prefix: 'overall rank' },
];

function parseListParam(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return [];
  return [...new Set(
    rawValue
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  )];
}

function tokenizeKeywords(raw) {
  return String(raw ?? '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9.]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function parseStrictMetricTerm(rawTerm) {
  const normalized = String(rawTerm ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) return null;

  for (const m of METRIC_PREFIXES) {
    if (normalized === m.prefix) {
      return { key: m.key, valueQuery: '' };
    }
    if (normalized.startsWith(`${m.prefix} `)) {
      return { key: m.key, valueQuery: normalized.slice(m.prefix.length).trim() };
    }
  }
  return null;
}

function buildInClause(columnSql, values, conditions, params) {
  if (!values.length) return;
  const placeholders = values.map(() => '?').join(', ');
  conditions.push(`${columnSql} IN (${placeholders})`);
  params.push(...values);
}

function appendSearchConditions(parsedSearchTerms, conditions, params) {
  for (const item of parsedSearchTerms) {
    if (item.metric) {
      const { key, valueQuery } = item.metric;
      if (key === 'caption_score') {
        if (!valueQuery) {
          conditions.push('cs.score IS NOT NULL');
        } else {
          conditions.push("printf('%.3f', cs.score) LIKE ?");
          params.push(`${valueQuery}%`);
        }
        continue;
      }
      if (key === 'caption_rank') {
        if (!valueQuery) {
          conditions.push('cs.rank IS NOT NULL');
        } else {
          conditions.push('CAST(cs.rank AS TEXT) LIKE ?');
          params.push(`${valueQuery}%`);
        }
        continue;
      }
      if (key === 'total_score') {
        if (!valueQuery) {
          conditions.push('p.total_score IS NOT NULL');
        } else {
          conditions.push("printf('%.3f', p.total_score) LIKE ?");
          params.push(`${valueQuery}%`);
        }
        continue;
      }
      if (key === 'overall_rank') {
        if (!valueQuery) {
          conditions.push('p.rank IS NOT NULL');
        } else {
          conditions.push('CAST(p.rank AS TEXT) LIKE ?');
          params.push(`${valueQuery}%`);
        }
        continue;
      }
    }

    if (!item.keywords.length) continue;

    for (const kw of item.keywords) {
      const like = `%${kw}%`;
      conditions.push(`(
        LOWER(COALESCE(${CLEAN_EVENT_NAME_SQL}, '')) LIKE ?
        OR LOWER(COALESCE(co.name, '')) LIKE ?
        OR LOWER(COALESCE(co.division_name, '')) LIKE ?
        OR LOWER(COALESCE(cs.caption_name, '')) LIKE ?
        OR LOWER(COALESCE(cs.judge_name, '')) LIKE ?
        OR CAST(COALESCE(comp.season, '') AS TEXT) LIKE ?
      )`);
      params.push(like, like, like, like, like, like);
    }
  }
}

function buildFacetWhere({
  years,
  corpsList,
  divisionsList,
  tournaments,
  captions,
  judgesList,
  parsedSearchTerms,
  exclude = null,
}) {
  const conditions = [];
  const params = [];

  if (exclude !== 'years') buildInClause('comp.season', years, conditions, params);
  if (exclude !== 'corps') buildInClause('co.name', corpsList, conditions, params);
  if (exclude !== 'divisions') buildInClause('co.division_name', divisionsList, conditions, params);
  if (exclude !== 'tournaments') buildInClause(CLEAN_EVENT_NAME_SQL, tournaments, conditions, params);
  if (exclude !== 'captions') buildInClause('cs.caption_name', captions, conditions, params);
  if (exclude !== 'judges') buildInClause('cs.judge_name', judgesList, conditions, params);

  const activeSearchTerms = exclude === 'searches' ? [] : parsedSearchTerms;
  appendSearchConditions(activeSearchTerms, conditions, params);

  const needsCaptionJoin =
    (exclude !== 'captions' && captions.length > 0) ||
    (exclude !== 'judges' && judgesList.length > 0) ||
    activeSearchTerms.some(
      (t) =>
        (t.metric && (t.metric.key === 'caption_score' || t.metric.key === 'caption_rank')) ||
        (!t.metric && t.keywords.length > 0)
    );

  const fromSql = needsCaptionJoin
    ? `
      FROM performances p
      JOIN competitions comp ON comp.slug = p.competition_slug
      JOIN corps co ON co.corps_key = p.corps_key
      JOIN caption_scores cs ON cs.performance_id = p.id
    `
    : `
      FROM performances p
      JOIN competitions comp ON comp.slug = p.competition_slug
      JOIN corps co ON co.corps_key = p.corps_key
    `;

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return { fromSql, whereSql, params, needsCaptionJoin };
}

app.get('/favicon.ico', (_req, res) => res.status(204).end());

app.get('/api/filters', (req, res) => {
  try {
    const years = parseListParam(req.query.years);
    const corpsList = parseListParam(req.query.corps);
    const divisionsList = parseListParam(req.query.divisions);
    const tournaments = parseListParam(req.query.tournaments);
    const captions = parseListParam(req.query.captions);
    const judgesList = parseListParam(req.query.judges);
    const searchTerms = parseListParam(req.query.searches);
    const parsedSearchTerms = searchTerms.map((term) => ({
      raw: term,
      metric: parseStrictMetricTerm(term),
      keywords: tokenizeKeywords(term),
    }));

    const queryDim = (exclude, selectSql, orderBySql) => {
      const { fromSql, whereSql, params } = buildFacetWhere({
        years,
        corpsList,
        divisionsList,
        tournaments,
        captions,
        judgesList,
        parsedSearchTerms,
        exclude,
      });
      return db
        .prepare(`SELECT DISTINCT ${selectSql} ${fromSql} ${whereSql} ORDER BY ${orderBySql}`)
        .all(...params)
        .map((r) => r.val)
        .filter((v) => v != null && String(v).trim() !== '');
    };

    const yearOptions = queryDim('years', 'comp.season AS val', 'CAST(comp.season AS INTEGER) DESC, comp.season DESC');
    const corpsOptions = queryDim('corps', 'co.name AS val', 'co.name ASC');
    const divisionOptions = queryDim('divisions', 'co.division_name AS val', 'co.division_name ASC');
    const tournamentOptions = queryDim('tournaments', `${CLEAN_EVENT_NAME_SQL} AS val`, 'val ASC');

    const captionFacet = buildFacetWhere({
      years,
      corpsList,
      divisionsList,
      tournaments,
      captions,
      judgesList,
      parsedSearchTerms,
      exclude: 'captions',
    });
    const captionFrom = captionFacet.needsCaptionJoin
      ? captionFacet.fromSql
      : `${captionFacet.fromSql} JOIN caption_scores cs ON cs.performance_id = p.id`;
    const captionOptions = db
      .prepare(`
        SELECT DISTINCT cs.caption_name AS val
        ${captionFrom}
        ${captionFacet.whereSql ? `${captionFacet.whereSql} AND` : 'WHERE'} cs.caption_name IS NOT NULL AND TRIM(cs.caption_name) != ''
        ORDER BY cs.caption_name ASC
      `)
      .all(...captionFacet.params)
      .map((r) => r.val);

    const judgeFacet = buildFacetWhere({
      years,
      corpsList,
      divisionsList,
      tournaments,
      captions,
      judgesList,
      parsedSearchTerms,
      exclude: 'judges',
    });
    const judgeFrom = judgeFacet.needsCaptionJoin
      ? judgeFacet.fromSql
      : `${judgeFacet.fromSql} JOIN caption_scores cs ON cs.performance_id = p.id`;
    const judgeCaptionRows = db
      .prepare(`
        SELECT DISTINCT
          cs.judge_name,
          cs.caption_name,
          COALESCE(NULLIF(TRIM(cs.caption_code), ''), '') AS caption_code
        ${judgeFrom}
        ${judgeFacet.whereSql ? `${judgeFacet.whereSql} AND` : 'WHERE'} cs.judge_name IS NOT NULL
          AND TRIM(cs.judge_name) != ''
          AND cs.judge_name != 'Unknown Judge'
          AND cs.caption_name IS NOT NULL
          AND TRIM(cs.caption_name) != ''
        ORDER BY cs.judge_name ASC, cs.caption_name ASC
      `)
      .all(...judgeFacet.params);

    const judgeCaptions = {};
    const judgeSet = new Set();
    for (const row of judgeCaptionRows) {
      judgeSet.add(row.judge_name);
      if (!judgeCaptions[row.judge_name]) judgeCaptions[row.judge_name] = [];
      judgeCaptions[row.judge_name].push({ name: row.caption_name, code: row.caption_code });
    }
    const judgeOptions = [...judgeSet].sort((a, b) => a.localeCompare(b));

    res.json({
      years: yearOptions,
      corps: corpsOptions,
      divisions: divisionOptions,
      tournaments: tournamentOptions,
      captions: captionOptions,
      judges: judgeOptions,
      judgeCaptions,
    });
  } catch (err) {
    console.error('Error loading filters:', err);
    res.status(500).json({ error: 'Failed to load filter options' });
  }
});

app.get('/api/search-suggestions', (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const keywordsParam = parseListParam(String(req.query.keywords || ''));
    const keywords = keywordsParam.length ? keywordsParam.map((k) => k.toLowerCase()) : tokenizeKeywords(q);

    if (!q && !keywords.length) {
      return res.json({ suggestions: [] });
    }

    const metric = parseStrictMetricTerm(q);
    if (metric) {
      if (metric.key === 'caption_score') {
        const sql = metric.valueQuery
          ? `
            SELECT 'Caption Score' AS kind, 'Caption score ' || printf('%.3f', score) AS value, COUNT(*) AS hits
            FROM caption_scores
            WHERE score IS NOT NULL AND printf('%.3f', score) LIKE ?
            GROUP BY value
            ORDER BY score DESC, hits DESC
            LIMIT 12
          `
          : `
            SELECT 'Caption Score' AS kind, 'Caption score ' || printf('%.3f', score) AS value, COUNT(*) AS hits
            FROM caption_scores
            WHERE score IS NOT NULL
            GROUP BY value
            ORDER BY score DESC, hits DESC
            LIMIT 12
          `;
        const suggestions = metric.valueQuery
          ? db.prepare(sql).all(`${metric.valueQuery}%`)
          : db.prepare(sql).all();
        return res.json({ suggestions });
      }

      if (metric.key === 'caption_rank') {
        const sql = metric.valueQuery
          ? `
            SELECT 'Caption Rank' AS kind, 'Caption rank ' || CAST(rank AS TEXT) AS value, COUNT(*) AS hits
            FROM caption_scores
            WHERE rank IS NOT NULL AND CAST(rank AS TEXT) LIKE ?
            GROUP BY value
            ORDER BY rank ASC, hits DESC
            LIMIT 12
          `
          : `
            SELECT 'Caption Rank' AS kind, 'Caption rank ' || CAST(rank AS TEXT) AS value, COUNT(*) AS hits
            FROM caption_scores
            WHERE rank IS NOT NULL
            GROUP BY value
            ORDER BY rank ASC, hits DESC
            LIMIT 12
          `;
        const suggestions = metric.valueQuery
          ? db.prepare(sql).all(`${metric.valueQuery}%`)
          : db.prepare(sql).all();
        return res.json({ suggestions });
      }

      if (metric.key === 'total_score') {
        const sql = metric.valueQuery
          ? `
            SELECT 'Total Score' AS kind, 'Total score ' || printf('%.3f', total_score) AS value, COUNT(*) AS hits
            FROM performances
            WHERE total_score IS NOT NULL AND printf('%.3f', total_score) LIKE ?
            GROUP BY value
            ORDER BY total_score DESC, hits DESC
            LIMIT 12
          `
          : `
            SELECT 'Total Score' AS kind, 'Total score ' || printf('%.3f', total_score) AS value, COUNT(*) AS hits
            FROM performances
            WHERE total_score IS NOT NULL
            GROUP BY value
            ORDER BY total_score DESC, hits DESC
            LIMIT 12
          `;
        const suggestions = metric.valueQuery
          ? db.prepare(sql).all(`${metric.valueQuery}%`)
          : db.prepare(sql).all();
        return res.json({ suggestions });
      }

      if (metric.key === 'overall_rank') {
        const sql = metric.valueQuery
          ? `
            SELECT 'Overall Rank' AS kind, 'Overall rank ' || CAST(rank AS TEXT) AS value, COUNT(*) AS hits
            FROM performances
            WHERE rank IS NOT NULL AND CAST(rank AS TEXT) LIKE ?
            GROUP BY value
            ORDER BY rank ASC, hits DESC
            LIMIT 12
          `
          : `
            SELECT 'Overall Rank' AS kind, 'Overall rank ' || CAST(rank AS TEXT) AS value, COUNT(*) AS hits
            FROM performances
            WHERE rank IS NOT NULL
            GROUP BY value
            ORDER BY rank ASC, hits DESC
            LIMIT 12
          `;
        const suggestions = metric.valueQuery
          ? db.prepare(sql).all(`${metric.valueQuery}%`)
          : db.prepare(sql).all();
        return res.json({ suggestions });
      }
    }

    const buildKeywordConds = (exprSql, params) => {
      const conds = [`${exprSql} IS NOT NULL AND TRIM(${exprSql}) != ''`];
      for (const kw of keywords) {
        conds.push(`LOWER(${exprSql}) LIKE ?`);
        params.push(`%${kw}%`);
      }
      return conds.join(' AND ');
    };

    const tParams = [];
    const tWhere = buildKeywordConds(CLEAN_EVENT_NAME_SQL, tParams);

    const cParams = [];
    const cWhere = buildKeywordConds('co.name', cParams);

    const dParams = [];
    const dWhere = buildKeywordConds('co.division_name', dParams);

    const capParams = [];
    const capWhere = buildKeywordConds('cs.caption_name', capParams);

    const jParams = [];
    const jWhere = `${buildKeywordConds('cs.judge_name', jParams)} AND cs.judge_name != 'Unknown Judge'`;

    const suggestions = db
      .prepare(`
        SELECT kind, value, COUNT(*) AS hits
        FROM (
          SELECT 'Tournament' AS kind, ${CLEAN_EVENT_NAME_SQL} AS value
          FROM competitions comp
          INNER JOIN performances p ON p.competition_slug = comp.slug
          WHERE ${tWhere}

          UNION ALL

          SELECT 'Corps' AS kind, co.name AS value
          FROM corps co
          INNER JOIN performances p ON p.corps_key = co.corps_key
          WHERE ${cWhere}

          UNION ALL

          SELECT 'Division' AS kind, co.division_name AS value
          FROM corps co
          INNER JOIN performances p ON p.corps_key = co.corps_key
          WHERE ${dWhere}

          UNION ALL

          SELECT 'Caption' AS kind, cs.caption_name AS value
          FROM caption_scores cs
          WHERE ${capWhere}

          UNION ALL

          SELECT 'Judge' AS kind, cs.judge_name AS value
          FROM caption_scores cs
          WHERE ${jWhere}
        )
        GROUP BY kind, value
        ORDER BY hits DESC, value ASC
        LIMIT 14
      `)
      .all(...tParams, ...cParams, ...dParams, ...capParams, ...jParams);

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
    const divisionsList = parseListParam(req.query.divisions);
    const tournaments = parseListParam(req.query.tournaments);
    const captions = parseListParam(req.query.captions);
    const judgesList = parseListParam(req.query.judges);
    const searchTerms = parseListParam(req.query.searches);
    const parsedSearchTerms = searchTerms.map((term) => ({
      raw: term,
      metric: parseStrictMetricTerm(term),
      keywords: tokenizeKeywords(term),
    }));

    const { fromSql, whereSql, params, needsCaptionJoin } = buildFacetWhere({
      years,
      corpsList,
      divisionsList,
      tournaments,
      captions,
      judgesList,
      parsedSearchTerms,
      exclude: null,
    });

    const baseFromSql = `${fromSql} ${whereSql}`;
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 100, 1), 1000);
    const requestedPage = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);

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

    const selectSql = needsCaptionJoin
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