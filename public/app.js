const DIMENSIONS = [
  { key: 'years', label: 'Years' },
  { key: 'divisions', label: 'Divisions' },
  { key: 'corps', label: 'Corps' },
  { key: 'tournaments', label: 'Tournaments' },
  { key: 'captions', label: 'Captions' },
  { key: 'judges', label: 'Judges' },
];

const DIVISION_RANKS = new Map([
  ['world class', 0],
  ['open class', 1],
  ['international class', 2],
  ['all age class', 3],
  ['all-age - open class', 4],
  ['all-age - a class', 5],
]);

const CAPTION_RANKS = new Map([
  ['general effect 1', 0],
  ['general effect 2', 1],
  ['visual proficiency', 2],
  ['visual - analysis', 3],
  ['color guard', 4],
  ['music - brass', 5],
  ['music - analysis', 6],
  ['music - percussion', 7],
]);

const SUGGESTION_KIND_TO_DIMENSION = {
  Tournament: 'tournaments',
  Corps: 'corps',
  Division: 'divisions',
  Caption: 'captions',
  Judge: 'judges',
};

const RANGE_METRICS = {
  total_score: { label: 'Total Score', decimals: 3 },
  overall_rank: { label: 'Overall Rank', decimals: 0 },
  caption_score: { label: 'Caption Score', decimals: 3 },
  caption_rank: { label: 'Caption Rank', decimals: 0 },
};

const RANGE_ALIASES = new Map([
  ['total', 'total_score'],
  ['total score', 'total_score'],
  ['total_score', 'total_score'],
  ['total-score', 'total_score'],
  ['totalscore', 'total_score'],
  ['score', 'total_score'],
  ['rank', 'overall_rank'],
  ['overall', 'overall_rank'],
  ['overall rank', 'overall_rank'],
  ['overall_rank', 'overall_rank'],
  ['overall-rank', 'overall_rank'],
  ['overallrank', 'overall_rank'],
  ['caption', 'caption_score'],
  ['caption score', 'caption_score'],
  ['caption_score', 'caption_score'],
  ['caption-score', 'caption_score'],
  ['captionscore', 'caption_score'],
  ['caption rank', 'caption_rank'],
  ['caption_rank', 'caption_rank'],
  ['caption-rank', 'caption_rank'],
  ['captionrank', 'caption_rank'],
]);

const COLUMNS_OVERALL = [
  { key: 'year', label: 'Year', width: '64px' },
  { key: 'date', label: 'Date', width: '98px' },
  { key: 'tournament', label: 'Tournament', width: '34%' },
  { key: 'corps_name', label: 'Corps', width: '22%' },
  { key: 'division_name', label: 'Division', width: '16%' },
  { key: 'total_score', label: 'Total Score', numericClass: true, width: '112px' },
  { key: 'overall_rank', label: 'Rank', numericClass: true, width: '72px' },
];

const COLUMNS_CAPTION = [
  { key: 'year', label: 'Year', width: '62px' },
  { key: 'date', label: 'Date', width: '98px' },
  { key: 'tournament', label: 'Tournament', width: '22%' },
  { key: 'corps_name', label: 'Corps', width: '15%' },
  { key: 'caption_name', label: 'Caption', width: '14%' },
  { key: 'judge_name', label: 'Judge', width: '13%' },
  { key: 'caption_score', label: 'Caption Score', numericClass: true, width: '126px' },
  { key: 'caption_rank', label: 'Caption Rank', numericClass: true, width: '122px' },
  { key: 'total_score', label: 'Total Score', numericClass: true, width: '112px' },
  { key: 'overall_rank', label: 'Overall Rank', numericClass: true, width: '122px' },
];

const STORAGE_KEY = 'dci_scores_explorer_session_v1';
const LIMIT_STORAGE_KEY = 'dci_scores_explorer_limit_v1';

const state = {
  options: {
    years: [],
    divisions: [],
    corps: [],
    tournaments: [],
    captions: [],
    judges: [],
    judgeCaptions: {},
  },
  selected: {
    years: new Set(),
    divisions: new Set(),
    corps: new Set(),
    tournaments: new Set(),
    captions: new Set(),
    judges: new Set(),
    searches: new Set(),
    ranges: new Map(), // key -> { key, metric, op, value?, min?, max?, label }
  },
  search: {
    years: '',
    divisions: '',
    corps: '',
    tournaments: '',
    captions: '',
    judges: '',
  },
  judgeGroupMode: 'caption',
  judgeFocusCaption: '',
  limit: 100,
  page: 1,
  total: 0,
  totalPages: 1,
  rows: [],
  showCaptionColumns: false,
  sort: { key: 'year', dir: 'desc' },
};

const containerEl = document.querySelector('.container');
const filterBarEl = document.getElementById('filterBar');
const activePillsEl = document.getElementById('activePills');
const statusTextEl = document.getElementById('statusText');
const limitSelectEl = document.getElementById('limitSelect');
const clearAllBtnEl = document.getElementById('clearAllBtn');
const tableHeadEl = document.getElementById('tableHead');
const tableBodyEl = document.getElementById('tableBody');
const captionPopoverEl = document.getElementById('captionPopover');

const searchFormEl = document.getElementById('searchForm');
const globalSearchInputEl = document.getElementById('globalSearchInput');
const clearSearchBtnEl = document.getElementById('clearSearchBtn');
const searchDropdownEl = document.getElementById('searchDropdown');

const pageRangeTextEls = [...document.querySelectorAll('.page-range-text')];
const pageInfoTextEls = [...document.querySelectorAll('.page-info-text')];
const firstPageBtnEls = [...document.querySelectorAll('.first-page-btn')];
const prevPageBtnEls = [...document.querySelectorAll('.prev-page-btn')];
const nextPageBtnEls = [...document.querySelectorAll('.next-page-btn')];
const lastPageBtnEls = [...document.querySelectorAll('.last-page-btn')];

let suggestionTimer = null;
let suggestionRequestSeq = 0;
let suggestionAbortController = null;
let lastRenderedSuggestionHtml = '';
let judgeResizeObserver = null;
let judgeFitRaf = null;
let tableTooltipRaf = null;

function saveLimitPreference() {
  try {
    localStorage.setItem(LIMIT_STORAGE_KEY, String(state.limit));
  } catch (err) {
    console.warn('Failed to save limit preference:', err);
  }
}

function loadLimitPreference() {
  try {
    const raw = localStorage.getItem(LIMIT_STORAGE_KEY);
    const parsed = Number.parseInt(raw || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch (err) {
    console.warn('Failed to load limit preference:', err);
    return null;
  }
}

function saveSessionState() {
  try {
    const payload = {
      selected: {
        years: [...state.selected.years],
        divisions: [...state.selected.divisions],
        corps: [...state.selected.corps],
        tournaments: [...state.selected.tournaments],
        captions: [...state.selected.captions],
        judges: [...state.selected.judges],
        searches: [...state.selected.searches],
        ranges: [...state.selected.ranges.values()],
      },
      judgeGroupMode: state.judgeGroupMode,
      judgeFocusCaption: state.judgeFocusCaption,
      limit: state.limit,
      page: state.page,
      sort: state.sort,
    };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('Failed to save session state:', err);
  }
}

function restoreSessionState() {
  const savedLimit = loadLimitPreference();
  if (savedLimit) {
    state.limit = savedLimit;
    limitSelectEl.value = String(state.limit);
  }

  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return;

    for (const key of ['years', 'divisions', 'corps', 'tournaments', 'captions', 'judges', 'searches']) {
      if (Array.isArray(saved.selected?.[key])) {
        state.selected[key] = new Set(saved.selected[key].map(String));
      }
    }

    state.selected.ranges = new Map();
    if (Array.isArray(saved.selected?.ranges)) {
      for (const r of saved.selected.ranges) {
        if (r && r.key && RANGE_METRICS[r.metric] && isValidRangeBounds(r.metric, r)) {
          state.selected.ranges.set(r.key, r);
        }
      }
    }

    if (saved.judgeGroupMode === 'caption' || saved.judgeGroupMode === 'alpha') {
      state.judgeGroupMode = saved.judgeGroupMode;
    }
    if (typeof saved.judgeFocusCaption === 'string') {
      state.judgeFocusCaption = saved.judgeFocusCaption;
    }
    if (!savedLimit && Number.isFinite(Number(saved.limit)) && Number(saved.limit) > 0) {
      state.limit = Number(saved.limit);
      limitSelectEl.value = String(state.limit);
    }
    if (Number.isFinite(Number(saved.page)) && Number(saved.page) >= 1) {
      state.page = Number(saved.page);
    }
    if (saved.sort?.key && (saved.sort?.dir === 'asc' || saved.sort?.dir === 'desc')) {
      state.sort = { key: saved.sort.key, dir: saved.sort.dir };
    }
  } catch (err) {
    console.warn('Failed to restore session state:', err);
  }
}

function compareByRankMap(rankMap, a, b) {
  const rankA = rankMap.get(String(a).trim().toLowerCase()) ?? Number.POSITIVE_INFINITY;
  const rankB = rankMap.get(String(b).trim().toLowerCase()) ?? Number.POSITIVE_INFINITY;
  if (rankA !== rankB) return rankA - rankB;
  return String(a).localeCompare(String(b));
}

function compareDivisions(a, b) {
  return compareByRankMap(DIVISION_RANKS, a, b);
}

function compareCaptions(a, b) {
  return compareByRankMap(CAPTION_RANKS, a, b);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function tokenizeKeywords(raw) {
  return String(raw ?? '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9.]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function matchesAllKeywords(haystack, keywords) {
  if (!keywords.length) return true;
  const text = String(haystack ?? '').toLowerCase();
  return keywords.every((kw) => text.includes(kw));
}

function formatDate(rawDate) {
  return rawDate ? String(rawDate).slice(0, 10) : '—';
}

function formatScore(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  return Number(val).toFixed(3);
}

function formatMetricNumber(metric, num) {
  const meta = RANGE_METRICS[metric];
  if (!meta) return String(num);
  return meta.decimals ? Number(num).toFixed(meta.decimals) : String(Math.round(Number(num)));
}

function isValidRangeBounds(metric, parsed) {
  if (metric === 'overall_rank' || metric === 'caption_rank') {
    if (parsed.op === 'between') {
      return parsed.min >= 1 && parsed.max < 100;
    }
    if (parsed.op === '=') {
      return Number.isInteger(parsed.value) && parsed.value >= 1 && parsed.value < 100;
    }
    if (parsed.op === '<' || parsed.op === '<=') {
      return parsed.value >= 1;
    }
    if (parsed.op === '>' || parsed.op === '>=') {
      return parsed.value < 100;
    }
  }
  return true;
}

function parseRangeQuery(rawInput) {
  const trimmed = String(rawInput ?? '').trim();
  if (!trimmed) return null;

  const match = trimmed.match(
    /^(total[\s_-]*score|overall[\s_-]*rank|caption[\s_-]*score|caption[\s_-]*rank|total|score|rank|overall|caption)\s*(?:(>=|<=|>|<|=|:)\s*)?(-?\d+(?:\.\d+)?)(?:\s*(?:\.\.|-|to)\s*(-?\d+(?:\.\d+)?))?$/i
  );
  if (!match) return null;

  const rawMetric = match[1].toLowerCase().replace(/\s+/g, ' ').trim();
  const metric = RANGE_ALIASES.get(rawMetric);
  if (!metric) return null;

  const meta = RANGE_METRICS[metric];
  const rawOp = match[2] || ':';
  const n1 = Number(match[3]);
  const n2 = match[4] !== undefined ? Number(match[4]) : null;
  if (!Number.isFinite(n1)) return null;

  const result =
    n2 !== null && Number.isFinite(n2)
      ? (() => {
          const min = Math.min(n1, n2);
          const max = Math.max(n1, n2);
          return {
            key: `${metric}:between:${min}:${max}`,
            metric,
            op: 'between',
            min,
            max,
            label: `${meta.label} ${formatMetricNumber(metric, min)}–${formatMetricNumber(metric, max)}`,
          };
        })()
      : (() => {
          const op = rawOp === ':' ? '>=' : rawOp;
          return {
            key: `${metric}:${op}:${n1}`,
            metric,
            op,
            value: n1,
            label: `${meta.label} ${op} ${formatMetricNumber(metric, n1)}`,
          };
        })();

  return isValidRangeBounds(metric, result) ? result : null;
}

function getActiveColumns() {
  return state.showCaptionColumns ? COLUMNS_CAPTION : COLUMNS_OVERALL;
}

function getJudgeEntries(judgeName) {
  const map = state.options.judgeCaptions || {};
  return map[judgeName] ?? map[String(judgeName || '').trim()] ?? [];
}

function hideCaptionPopover() {
  if (!captionPopoverEl) return;
  captionPopoverEl.classList.remove('open');
  captionPopoverEl.setAttribute('aria-hidden', 'true');
}

function positionCaptionPopover(anchorEl) {
  if (!captionPopoverEl || !anchorEl) return;
  const rect = anchorEl.getBoundingClientRect();
  const popRect = captionPopoverEl.getBoundingClientRect();
  const margin = 8;
  const gap = 6;

  const left = Math.min(
    Math.max(margin, rect.right - popRect.width),
    window.innerWidth - margin - popRect.width
  );
  let top = rect.top - popRect.height - gap;
  if (top < margin) top = rect.bottom + gap;
  if (top + popRect.height > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - margin - popRect.height);
  }

  captionPopoverEl.style.left = `${Math.round(left)}px`;
  captionPopoverEl.style.top = `${Math.round(top)}px`;
}

function showCaptionPopover(anchorEl) {
  if (!captionPopoverEl || !anchorEl) return;
  const entries = getJudgeEntries(anchorEl.dataset.judgeName || '');
  if (!entries.length) {
    hideCaptionPopover();
    return;
  }

  const itemsHtml = entries
    .map((entry) => {
      const codeHtml =
        entry.code && entry.code !== entry.name
          ? `<span class="caption-popover-code">${escapeHtml(entry.code)}</span>`
          : '';
      return `<div class="caption-popover-item">${codeHtml}<span>${escapeHtml(entry.name)}</span></div>`;
    })
    .join('');

  captionPopoverEl.innerHTML = `<div class="caption-popover-title">Captions</div><div class="caption-popover-list">${itemsHtml}</div>`;
  captionPopoverEl.classList.add('open');
  captionPopoverEl.setAttribute('aria-hidden', 'false');
  positionCaptionPopover(anchorEl);
}

function syncJudgeNameTooltips(listEl) {
  listEl.querySelectorAll('.dropdown-item').forEach((labelEl) => {
    const nameEl = labelEl.querySelector('.judge-name');
    if (!nameEl) return;
    const fullName = nameEl.dataset.judgeName || '';
    if (fullName && nameEl.scrollWidth > nameEl.clientWidth + 1) {
      nameEl.title = fullName;
    } else {
      nameEl.removeAttribute('title');
    }
  });
}

function syncTableCellTooltips() {
  tableBodyEl?.querySelectorAll('td').forEach((td) => {
    const inner = td.querySelector('span');
    const target = inner || td;
    const text = (target.textContent || '').trim();
    const isTruncated =
      target.scrollWidth > target.clientWidth + 1 ||
      td.scrollWidth > td.clientWidth + 1 ||
      target.scrollHeight > target.clientHeight + 1;

    if (isTruncated && text && text !== '—') {
      td.title = text;
    } else {
      td.removeAttribute('title');
    }
  });
}

function fitJudgeTagsInRow(labelEl) {
  const nameEl = labelEl.querySelector('.judge-name');
  const tagsEl = labelEl.querySelector('.judge-caption-tags');
  if (!nameEl || !tagsEl) return;

  const entries = getJudgeEntries(tagsEl.dataset.judgeName || '');
  if (!entries.length) {
    tagsEl.innerHTML = '';
    nameEl.style.maxWidth = '';
    return;
  }

  const labels = entries.map((e) => e.code || e.name);
  const checkbox = labelEl.querySelector('input[type="checkbox"]');
  const checkboxWidth = checkbox ? checkbox.getBoundingClientRect().width : 14;
  const styles = getComputedStyle(labelEl);
  const padX = (Number.parseFloat(styles.paddingLeft) || 0) + (Number.parseFloat(styles.paddingRight) || 0);
  const gap = Number.parseFloat(styles.columnGap || styles.gap) || 7;
  const available = labelEl.clientWidth - padX - checkboxWidth - gap;
  if (available <= 0) return;

  const renderChips = (chips) => {
    tagsEl.innerHTML = chips.map((t) => `<span class="judge-tag">${escapeHtml(t)}</span>`).join('');
  };

  nameEl.style.maxWidth = '';
  renderChips(labels);

  const prev = { flex: nameEl.style.flex, overflow: nameEl.style.overflow, textOverflow: nameEl.style.textOverflow };
  nameEl.style.flex = '0 0 auto';
  nameEl.style.overflow = 'visible';
  nameEl.style.textOverflow = 'clip';
  const nameNaturalWidth = nameEl.getBoundingClientRect().width;
  Object.assign(nameEl.style, prev);

  const minNameWidth = Math.min(nameNaturalWidth, 72);

  for (let visibleCount = labels.length; visibleCount >= 0; visibleCount -= 1) {
    const hiddenCount = labels.length - visibleCount;
    const chips = hiddenCount === 0 ? labels : [...labels.slice(0, visibleCount), `+${hiddenCount}`];
    renderChips(chips);

    const tagsWidth = tagsEl.getBoundingClientRect().width;
    const tagsGap = chips.length ? gap : 0;

    if (nameNaturalWidth + tagsGap + tagsWidth <= available + 1) {
      nameEl.style.maxWidth = '';
      return;
    }
    if (hiddenCount > 0 && minNameWidth + tagsGap + tagsWidth <= available + 1) {
      nameEl.style.maxWidth = `${Math.floor(available - tagsGap - tagsWidth)}px`;
      return;
    }
  }

  renderChips([`+${labels.length}`]);
  const tagsWidth = tagsEl.getBoundingClientRect().width;
  const maxName = available - gap - tagsWidth;
  if (maxName >= 36) {
    nameEl.style.maxWidth = `${Math.floor(maxName)}px`;
  } else {
    tagsEl.innerHTML = '';
    nameEl.style.maxWidth = '';
  }
}

function scheduleJudgeTagFit(listEl) {
  if (!listEl) return;
  cancelAnimationFrame(judgeFitRaf);
  judgeFitRaf = requestAnimationFrame(() => {
    listEl.querySelectorAll('.dropdown-item').forEach(fitJudgeTagsInRow);
    syncJudgeNameTooltips(listEl);
  });
}

function updatePaginationUI() {
  const start = state.total === 0 ? 0 : (state.page - 1) * state.limit + 1;
  const end = state.total === 0 ? 0 : Math.min(state.page * state.limit, state.total);
  const rangeText =
    state.total === 0
      ? 'Showing 0 results'
      : `Showing ${start.toLocaleString()}–${end.toLocaleString()} of ${state.total.toLocaleString()}`;
  const infoText = `Page ${state.page} of ${state.totalPages}`;

  pageRangeTextEls.forEach((el) => { el.textContent = rangeText; });
  pageInfoTextEls.forEach((el) => { el.textContent = infoText; });

  const atFirst = state.page <= 1;
  const atLast = state.page >= state.totalPages;
  firstPageBtnEls.forEach((b) => { b.disabled = atFirst; });
  prevPageBtnEls.forEach((b) => { b.disabled = atFirst; });
  nextPageBtnEls.forEach((b) => { b.disabled = atLast; });
  lastPageBtnEls.forEach((b) => { b.disabled = atLast; });
}

function goToPage(nextPage) {
  const clamped = Math.min(Math.max(nextPage, 1), state.totalPages);
  if (clamped === state.page) return;
  state.page = clamped;
  saveSessionState();
  fetchScores();
}

function closeSearchDropdown() {
  lastRenderedSuggestionHtml = '';
  searchDropdownEl.classList.remove('open');
}

function openSearchHelpDropdown() {
  const html = `
    <div class="dropdown-empty">
      Search corps, tournaments, captions, or judges — or enter a range like <code>total&gt;=95</code>, <code>totalscore=90</code>, <code>rank&lt;=3</code>, or <code>caption-score:18..19.5</code>.
    </div>
  `;
  if (html !== lastRenderedSuggestionHtml) {
    lastRenderedSuggestionHtml = html;
    searchDropdownEl.innerHTML = html;
  }
  searchDropdownEl.classList.add('open');
}

function refreshDataAndFilters() {
  saveSessionState();
  return Promise.allSettled([fetchFilters(), fetchScores()]);
}

function isSearchSuggestionActive(kind, rawValue) {
  const val = String(rawValue || '').trim();
  if (!val) return false;

  if (kind === 'Range') {
    const parsed = parseRangeQuery(val);
    return parsed ? state.selected.ranges.has(parsed.key) : false;
  }

  const dim = SUGGESTION_KIND_TO_DIMENSION[kind];
  const bucket = dim ? state.selected[dim] : state.selected.searches;
  const lower = val.toLowerCase();
  for (const item of bucket) {
    if (String(item).trim().toLowerCase() === lower) return true;
  }
  return false;
}

function addSearchFilter(rawTerm) {
  const term = String(rawTerm || '').trim();
  if (!term) return;

  const parsedRange = parseRangeQuery(term);
  if (parsedRange) {
    if (state.selected.ranges.has(parsedRange.key)) return;
    state.selected.ranges.set(parsedRange.key, parsedRange);
  } else {
    if (isSearchSuggestionActive('Search', term)) return;
    state.selected.searches.add(term);
  }

  state.page = 1;
  suggestionRequestSeq += 1;
  suggestionAbortController?.abort();
  clearTimeout(suggestionTimer);

  renderActivePills();
  refreshDataAndFilters();

  const localMatches = buildLocalSuggestions(term);
  renderSearchSuggestions(localMatches, term);
  fetchSearchSuggestions(term);
}

function selectSearchSuggestion(kind, rawValue) {
  const value = String(rawValue || '').trim();
  if (!value) return;
  if (isSearchSuggestionActive(kind, value)) return;

  state.page = 1;

  if (kind === 'Range') {
    const parsedRange = parseRangeQuery(value);
    if (!parsedRange) return;
    state.selected.ranges.set(parsedRange.key, parsedRange);
  } else {
    const dim = SUGGESTION_KIND_TO_DIMENSION[kind];
    if (!dim) {
      state.selected.searches.add(value);
    } else {
      state.selected[dim].add(value);
      updateBadge(dim);
      const dimDropdown = filterBarEl.querySelector(`.dropdown[data-dimension="${dim}"]`);
      if (dimDropdown?.classList.contains('open')) {
        renderDropdownList(dim);
      }
    }
  }

  suggestionRequestSeq += 1;
  suggestionAbortController?.abort();
  clearTimeout(suggestionTimer);

  renderActivePills();
  refreshDataAndFilters();

  const currentQuery = globalSearchInputEl.value.trim();
  if (currentQuery) {
    const localMatches = buildLocalSuggestions(currentQuery);
    renderSearchSuggestions(localMatches, currentQuery);
    fetchSearchSuggestions(currentQuery);
  } else {
    openSearchHelpDropdown();
  }
}

function buildLocalSuggestions(rawQuery) {
  const parsedRange = parseRangeQuery(rawQuery);
  if (parsedRange) {
    return [{ value: rawQuery.trim(), label: parsedRange.label, kind: 'Range' }];
  }

  const keywords = tokenizeKeywords(rawQuery);
  if (!keywords.length) return [];

  const results = [];
  const seen = new Set();

  const pushSuggestion = (value, kind) => {
    const clean = String(value || '').trim();
    if (!clean) return;
    const key = `${kind}::${clean.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push({ value: clean, kind });
  };

  const dimPools = [
    { list: state.options.tournaments, kind: 'Tournament' },
    { list: state.options.corps, kind: 'Corps' },
    { list: state.options.divisions, kind: 'Division' },
    { list: state.options.captions, kind: 'Caption' },
    { list: state.options.judges, kind: 'Judge' },
  ];

  for (const { list, kind } of dimPools) {
    for (const item of list) {
      if (matchesAllKeywords(item, keywords)) pushSuggestion(item, kind);
    }
  }

  return results.slice(0, 14);
}

function renderSearchSuggestions(suggestions, rawQuery = '') {
  const q = String(rawQuery || globalSearchInputEl.value || '').trim();
  const parsedRange = parseRangeQuery(q);
  const rows = [...suggestions];

  if (q && !parsedRange) {
    const searchActive = isSearchSuggestionActive('Search', q);
    rows.push({
      value: q,
      kind: 'Search',
      subtle: true,
      active: searchActive,
    });
  }

  const html = rows.length
    ? rows
        .map((item) => {
          const active = item.active ?? isSearchSuggestionActive(item.kind, item.value);
          const displayText = item.label || (item.kind === 'Search' ? `Search "${item.value}"` : item.value);
          const kindHtml = item.subtle ? '' : `<span class="search-kind">${escapeHtml(item.kind)}</span>`;
          const classes = [
            'search-suggestion',
            active && 'is-active',
            item.subtle && 'is-subtle',
          ]
            .filter(Boolean)
            .join(' ');
          return `
            <button
              type="button"
              class="${classes}"
              aria-disabled="${active ? 'true' : 'false'}"
              data-kind="${escapeHtml(item.kind)}"
              data-value="${escapeHtml(item.value)}"
            >
              <span>${escapeHtml(displayText)}</span>
              ${kindHtml}
            </button>
          `;
        })
        .join('')
    : `<div class="dropdown-empty">No matching items</div>`;

  if (html !== lastRenderedSuggestionHtml) {
    const prevScrollTop = searchDropdownEl.scrollTop;
    lastRenderedSuggestionHtml = html;
    searchDropdownEl.innerHTML = html;

    searchDropdownEl.querySelectorAll('.search-suggestion').forEach((btn) => {
      btn.addEventListener('click', () =>
        selectSearchSuggestion(btn.dataset.kind || '', btn.dataset.value || '')
      );
    });
    searchDropdownEl.scrollTop = prevScrollTop;
  }

  searchDropdownEl.classList.add('open');
}

async function fetchSearchSuggestions(rawQuery) {
  const q = rawQuery.trim();
  if (!q) {
    openSearchHelpDropdown();
    return;
  }

  const parsedRange = parseRangeQuery(q);
  if (parsedRange) {
    renderSearchSuggestions([{ value: q, label: parsedRange.label, kind: 'Range' }], q);
    return;
  }

  const seq = ++suggestionRequestSeq;
  suggestionAbortController?.abort();
  const controller = new AbortController();
  suggestionAbortController = controller;

  const localMatches = buildLocalSuggestions(q);
  renderSearchSuggestions(localMatches, q);

  try {
    const keywords = tokenizeKeywords(q);
    const res = await fetch(
      `/api/search-suggestions?q=${encodeURIComponent(q)}&keywords=${encodeURIComponent(keywords.join(','))}`,
      { signal: controller.signal }
    );
    if (!res.ok) return;
    const data = await res.json();
    if (seq !== suggestionRequestSeq) return;
    if (globalSearchInputEl.value.trim() !== q) return;

    const apiSuggestions = (Array.isArray(data.suggestions) ? data.suggestions : []).filter((item) =>
      matchesAllKeywords(`${item.kind} ${item.value}`, keywords)
    );

    const merged = [];
    const seen = new Set();

    for (const item of apiSuggestions) {
      const key = `${item.kind}::${String(item.value).toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }

    for (const item of localMatches) {
      const key = `${item.kind}::${String(item.value).toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }

    renderSearchSuggestions(merged.slice(0, 14), q);
  } catch (err) {
    if (err?.name === 'AbortError' || seq !== suggestionRequestSeq) return;
    console.error('Failed to fetch suggestions:', err);
    renderSearchSuggestions(localMatches, q);
  }
}

function scheduleSearchSuggestions(rawQuery) {
  clearTimeout(suggestionTimer);
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) {
    openSearchHelpDropdown();
    return;
  }
  suggestionTimer = setTimeout(() => fetchSearchSuggestions(trimmed), 100);
}

function syncJudgeSubbar() {
  const hintEl = document.getElementById('judgeModeHint');
  const resetEl = document.getElementById('judgeFocusReset');
  if (!hintEl) return;

  if (state.judgeGroupMode !== 'caption') {
    hintEl.textContent = 'Alphabetical list';
    if (resetEl) resetEl.hidden = true;
    return;
  }

  if (state.search.judges) {
    hintEl.textContent = `Matching "${state.search.judges}"`;
    if (resetEl) resetEl.hidden = !state.judgeFocusCaption;
    return;
  }

  if (state.judgeFocusCaption) {
    hintEl.textContent = `Showing ${state.judgeFocusCaption === '__OTHER__' ? 'Other' : state.judgeFocusCaption}`;
    if (resetEl) resetEl.hidden = false;
  } else {
    hintEl.textContent = 'Click or search a caption to isolate';
    if (resetEl) resetEl.hidden = true;
  }
}

function buildDropdowns() {
  filterBarEl.innerHTML = DIMENSIONS.map(({ key, label }) => `
    <div class="dropdown" data-dimension="${key}">
      <button type="button" class="dropdown-btn" aria-expanded="false">
        <span>${label}</span>
        <span class="badge empty" data-badge="${key}">0</span>
      </button>
      <div class="dropdown-panel">
        <div class="dropdown-search-wrap">
          <div class="dropdown-search-box">
            <input type="search" class="dropdown-search" placeholder="Filter ${label.toLowerCase()}..." data-search="${key}" />
            <button type="button" class="dropdown-search-clear" data-search-clear="${key}" aria-label="Clear ${label.toLowerCase()} search" title="Clear search">&times;</button>
          </div>
          <button type="button" class="dropdown-clear-one" data-clear-one="${key}">Clear</button>
        </div>
        ${
          key === 'judges'
            ? `
              <div class="dropdown-subbar">
                <div class="dropdown-subbar-left">
                  <span id="judgeModeHint">Click or search a caption to isolate</span>
                  <button type="button" class="judge-focus-reset" id="judgeFocusReset" hidden>Show all</button>
                </div>
                <button type="button" class="dropdown-mode-toggle active" id="judgeModeToggle">By Caption</button>
              </div>
            `
            : ''
        }
        <div class="dropdown-list" data-list="${key}"></div>
      </div>
    </div>
  `).join('');

  filterBarEl.querySelectorAll('.dropdown-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const dropdown = btn.closest('.dropdown');
      const wasOpen = dropdown.classList.contains('open');
      closeAllDropdowns();
      if (!wasOpen) {
        dropdown.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
        renderDropdownList(dropdown.dataset.dimension);
        dropdown.querySelector('.dropdown-search')?.focus();
      }
    });
  });

  filterBarEl.querySelectorAll('.dropdown-panel').forEach((panel) => {
    panel.addEventListener('click', (e) => e.stopPropagation());
  });

  const judgeListEl = filterBarEl.querySelector('[data-list="judges"]');
  if (judgeListEl) {
    judgeListEl.addEventListener('scroll', hideCaptionPopover, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      judgeResizeObserver?.disconnect();
      judgeResizeObserver = new ResizeObserver(() => {
        if (judgeListEl.closest('.dropdown')?.classList.contains('open')) {
          scheduleJudgeTagFit(judgeListEl);
        }
      });
      judgeResizeObserver.observe(judgeListEl);
    }
  }

  filterBarEl.querySelectorAll('.dropdown-search').forEach((input) => {
    input.addEventListener('input', (e) => {
      const dim = e.target.dataset.search;
      state.search[dim] = e.target.value.trim().toLowerCase();
      renderDropdownList(dim);
    });
  });

  filterBarEl.querySelectorAll('.dropdown-search-clear').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dim = btn.dataset.searchClear;
      const input = filterBarEl.querySelector(`[data-search="${dim}"]`);
      if (input) {
        input.value = '';
        input.focus();
      }
      state.search[dim] = '';
      renderDropdownList(dim);
    });
  });

  filterBarEl.querySelectorAll('.dropdown-clear-one').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dim = btn.dataset.clearOne;
      state.selected[dim].clear();
      if (dim === 'judges') state.judgeFocusCaption = '';
      state.page = 1;
      updateDimensionUI(dim);
      renderActivePills();
      refreshDataAndFilters();
    });
  });

  const modeToggleEl = document.getElementById('judgeModeToggle');
  const focusResetEl = document.getElementById('judgeFocusReset');
  modeToggleEl?.addEventListener('click', () => {
    state.judgeGroupMode = state.judgeGroupMode === 'caption' ? 'alpha' : 'caption';
    if (state.judgeGroupMode !== 'caption') state.judgeFocusCaption = '';
    const isCaption = state.judgeGroupMode === 'caption';
    modeToggleEl.classList.toggle('active', isCaption);
    modeToggleEl.textContent = isCaption ? 'By Caption' : 'A–Z';
    saveSessionState();
    syncJudgeSubbar();
    renderDropdownList('judges');
  });
  focusResetEl?.addEventListener('click', () => {
    state.judgeFocusCaption = '';
    saveSessionState();
    syncJudgeSubbar();
    renderDropdownList('judges');
  });

  document.addEventListener('click', closeAllDropdowns);
  window.addEventListener('scroll', hideCaptionPopover, { passive: true });
}

function closeAllDropdowns() {
  hideCaptionPopover();
  filterBarEl.querySelectorAll('.dropdown.open').forEach((dropdown) => {
    dropdown.classList.remove('open');
    dropdown.querySelector('.dropdown-btn')?.setAttribute('aria-expanded', 'false');
  });
}

function renderJudgeTagsHtml(judgeName) {
  const entries = getJudgeEntries(judgeName);
  if (!entries.length) return '';
  const tags = entries.map((e) => `<span class="judge-tag">${escapeHtml(e.code || e.name)}</span>`);
  return `<span class="judge-caption-tags" data-judge-name="${escapeHtml(judgeName)}">${tags.join('')}</span>`;
}

function renderJudgeItemHtml(judgeName, selectedSet) {
  const checked = selectedSet.has(judgeName) ? 'checked' : '';
  return `
    <label class="dropdown-item">
      <input type="checkbox" value="${escapeHtml(judgeName)}" ${checked} />
      <span class="judge-name" data-judge-name="${escapeHtml(judgeName)}">${escapeHtml(judgeName)}</span>
      ${renderJudgeTagsHtml(judgeName)}
    </label>
  `;
}

function bindCheckboxSync(listEl, dim, selectedSet) {
  listEl.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
    checkbox.addEventListener('change', (e) => {
      const val = e.target.value;
      if (e.target.checked) selectedSet.add(val);
      else selectedSet.delete(val);

      if (dim === 'judges') {
        listEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
          if (cb.value === val) cb.checked = e.target.checked;
        });
      }

      state.page = 1;
      updateBadge(dim);
      renderActivePills();
      refreshDataAndFilters();
    });
  });

  if (dim === 'judges') {
    listEl.querySelectorAll('.judge-caption-tags[data-judge-name]').forEach((tagGroup) => {
      tagGroup.addEventListener('pointerenter', () => showCaptionPopover(tagGroup));
      tagGroup.addEventListener('pointermove', () => positionCaptionPopover(tagGroup));
      tagGroup.addEventListener('pointerleave', hideCaptionPopover);
    });
    scheduleJudgeTagFit(listEl);
  }
}

function renderDropdownList(dim) {
  const listEl = filterBarEl.querySelector(`[data-list="${dim}"]`);
  if (!listEl) return;

  if (dim === 'judges') {
    hideCaptionPopover();
    syncJudgeSubbar();
  }

  const query = state.search[dim];
  const keywords = tokenizeKeywords(query);
  const allOptions = state.options[dim] || [];
  const selectedSet = state.selected[dim];
  const hasJudgeGroups = Object.keys(state.options.judgeCaptions || {}).length > 0;

  if (dim === 'judges' && state.judgeGroupMode === 'caption' && hasJudgeGroups) {
    const groups = new Map();
    const captionCodes = new Map();
    const ungrouped = [];

    for (const judgeName of allOptions) {
      const entries = getJudgeEntries(judgeName);
      if (!entries.length) {
        ungrouped.push(judgeName);
        continue;
      }
      for (const entry of entries) {
        if (!groups.has(entry.name)) {
          groups.set(entry.name, []);
          captionCodes.set(entry.name, new Set());
        }
        groups.get(entry.name).push(judgeName);
        if (entry.code) captionCodes.get(entry.name).add(String(entry.code).toLowerCase());
      }
    }

    const matchingCaptions = new Set();
    let otherMatchesQuery = false;
    if (keywords.length) {
      for (const [captionName, codes] of captionCodes.entries()) {
        const haystack = `${captionName} ${[...codes].join(' ')}`;
        if (matchesAllKeywords(haystack, keywords)) {
          matchingCaptions.add(captionName);
        }
      }
      if (matchesAllKeywords('other', keywords) && ungrouped.length) otherMatchesQuery = true;
    }

    const focusedCaption = state.judgeFocusCaption;
    const hasCaptionMatch = matchingCaptions.size > 0 || otherMatchesQuery;

    const sortedCaptions = [...groups.keys()]
      .filter((name) => {
        if (focusedCaption && name !== focusedCaption) return false;
        if (!keywords.length) return true;
        const hasMatchingJudge = groups.get(name).some((j) => matchesAllKeywords(j, keywords));
        return hasCaptionMatch ? matchingCaptions.has(name) || hasMatchingJudge : hasMatchingJudge;
      })
      .sort((a, b) => a.localeCompare(b));

    const sections = sortedCaptions.map((captionName) => {
      const captionMatched = keywords.length > 0 && matchingCaptions.has(captionName);
      const judgesInCaption = groups
        .get(captionName)
        .filter((j) => !keywords.length || captionMatched || matchesAllKeywords(j, keywords));
      const isFocused = focusedCaption === captionName;

      return `
        <button type="button" class="dropdown-group-header${isFocused ? ' focused' : ''}" data-focus-caption="${escapeHtml(captionName)}">
          <span>${escapeHtml(captionName)}</span>
          <span class="dropdown-group-count">${judgesInCaption.length}</span>
        </button>
        ${judgesInCaption.map((j) => renderJudgeItemHtml(j, selectedSet)).join('')}
      `;
    });

    const filteredUngrouped = ungrouped.filter(
      (j) => !keywords.length || otherMatchesQuery || matchesAllKeywords(j, keywords)
    );
    if (filteredUngrouped.length && (!focusedCaption || focusedCaption === '__OTHER__')) {
      const isFocused = focusedCaption === '__OTHER__';
      sections.push(`
        <button type="button" class="dropdown-group-header${isFocused ? ' focused' : ''}" data-focus-caption="__OTHER__">
          <span>Other</span>
          <span class="dropdown-group-count">${filteredUngrouped.length}</span>
        </button>
        ${filteredUngrouped.map((j) => renderJudgeItemHtml(j, selectedSet)).join('')}
      `);
    }

    if (!sections.length) {
      listEl.innerHTML = `<div class="dropdown-empty">No matches</div>`;
      return;
    }

    listEl.innerHTML = sections.join('');
    listEl.querySelectorAll('.dropdown-group-header[data-focus-caption]').forEach((headerBtn) => {
      headerBtn.addEventListener('click', () => {
        const caption = headerBtn.dataset.focusCaption || '';
        state.judgeFocusCaption = state.judgeFocusCaption === caption ? '' : caption;
        saveSessionState();
        listEl.scrollTop = 0;
        renderDropdownList('judges');
      });
    });

    bindCheckboxSync(listEl, dim, selectedSet);
    return;
  }

  const filtered = keywords.length
    ? allOptions.filter((opt) => matchesAllKeywords(opt, keywords))
    : allOptions;

  if (!filtered.length) {
    listEl.innerHTML = `<div class="dropdown-empty">No matches</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((opt) => {
      const strVal = String(opt);
      if (dim === 'judges') return renderJudgeItemHtml(strVal, selectedSet);
      const checked = selectedSet.has(strVal) ? 'checked' : '';
      return `
        <label class="dropdown-item" title="${escapeHtml(strVal)}">
          <input type="checkbox" value="${escapeHtml(strVal)}" ${checked} />
          <span>${escapeHtml(strVal)}</span>
        </label>
      `;
    })
    .join('');

  bindCheckboxSync(listEl, dim, selectedSet);
}

function updateBadge(dim) {
  const badge = filterBarEl.querySelector(`[data-badge="${dim}"]`);
  if (!badge) return;
  const count = state.selected[dim].size;
  badge.textContent = String(count);
  badge.classList.toggle('empty', count === 0);
}

function updateDimensionUI(dim) {
  updateBadge(dim);
  renderDropdownList(dim);
}

function renderActivePills() {
  const pills = [];
  const closeIcon =
    '<svg viewBox="0 0 14 14" aria-hidden="true"><line x1="3" y1="3" x2="11" y2="11" /><line x1="11" y1="3" x2="3" y2="11" /></svg>';

  for (const { key, label } of DIMENSIONS) {
    for (const val of state.selected[key]) {
      pills.push(`
        <span class="pill">
          <strong>${escapeHtml(label)}:</strong> ${escapeHtml(val)}
          <button type="button" aria-label="Remove ${escapeHtml(val)}" data-remove-dim="${key}" data-remove-val="${escapeHtml(val)}">${closeIcon}</button>
        </span>
      `);
    }
  }

  for (const r of state.selected.ranges.values()) {
    pills.push(`
      <span class="pill">
        <strong>Range:</strong> ${escapeHtml(r.label)}
        <button type="button" aria-label="Remove range ${escapeHtml(r.label)}" data-remove-range="${escapeHtml(r.key)}">${closeIcon}</button>
      </span>
    `);
  }

  for (const term of state.selected.searches) {
    pills.push(`
      <span class="pill">
        <strong>Search:</strong> ${escapeHtml(term)}
        <button type="button" aria-label="Remove search ${escapeHtml(term)}" data-remove-search="${escapeHtml(term)}">${closeIcon}</button>
      </span>
    `);
  }

  activePillsEl.innerHTML = pills.join('');

  activePillsEl.querySelectorAll('button[data-remove-dim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const { removeDim, removeVal } = btn.dataset;
      state.selected[removeDim].delete(removeVal);
      state.page = 1;
      updateDimensionUI(removeDim);
      renderActivePills();
      refreshDataAndFilters();
    });
  });

  activePillsEl.querySelectorAll('button[data-remove-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selected.ranges.delete(btn.dataset.removeRange);
      state.page = 1;
      renderActivePills();
      refreshDataAndFilters();
    });
  });

  activePillsEl.querySelectorAll('button[data-remove-search]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selected.searches.delete(btn.dataset.removeSearch);
      state.page = 1;
      renderActivePills();
      refreshDataAndFilters();
    });
  });
}

function handleSortClick(colKey) {
  if (state.sort.key === colKey) {
    state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc';
  } else {
    state.sort.key = colKey;
    state.sort.dir = ['date', 'year', 'total_score', 'caption_score'].includes(colKey) ? 'desc' : 'asc';
  }
  state.page = 1;
  saveSessionState();
  fetchScores();
}

function renderTable() {
  const columns = getActiveColumns();
  const colgroupHtml = `<colgroup>${columns.map((c) => `<col style="width: ${escapeHtml(c.width)}" />`).join('')}</colgroup>`;

  tableHeadEl.innerHTML = `
    ${colgroupHtml}
    <tr>
      ${columns
        .map((col) => {
          const isActive = state.sort.key === col.key;
          const arrow = isActive ? (state.sort.dir === 'asc' ? '▲' : '▼') : '↕';
          const classes = ['sortable', col.numericClass && 'num', isActive && 'active'].filter(Boolean).join(' ');
          return `
            <th class="${classes}" data-sort-key="${col.key}" title="Sort by ${escapeHtml(col.label)}">
              <span>
                <span class="th-label">${escapeHtml(col.label)}</span>
                <span class="sort-arrow">${arrow}</span>
              </span>
            </th>
          `;
        })
        .join('')}
    </tr>
  `;

  tableHeadEl.querySelectorAll('th.sortable').forEach((th) => {
    th.addEventListener('click', () => handleSortClick(th.dataset.sortKey));
  });

  if (!state.rows.length) {
    tableBodyEl.innerHTML = `<tr><td colspan="${columns.length}" class="empty-state">No scores matched the selected filters.</td></tr>`;
    return;
  }

  tableBodyEl.innerHTML = state.rows
    .map((r) =>
      state.showCaptionColumns
        ? `
          <tr>
            <td>${escapeHtml(r.year)}</td>
            <td>${escapeHtml(formatDate(r.date))}</td>
            <td class="tournament-cell"><span>${escapeHtml(r.tournament)}</span></td>
            <td>${escapeHtml(r.corps_name)}</td>
            <td>${escapeHtml(r.caption_name || '—')}</td>
            <td>${escapeHtml(r.judge_name || '—')}</td>
            <td class="num">${formatScore(r.caption_score)}</td>
            <td class="num">${r.caption_rank ?? '—'}</td>
            <td class="num">${formatScore(r.total_score)}</td>
            <td class="num">${r.overall_rank ?? '—'}</td>
          </tr>
        `
        : `
          <tr>
            <td>${escapeHtml(r.year)}</td>
            <td>${escapeHtml(formatDate(r.date))}</td>
            <td class="tournament-cell"><span>${escapeHtml(r.tournament)}</span></td>
            <td>${escapeHtml(r.corps_name)}</td>
            <td>${escapeHtml(r.division_name || '—')}</td>
            <td class="num">${formatScore(r.total_score)}</td>
            <td class="num">${r.overall_rank ?? '—'}</td>
          </tr>
        `
    )
    .join('');

  cancelAnimationFrame(tableTooltipRaf);
  tableTooltipRaf = requestAnimationFrame(syncTableCellTooltips);
}

function buildFilterParams(includePagination = false) {
  const params = new URLSearchParams();
  for (const { key } of DIMENSIONS) {
    const values = [...state.selected[key]];
    if (values.length) params.set(key, values.join(','));
  }
  if (state.selected.searches.size) {
    params.set('searches', [...state.selected.searches].join(','));
  }
  if (state.selected.ranges.size) {
    const compactRanges = [...state.selected.ranges.values()].map(({ metric, op, value, min, max }) => ({
      metric,
      op,
      ...(op === 'between' ? { min, max } : { value }),
    }));
    params.set('ranges', JSON.stringify(compactRanges));
  }
  if (includePagination) {
    params.set('limit', String(state.limit));
    params.set('page', String(state.page));
    params.set('sortBy', state.sort.key);
    params.set('sortDir', state.sort.dir);
  }
  return params;
}

async function fetchFilters() {
  const res = await fetch(`/api/filters?${buildFilterParams().toString()}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const filters = await res.json();

  for (const { key } of DIMENSIONS) {
    const merged = new Set([
      ...(Array.isArray(filters[key]) ? filters[key].map(String) : []),
      ...[...state.selected[key]].map(String),
    ]);
    state.options[key] =
      key === 'years'
        ? [...merged].sort((a, b) => Number(b) - Number(a))
        : key === 'divisions'
          ? [...merged].sort(compareDivisions)
          : key === 'captions'
            ? [...merged].sort(compareCaptions)
            : [...merged].sort((a, b) => a.localeCompare(b));
  }

  state.options.judgeCaptions =
    filters.judgeCaptions && typeof filters.judgeCaptions === 'object' ? filters.judgeCaptions : {};

  if (state.judgeFocusCaption && state.judgeFocusCaption !== '__OTHER__') {
    const stillExists = Object.values(state.options.judgeCaptions).some(
      (entries) => Array.isArray(entries) && entries.some((e) => e.name === state.judgeFocusCaption)
    );
    if (!stillExists) state.judgeFocusCaption = '';
  }

  filterBarEl.querySelectorAll('.dropdown.open').forEach((dropdown) => {
    renderDropdownList(dropdown.dataset.dimension);
  });
}

async function fetchScores() {
  const hasCaptionRange = [...state.selected.ranges.values()].some(
    (r) => r.metric === 'caption_score' || r.metric === 'caption_rank'
  );
  state.showCaptionColumns =
    state.selected.captions.size > 0 ||
    state.selected.judges.size > 0 ||
    state.selected.searches.size > 0 ||
    hasCaptionRange;
  containerEl?.classList.toggle('caption-mode', state.showCaptionColumns);
  statusTextEl.textContent = 'Querying...';

  try {
    const res = await fetch(`/api/scores?${buildFilterParams(true).toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    state.rows = data.rows || [];
    state.total = data.total ?? state.rows.length;
    state.totalPages = data.totalPages ?? 1;
    state.page = data.page ?? 1;

    saveSessionState();
    renderTable();
    updatePaginationUI();
    statusTextEl.textContent = `${state.total.toLocaleString()} total ${state.total === 1 ? 'result' : 'results'}`;
  } catch (err) {
    console.error('Failed to fetch scores:', err);
    statusTextEl.textContent = 'Error loading scores';
  }
}

async function init() {
  buildDropdowns();
  restoreSessionState();

  const modeToggleEl = document.getElementById('judgeModeToggle');
  if (modeToggleEl) {
    const isCaption = state.judgeGroupMode === 'caption';
    modeToggleEl.classList.toggle('active', isCaption);
    modeToggleEl.textContent = isCaption ? 'By Caption' : 'A–Z';
  }
  DIMENSIONS.forEach(({ key }) => updateBadge(key));
  renderActivePills();

  globalSearchInputEl.addEventListener('input', (e) => scheduleSearchSuggestions(e.target.value));
  globalSearchInputEl.addEventListener('focus', (e) => scheduleSearchSuggestions(e.target.value));
  searchFormEl.addEventListener('submit', (e) => {
    e.preventDefault();
    addSearchFilter(globalSearchInputEl.value);
  });
  clearSearchBtnEl.addEventListener('click', () => {
    suggestionRequestSeq += 1;
    suggestionAbortController?.abort();
    clearTimeout(suggestionTimer);
    globalSearchInputEl.value = '';
    globalSearchInputEl.focus();
    openSearchHelpDropdown();
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#searchWrap')) closeSearchDropdown();
  });

  window.addEventListener('resize', () => {
    cancelAnimationFrame(tableTooltipRaf);
    tableTooltipRaf = requestAnimationFrame(syncTableCellTooltips);
  });

  limitSelectEl.addEventListener('change', (e) => {
    state.limit = Number.parseInt(e.target.value, 10) || 100;
    state.page = 1;
    saveLimitPreference();
    saveSessionState();
    fetchScores();
  });

  firstPageBtnEls.forEach((b) => b.addEventListener('click', () => goToPage(1)));
  prevPageBtnEls.forEach((b) => b.addEventListener('click', () => goToPage(state.page - 1)));
  nextPageBtnEls.forEach((b) => b.addEventListener('click', () => goToPage(state.page + 1)));
  lastPageBtnEls.forEach((b) => b.addEventListener('click', () => goToPage(state.totalPages)));

  clearAllBtnEl.addEventListener('click', () => {
    for (const { key } of DIMENSIONS) {
      state.selected[key].clear();
      state.search[key] = '';
      const input = filterBarEl.querySelector(`[data-search="${key}"]`);
      if (input) input.value = '';
      updateDimensionUI(key);
    }
    state.judgeFocusCaption = '';
    suggestionRequestSeq += 1;
    suggestionAbortController?.abort();
    clearTimeout(suggestionTimer);
    state.selected.searches.clear();
    state.selected.ranges.clear();
    globalSearchInputEl.value = '';
    closeSearchDropdown();
    state.page = 1;
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {}
    renderActivePills();
    refreshDataAndFilters();
  });

  try {
    await refreshDataAndFilters();
  } catch (err) {
    console.error('Failed to initialize filters:', err);
    statusTextEl.textContent = 'Failed to load filters';
  }
}

init();