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

const CAPTION_SORT_KEYS = new Set([
  'caption_name',
  'judge_name',
  'caption_score',
  'caption_rank',
]);

const RANGE_COLUMNS = {
  total_score: 'p.total_score',
  overall_rank: 'p.rank',
  caption_score: 'cs.score',
  caption_rank: 'cs.rank',
};

const MINOR_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'via', 'with',
]);

const NON_JUDGE_PLACEHOLDERS = new Set([
  'unknown judge',
  'judge missing',
  'missing judge',
  'tbd',
  'n/a',
  'na',
  'none',
  'color guard',
  'visual proficiency',
  'general effect',
  'brass',
  'percussion',
  'music',
  'visual',
]);

const INITIAL_JUDGE_ALIASES = new Map([]);

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function toTitleCase(input) {
  const words = String(input).toLowerCase().split(/\s+/).filter(Boolean);
  return words
    .map((word, idx) => {
      const parts = word.split(/([-'/])/);
      return parts
        .map((part) => {
          if (part === '-' || part === "'" || part === '/') return part;
          if (!part) return '';
          if (/^[a-z]\.$/i.test(part)) return part.toUpperCase();
          const isMinor = idx > 0 && idx < words.length - 1 && MINOR_WORDS.has(part);
          return isMinor ? part : part.charAt(0).toUpperCase() + part.slice(1);
        })
        .join('');
    })
    .join(' ');
}

function normalizeTournamentName(raw) {
  let s = String(raw ?? '')
    .replace(/^['"]+/, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\uFFFD/g, '-')
    .trim();
  if (!s) return '';

  s = s.replace(/\s*(?:[-–—|]\s*)?(?:presented|sponsored|powered)\s+by\s+.+$/i, '').trim();
  s = s.replace(/,\s*The\s+\d{4}\s+DCI\s+Tour\s+Premiere.*$/i, '').trim();
  s = s.replace(/\s+@\s+.+$/i, '').trim();
  s = s.replace(/\bAll\s*-\s*Age\b/gi, 'All-Age');

  s = s
    .replace(/\s+\?\s+/g, ' - ')
    .replace(/\s+-\s+/g, ' - ')
    .replace(/\s*:\s*/g, ': ')
    .replace(/\s+/g, ' ')
    .trim();

  if (s === s.toUpperCase() || s === s.toLowerCase()) {
    s = toTitleCase(s);
  }

  s = s
    .replace(/\bDci\b/g, 'DCI')
    .replace(/\bCrownbeat\b/gi, 'CrownBEAT')
    .replace(/\bCapitol Classic\b/gi, 'Capital Classic')
    .replace(/\bPacific Proscession\b/gi, 'Pacific Procession')
    .replace(/\bShoremen Brass Classic\b/gi, 'Shoreman Brass Classic')
    .replace(/\bAn America Tradition\b/gi, 'An American Tradition')
    .replace(/\bChampionships\b/gi, 'Championship')
    .replace(/\bDCI\s+Atlanta\s+Southeastern\s+Championship\b/gi, 'DCI Southeastern Championship')
    .replace(/\bRiver City Rhapsody - La Crosse WI\b/gi, 'River City Rhapsody - La Crosse')
    .replace(/\bDCI\s+Championship\s*\((Prelims|Semifinals|Finals)\)/gi, 'DCI World Championship $1')
    .replace(/\s*\((Prelims|Semifinals|Finals)\)\s*$/i, ' $1');

  s = s
    .replace(
      /\bDCI\s+(?:World\s+)?Championship\s+Open\s+Class(?:\s+Championship)?\b/gi,
      'DCI Open Class World Championship'
    )
    .replace(/\bDCI\s+All-Age\s+Class\s+Championship\b/gi, 'DCI All-Age World Championship')
    .replace(/\bWorld Class(?=\s+(?:Finals|Semifinals|Prelims)\b)/gi, 'World Championship')
    .replace(/\bWorld Championship\b(?=.*\bWorld Championship\b)/gi, '')
    .replace(/\b(Championship|Finals|Semifinals|Prelims)\s+\1\b/gi, '$1')
    .replace(/^The\s+(?=DCI\b)/i, '')
    .replace(/[,;]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return s;
}

function normalizeJudgeName(raw) {
  let s = String(raw ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';

  const lower = s.toLowerCase();
  if (NON_JUDGE_PLACEHOLDERS.has(lower)) return '';

  if (s === s.toUpperCase() || s === s.toLowerCase()) {
    s = toTitleCase(s);
  }

  const compactKey = s.replace(/\./g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (INITIAL_JUDGE_ALIASES.has(compactKey)) {
    return INITIAL_JUDGE_ALIASES.get(compactKey);
  }

  return s;
}

function isInitialsJudgeName(name) {
  const tokens = String(name).replace(/\./g, ' ').trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return false;
  return tokens.slice(0, -1).every((t) => t.length === 1);
}

function buildCanonicalLookup(rawValues, normalizer, { mergeUnambiguousInitials = false } = {}) {
  const canonicalToRaw = new Map();
  const rawToCanonical = new Map();

  for (const raw of rawValues) {
    if (raw == null) continue;
    const rawStr = String(raw).trim();
    if (!rawStr) continue;
    const canonical = normalizer(rawStr);
    if (!canonical) continue;

    const key = canonical.toLowerCase();
    let chosenCanonical = canonical;
    for (const existing of canonicalToRaw.keys()) {
      if (existing.toLowerCase() === key) {
        chosenCanonical = existing;
        break;
      }
    }

    if (!canonicalToRaw.has(chosenCanonical)) {
      canonicalToRaw.set(chosenCanonical, new Set());
    }
    canonicalToRaw.get(chosenCanonical).add(rawStr);
    rawToCanonical.set(rawStr, chosenCanonical);
  }

  if (mergeUnambiguousInitials) {
    const allNames = [...canonicalToRaw.keys()];
    const fullNames = allNames.filter((n) => !isInitialsJudgeName(n));

    for (const name of allNames) {
      if (!isInitialsJudgeName(name)) continue;
      const parts = name.replace(/\./g, ' ').trim().split(/\s+/);
      const last = parts[parts.length - 1].toLowerCase();
      const firstInitial = parts[0][0].toLowerCase();

      const matches = fullNames.filter((full) => {
        const fullParts = full.replace(/\./g, ' ').trim().split(/\s+/);
        if (fullParts.length < 2) return false;
        return (
          fullParts[fullParts.length - 1].toLowerCase() === last &&
          fullParts[0][0].toLowerCase() === firstInitial
        );
      });

      if (matches.length === 1) {
        const target = matches[0];
        const sourceRawSet = canonicalToRaw.get(name) || new Set();
        const targetRawSet = canonicalToRaw.get(target) || new Set();
        for (const r of sourceRawSet) {
          targetRawSet.add(r);
          rawToCanonical.set(r, target);
        }
        canonicalToRaw.set(target, targetRawSet);
        canonicalToRaw.delete(name);
      }
    }
  }

  return { canonicalToRaw, rawToCanonical };
}

function expandCanonicalValues(selectedValues, lookup) {
  if (!selectedValues.length) return [];
  const expanded = new Set();
  for (const val of selectedValues) {
    expanded.add(val);
    const rawSet = lookup.canonicalToRaw.get(val);
    if (rawSet) {
      for (const raw of rawSet) expanded.add(raw);
    }
    const normalized = val.toLowerCase();
    for (const [canon, rawSet2] of lookup.canonicalToRaw.entries()) {
      if (canon.toLowerCase() === normalized) {
        for (const raw of rawSet2) expanded.add(raw);
      }
    }
  }
  return [...expanded];
}

async function getTournamentLookup(db) {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT ${CLEAN_EVENT_NAME_SQL} AS val FROM competitions comp WHERE ${CLEAN_EVENT_NAME_SQL} IS NOT NULL AND TRIM(${CLEAN_EVENT_NAME_SQL}) != ''`
    )
    .all();
  return buildCanonicalLookup((results || []).map((r) => r.val), normalizeTournamentName);
}

async function getJudgeLookup(db) {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT cs.judge_name AS val FROM caption_scores cs WHERE cs.judge_name IS NOT NULL AND TRIM(cs.judge_name) != ''`
    )
    .all();
  return buildCanonicalLookup((results || []).map((r) => r.val), normalizeJudgeName, {
    mergeUnambiguousInitials: false,
  });
}

function parseListParam(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return [];
  return [...new Set(rawValue.split(',').map((item) => item.trim()).filter(Boolean))];
}

function parseRangesParam(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return [];
  try {
    const parsed = JSON.parse(rawValue);
    if (!Array.isArray(parsed)) return [];
    const valid = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const metric = String(item.metric || '').trim();
      const columnSql = RANGE_COLUMNS[metric];
      if (!columnSql) continue;

      const op = String(item.op || '').trim();
      const isRank = metric === 'overall_rank' || metric === 'caption_rank';
      if (op === 'between') {
        const min = Number(item.min);
        const max = Number(item.max);
        if (!Number.isFinite(min) || !Number.isFinite(max)) continue;
        const lo = Math.min(min, max);
        const hi = Math.max(min, max);
        if (isRank && (lo < 1 || hi >= 100)) continue;
        valid.push({ metric, columnSql, op, min: lo, max: hi });
      } else if (['>=', '<=', '>', '<', '='].includes(op)) {
        const value = Number(item.value);
        if (!Number.isFinite(value)) continue;
        if (isRank) {
          if (op === '=' && (!Number.isInteger(value) || value < 1 || value >= 100)) continue;
          if ((op === '<' || op === '<=') && value < 1) continue;
          if ((op === '>' || op === '>=') && value >= 100) continue;
        }
        valid.push({ metric, columnSql, op, value });
      }
    }
    return valid;
  } catch {
    return [];
  }
}

function tokenizeKeywords(raw) {
  return String(raw ?? '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9.]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function buildInClause(columnSql, values, conditions, params) {
  if (!values.length) return;
  const placeholders = values.map(() => '?').join(', ');
  conditions.push(`${columnSql} IN (${placeholders})`);
  params.push(...values);
}

function appendSearchConditions(searchTerms, conditions, params) {
  for (const rawTerm of searchTerms) {
    const keywords = tokenizeKeywords(rawTerm);
    if (!keywords.length) continue;

    for (const kw of keywords) {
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

function appendRangeConditions(ranges, conditions, params) {
  for (const r of ranges) {
    if (r.op === 'between') {
      conditions.push(`${r.columnSql} BETWEEN ? AND ?`);
      params.push(r.min, r.max);
    } else {
      conditions.push(`${r.columnSql} ${r.op} ?`);
      params.push(r.value);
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
  searchTerms,
  ranges,
  requireCaptionJoin = false,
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

  const activeSearchTerms = exclude === 'searches' ? [] : searchTerms;
  appendSearchConditions(activeSearchTerms, conditions, params);

  const activeRanges = exclude === 'ranges' ? [] : ranges;
  appendRangeConditions(activeRanges, conditions, params);

  const hasCaptionRange = activeRanges.some((r) => r.metric === 'caption_score' || r.metric === 'caption_rank');
  const needsCaptionJoin =
    requireCaptionJoin ||
    (exclude !== 'captions' && captions.length > 0) ||
    (exclude !== 'judges' && judgesList.length > 0) ||
    hasCaptionRange ||
    activeSearchTerms.some((t) => tokenizeKeywords(t).length > 0);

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

async function handleFilters(url, db) {
  const q = url.searchParams;
  const tournamentLookup = await getTournamentLookup(db);
  const judgeLookup = await getJudgeLookup(db);

  const years = parseListParam(q.get('years'));
  const corpsList = parseListParam(q.get('corps'));
  const divisionsList = parseListParam(q.get('divisions'));
  const tournaments = expandCanonicalValues(parseListParam(q.get('tournaments')), tournamentLookup);
  const captions = parseListParam(q.get('captions'));
  const judgesList = expandCanonicalValues(parseListParam(q.get('judges')), judgeLookup);
  const searchTerms = parseListParam(q.get('searches'));
  const ranges = parseRangesParam(q.get('ranges'));

  const queryDim = async (exclude, selectSql, orderBySql) => {
    const { fromSql, whereSql, params } = buildFacetWhere({
      years,
      corpsList,
      divisionsList,
      tournaments,
      captions,
      judgesList,
      searchTerms,
      ranges,
      exclude,
    });
    const { results } = await db
      .prepare(`SELECT DISTINCT ${selectSql} ${fromSql} ${whereSql} ORDER BY ${orderBySql}`)
      .bind(...params)
      .all();
    return (results || []).map((r) => r.val).filter((v) => v != null && String(v).trim() !== '');
  };

  const yearOptions = await queryDim('years', 'comp.season AS val', 'CAST(comp.season AS INTEGER) DESC, comp.season DESC');
  const corpsOptions = await queryDim('corps', 'co.name AS val', 'co.name ASC');
  const divisionOptions = await queryDim('divisions', 'co.division_name AS val', 'co.division_name ASC');

  const rawTournamentVals = await queryDim('tournaments', `${CLEAN_EVENT_NAME_SQL} AS val`, 'val ASC');
  const tournamentOptions = [
    ...new Set(
      rawTournamentVals
        .map((v) => tournamentLookup.rawToCanonical.get(String(v).trim()) || normalizeTournamentName(v))
        .filter(Boolean)
    ),
  ].sort((a, b) => a.localeCompare(b));

  const captionFacet = buildFacetWhere({
    years,
    corpsList,
    divisionsList,
    tournaments,
    captions,
    judgesList,
    searchTerms,
    ranges,
    exclude: 'captions',
  });
  const captionFrom = captionFacet.needsCaptionJoin
    ? captionFacet.fromSql
    : `${captionFacet.fromSql} JOIN caption_scores cs ON cs.performance_id = p.id`;
  const captionRes = await db
    .prepare(`
      SELECT DISTINCT cs.caption_name AS val
      ${captionFrom}
      ${captionFacet.whereSql ? `${captionFacet.whereSql} AND` : 'WHERE'} cs.caption_name IS NOT NULL AND TRIM(cs.caption_name) != ''
      ORDER BY cs.caption_name ASC
    `)
    .bind(...captionFacet.params)
    .all();
  const captionOptions = (captionRes.results || []).map((r) => r.val);

  const judgeFacet = buildFacetWhere({
    years,
    corpsList,
    divisionsList,
    tournaments,
    captions,
    judgesList,
    searchTerms,
    ranges,
    exclude: 'judges',
  });
  const judgeFrom = judgeFacet.needsCaptionJoin
    ? judgeFacet.fromSql
    : `${judgeFacet.fromSql} JOIN caption_scores cs ON cs.performance_id = p.id`;
  const judgeRes = await db
    .prepare(`
      SELECT DISTINCT
        cs.judge_name,
        cs.caption_name,
        COALESCE(NULLIF(TRIM(cs.caption_code), ''), '') AS caption_code
      ${judgeFrom}
      ${judgeFacet.whereSql ? `${judgeFacet.whereSql} AND` : 'WHERE'} cs.judge_name IS NOT NULL
        AND TRIM(cs.judge_name) != ''
        AND LOWER(TRIM(cs.judge_name)) NOT IN ('unknown judge', 'judge missing', 'missing judge', 'color guard')
        AND cs.caption_name IS NOT NULL
        AND TRIM(cs.caption_name) != ''
      ORDER BY cs.judge_name ASC, cs.caption_name ASC
    `)
    .bind(...judgeFacet.params)
    .all();

  const judgeCaptions = {};
  const judgeCaptionSeen = new Map();
  const judgeSet = new Set();

  for (const row of judgeRes.results || []) {
    const canonicalJudge =
      judgeLookup.rawToCanonical.get(String(row.judge_name).trim()) || normalizeJudgeName(row.judge_name);
    if (!canonicalJudge) continue;

    judgeSet.add(canonicalJudge);
    if (!judgeCaptions[canonicalJudge]) {
      judgeCaptions[canonicalJudge] = [];
      judgeCaptionSeen.set(canonicalJudge, new Set());
    }
    const entryKey = `${row.caption_name}::${row.caption_code}`;
    if (!judgeCaptionSeen.get(canonicalJudge).has(entryKey)) {
      judgeCaptionSeen.get(canonicalJudge).add(entryKey);
      judgeCaptions[canonicalJudge].push({ name: row.caption_name, code: row.caption_code });
    }
  }

  return jsonResponse({
    years: yearOptions,
    corps: corpsOptions,
    divisions: divisionOptions,
    tournaments: tournamentOptions,
    captions: captionOptions,
    judges: [...judgeSet].sort((a, b) => a.localeCompare(b)),
    judgeCaptions,
  });
}

async function handleSearchSuggestions(url, db) {
  const q = String(url.searchParams.get('q') || '').trim();
  const keywordsParam = parseListParam(String(url.searchParams.get('keywords') || ''));
  const keywords = keywordsParam.length ? keywordsParam.map((k) => k.toLowerCase()) : tokenizeKeywords(q);

  if (!q && !keywords.length) {
    return jsonResponse({ suggestions: [] });
  }

  const tournamentLookup = await getTournamentLookup(db);
  const judgeLookup = await getJudgeLookup(db);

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
  const jWhere = `${buildKeywordConds('cs.judge_name', jParams)} AND LOWER(TRIM(cs.judge_name)) NOT IN ('unknown judge', 'judge missing', 'missing judge', 'color guard')`;

  const { results: rawSuggestions } = await db
    .prepare(`
      SELECT kind, value, COUNT(*) AS hits, MAX(event_date) AS latest_date
      FROM (
        SELECT 'Tournament' AS kind, ${CLEAN_EVENT_NAME_SQL} AS value, comp.date AS event_date
        FROM competitions comp
        INNER JOIN performances p ON p.competition_slug = comp.slug
        WHERE ${tWhere}

        UNION ALL

        SELECT 'Corps' AS kind, co.name AS value, NULL AS event_date
        FROM corps co
        INNER JOIN performances p ON p.corps_key = co.corps_key
        WHERE ${cWhere}

        UNION ALL

        SELECT 'Division' AS kind, co.division_name AS value, NULL AS event_date
        FROM corps co
        INNER JOIN performances p ON p.corps_key = co.corps_key
        WHERE ${dWhere}

        UNION ALL

        SELECT 'Caption' AS kind, cs.caption_name AS value, NULL AS event_date
        FROM caption_scores cs
        WHERE ${capWhere}

        UNION ALL

        SELECT 'Judge' AS kind, cs.judge_name AS value, NULL AS event_date
        FROM caption_scores cs
        WHERE ${jWhere}
      )
      GROUP BY kind, value
      ORDER BY latest_date DESC, hits DESC, value ASC
      LIMIT 250
    `)
    .bind(...tParams, ...cParams, ...dParams, ...capParams, ...jParams)
    .all();

  const merged = new Map();
  for (const row of rawSuggestions || []) {
    let value = row.value;
    if (row.kind === 'Tournament') {
      value = tournamentLookup.rawToCanonical.get(String(value).trim()) || normalizeTournamentName(value);
    } else if (row.kind === 'Judge') {
      value = judgeLookup.rawToCanonical.get(String(value).trim()) || normalizeJudgeName(value);
    }
    if (!value) continue;

    const key = `${row.kind}::${value.replace(/\s+/g, ' ').trim().toLowerCase()}`;
    const prev = merged.get(key);
    if (prev) {
      prev.hits += row.hits;
      if (row.latest_date && (!prev.latest_date || row.latest_date > prev.latest_date)) {
        prev.latest_date = row.latest_date;
      }
    } else {
      merged.set(key, {
        kind: row.kind,
        value,
        hits: row.hits,
        latest_date: row.latest_date || null,
      });
    }
  }

  const suggestions = [...merged.values()]
    .sort((a, b) => {
      if (a.kind === 'Tournament' && b.kind === 'Tournament') {
        const dateCmp = String(b.latest_date || '').localeCompare(String(a.latest_date || ''));
        if (dateCmp !== 0) return dateCmp;
      }
      return b.hits - a.hits || a.value.localeCompare(b.value);
    })
    .slice(0, 14);

  return jsonResponse({ suggestions });
}

async function handleScores(url, db) {
  const q = url.searchParams;
  const tournamentLookup = await getTournamentLookup(db);
  const judgeLookup = await getJudgeLookup(db);

  const years = parseListParam(q.get('years'));
  const corpsList = parseListParam(q.get('corps'));
  const divisionsList = parseListParam(q.get('divisions'));
  const tournaments = expandCanonicalValues(parseListParam(q.get('tournaments')), tournamentLookup);
  const captions = parseListParam(q.get('captions'));
  const judgesList = expandCanonicalValues(parseListParam(q.get('judges')), judgeLookup);
  const searchTerms = parseListParam(q.get('searches'));
  const ranges = parseRangesParam(q.get('ranges'));

  const requestedSortKey = String(q.get('sortBy') || 'year');
  const sortKey = SORT_COLUMNS[requestedSortKey] ? requestedSortKey : 'year';
  const requireCaptionJoin = CAPTION_SORT_KEYS.has(sortKey);

  const { fromSql, whereSql, params, needsCaptionJoin } = buildFacetWhere({
    years,
    corpsList,
    divisionsList,
    tournaments,
    captions,
    judgesList,
    searchTerms,
    ranges,
    requireCaptionJoin,
    exclude: null,
  });

  const baseFromSql = `${fromSql} ${whereSql}`;
  const limit = Math.min(Math.max(Number.parseInt(q.get('limit') || '100', 10) || 100, 1), 1000);
  const requestedPage = Math.max(Number.parseInt(q.get('page') || '1', 10) || 1, 1);

  const countRow = await db
    .prepare(`SELECT COUNT(*) AS total ${baseFromSql}`)
    .bind(...params)
    .first();
  const total = countRow ? Number(countRow.total || 0) : 0;
  const totalPages = Math.max(Math.ceil(total / limit), 1);
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * limit;

  const sortExpr = SORT_COLUMNS[sortKey];
  const sortDir = String(q.get('sortDir') || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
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

  const { results: rawRows } = await db
    .prepare(selectSql)
    .bind(...params, limit, offset)
    .all();

  const rows = (rawRows || []).map((r) => ({
    ...r,
    tournament:
      tournamentLookup.rawToCanonical.get(String(r.tournament ?? '').trim()) ||
      normalizeTournamentName(r.tournament),
    judge_name: r.judge_name
      ? judgeLookup.rawToCanonical.get(String(r.judge_name).trim()) || normalizeJudgeName(r.judge_name)
      : r.judge_name,
  }));

  return jsonResponse({
    count: rows.length,
    total,
    page,
    limit,
    totalPages,
    rows,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/favicon.ico') {
      return new Response(null, { status: 204 });
    }

    try {
      if (url.pathname === '/api/filters') {
        return await handleFilters(url, env.DB);
      }
      if (url.pathname === '/api/search-suggestions') {
        return await handleSearchSuggestions(url, env.DB);
      }
      if (url.pathname === '/api/scores') {
        return await handleScores(url, env.DB);
      }
    } catch (err) {
      console.error('Worker API error:', err);
      return jsonResponse({ error: 'Database query failed' }, 500);
    }

    return env.ASSETS.fetch(request);
  },
};