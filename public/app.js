const DIMENSIONS = [
  { key: 'years', label: 'Years' },
  { key: 'corps', label: 'Corps' },
  { key: 'tournaments', label: 'Tournaments' },
  { key: 'captions', label: 'Captions' },
  { key: 'judges', label: 'Judges' },
];

const SUGGESTION_KIND_TO_DIMENSION = {
  Tournament: 'tournaments',
  Corps: 'corps',
  Caption: 'captions',
  Judge: 'judges',
};

const COLUMNS_OVERALL = [
  { key: 'year', label: 'Year', type: 'number' },
  { key: 'date', label: 'Date', type: 'date' },
  { key: 'tournament', label: 'Tournament', type: 'string' },
  { key: 'corps_name', label: 'Corps', type: 'string' },
  { key: 'division_name', label: 'Division', type: 'string' },
  { key: 'total_score', label: 'Total Score', type: 'number', numericClass: true },
  { key: 'overall_rank', label: 'Rank', type: 'number', numericClass: true },
];

const COLUMNS_CAPTION = [
  { key: 'year', label: 'Year', type: 'number' },
  { key: 'date', label: 'Date', type: 'date' },
  { key: 'tournament', label: 'Tournament', type: 'string' },
  { key: 'corps_name', label: 'Corps', type: 'string' },
  { key: 'caption_name', label: 'Caption', type: 'string' },
  { key: 'judge_name', label: 'Judge', type: 'string' },
  { key: 'caption_score', label: 'Caption Score', type: 'number', numericClass: true },
  { key: 'caption_rank', label: 'Caption Rank', type: 'number', numericClass: true },
  { key: 'total_score', label: 'Total Score', type: 'number', numericClass: true },
  { key: 'overall_rank', label: 'Overall Rank', type: 'number', numericClass: true },
];

const state = {
  options: {
    years: [],
    corps: [],
    tournaments: [],
    captions: [],
    judges: [],
  },
  selected: {
    years: new Set(),
    corps: new Set(),
    tournaments: new Set(),
    captions: new Set(),
    judges: new Set(),
    searches: new Set(),
  },
  search: {
    years: '',
    corps: '',
    tournaments: '',
    captions: '',
    judges: '',
    searches: '',
  },
  limit: 100,
  page: 1,
  total: 0,
  totalPages: 1,
  rows: [],
  showCaptionColumns: false,
  sort: {
    key: 'date',
    dir: 'desc',
  },
};

const filterBarEl = document.getElementById('filterBar');
const activePillsEl = document.getElementById('activePills');
const statusTextEl = document.getElementById('statusText');
const limitSelectEl = document.getElementById('limitSelect');
const clearAllBtnEl = document.getElementById('clearAllBtn');
const tableHeadEl = document.getElementById('tableHead');
const tableBodyEl = document.getElementById('tableBody');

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

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDate(rawDate) {
  if (!rawDate) return '—';
  return String(rawDate).slice(0, 10);
}

function formatScore(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  return Number(val).toFixed(3);
}

function getActiveColumns() {
  return state.showCaptionColumns ? COLUMNS_CAPTION : COLUMNS_OVERALL;
}

function updatePaginationUI() {
  const start = state.total === 0 ? 0 : (state.page - 1) * state.limit + 1;
  const end = state.total === 0 ? 0 : Math.min(state.page * state.limit, state.total);

  const rangeText =
    state.total === 0
      ? 'Showing 0 results'
      : `Showing ${start.toLocaleString()}–${end.toLocaleString()} of ${state.total.toLocaleString()}`;
  const infoText = `Page ${state.page} of ${state.totalPages}`;

  for (const el of pageRangeTextEls) {
    el.textContent = rangeText;
  }
  for (const el of pageInfoTextEls) {
    el.textContent = infoText;
  }

  const atFirst = state.page <= 1;
  const atLast = state.page >= state.totalPages;
  for (const btn of firstPageBtnEls) btn.disabled = atFirst;
  for (const btn of prevPageBtnEls) btn.disabled = atFirst;
  for (const btn of nextPageBtnEls) btn.disabled = atLast;
  for (const btn of lastPageBtnEls) btn.disabled = atLast;
}

function goToPage(nextPage) {
  const clamped = Math.min(Math.max(nextPage, 1), state.totalPages);
  if (clamped === state.page) return;
  state.page = clamped;
  fetchScores();
}

function closeSearchDropdown() {
  searchDropdownEl.classList.remove('open');
}

function addSearchFilter(rawTerm) {
  const term = String(rawTerm || '').trim();
  if (!term) return;
  state.selected.searches.add(term);
  state.page = 1;
  globalSearchInputEl.value = '';
  clearSearchBtnEl.hidden = true;
  closeSearchDropdown();
  renderActivePills();
  fetchScores();
}

function selectSearchSuggestion(kind, rawValue) {
  const value = String(rawValue || '').trim();
  if (!value) return;

  const dim = SUGGESTION_KIND_TO_DIMENSION[kind];
  globalSearchInputEl.value = '';
  clearSearchBtnEl.hidden = true;
  closeSearchDropdown();

  if (!dim) {
    addSearchFilter(value);
    return;
  }

  state.selected[dim].add(value);
  state.page = 1;
  updateDimensionUI(dim);
  renderActivePills();
  fetchScores();
}

function renderSearchSuggestions(suggestions) {
  if (!suggestions.length) {
    searchDropdownEl.innerHTML = `<div class="dropdown-empty">No matching items</div>`;
    searchDropdownEl.classList.add('open');
    return;
  }

  searchDropdownEl.innerHTML = suggestions
    .map(
      (item) => `
        <button
          type="button"
          class="search-suggestion"
          data-kind="${escapeHtml(item.kind)}"
          data-value="${escapeHtml(item.value)}"
        >
          <span>${escapeHtml(item.value)}</span>
          <span class="search-kind">${escapeHtml(item.kind)}</span>
        </button>
      `
    )
    .join('');

  searchDropdownEl.querySelectorAll('.search-suggestion').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectSearchSuggestion(btn.dataset.kind || '', btn.dataset.value || '');
    });
  });

  searchDropdownEl.classList.add('open');
}

async function fetchSearchSuggestions(rawQuery) {
  const q = rawQuery.trim();
  if (!q) {
    closeSearchDropdown();
    return;
  }

  try {
    const res = await fetch(`/api/search-suggestions?q=${encodeURIComponent(q)}`);
    if (!res.ok) return;
    const data = await res.json();
    if (globalSearchInputEl.value.trim() !== q) return;
    renderSearchSuggestions(data.suggestions || []);
  } catch (err) {
    console.error('Failed to fetch suggestions:', err);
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
            <input
              type="search"
              class="dropdown-search"
              placeholder="Filter ${label.toLowerCase()}..."
              data-search="${key}"
            />
            <button
              type="button"
              class="dropdown-search-clear"
              data-search-clear="${key}"
              aria-label="Clear ${label.toLowerCase()} search"
              title="Clear search"
            >&times;</button>
          </div>
          <button type="button" class="dropdown-clear-one" data-clear-one="${key}">Clear</button>
        </div>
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
        const input = dropdown.querySelector('.dropdown-search');
        if (input) input.focus();
      }
    });
  });

  filterBarEl.querySelectorAll('.dropdown-panel').forEach((panel) => {
    panel.addEventListener('click', (e) => e.stopPropagation());
  });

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
      state.page = 1;
      updateDimensionUI(dim);
      renderActivePills();
      fetchScores();
    });
  });

  document.addEventListener('click', closeAllDropdowns);
}

function closeAllDropdowns() {
  filterBarEl.querySelectorAll('.dropdown.open').forEach((dropdown) => {
    dropdown.classList.remove('open');
    const btn = dropdown.querySelector('.dropdown-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  });
}

function renderDropdownList(dim) {
  const listEl = filterBarEl.querySelector(`[data-list="${dim}"]`);
  if (!listEl) return;

  const query = state.search[dim];
  const allOptions = state.options[dim] || [];
  const filtered = query
    ? allOptions.filter((opt) => String(opt).toLowerCase().includes(query))
    : allOptions;

  if (!filtered.length) {
    listEl.innerHTML = `<div class="dropdown-empty">No matches</div>`;
    return;
  }

  const selectedSet = state.selected[dim];

  listEl.innerHTML = filtered
    .map((opt) => {
      const strVal = String(opt);
      const checked = selectedSet.has(strVal) ? 'checked' : '';
      return `
        <label class="dropdown-item">
          <input type="checkbox" value="${escapeHtml(strVal)}" ${checked} />
          <span>${escapeHtml(strVal)}</span>
        </label>
      `;
    })
    .join('');

  listEl.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
    checkbox.addEventListener('change', (e) => {
      const val = e.target.value;
      if (e.target.checked) {
        selectedSet.add(val);
      } else {
        selectedSet.delete(val);
      }
      state.page = 1;
      updateBadge(dim);
      renderActivePills();
      fetchScores();
    });
  });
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

  for (const { key, label } of DIMENSIONS) {
    for (const val of state.selected[key]) {
      pills.push(`
        <span class="pill">
          <strong>${escapeHtml(label)}:</strong> ${escapeHtml(val)}
          <button type="button" aria-label="Remove ${escapeHtml(val)}" data-remove-dim="${key}" data-remove-val="${escapeHtml(val)}">&times;</button>
        </span>
      `);
    }
  }

  for (const term of state.selected.searches) {
    pills.push(`
      <span class="pill">
        <strong>Search:</strong> ${escapeHtml(term)}
        <button type="button" aria-label="Remove search ${escapeHtml(term)}" data-remove-search="${escapeHtml(term)}">&times;</button>
      </span>
    `);
  }

  activePillsEl.innerHTML = pills.join('');

  activePillsEl.querySelectorAll('button[data-remove-dim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dim = btn.dataset.removeDim;
      const val = btn.dataset.removeVal;
      state.selected[dim].delete(val);
      state.page = 1;
      updateDimensionUI(dim);
      renderActivePills();
      fetchScores();
    });
  });

  activePillsEl.querySelectorAll('button[data-remove-search]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const term = btn.dataset.removeSearch;
      state.selected.searches.delete(term);
      state.page = 1;
      renderActivePills();
      fetchScores();
    });
  });
}

function handleSortClick(colKey) {
  if (state.sort.key === colKey) {
    state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc';
  } else {
    state.sort.key = colKey;
    const defaultDesc =
      colKey === 'date' ||
      colKey === 'year' ||
      colKey === 'total_score' ||
      colKey === 'caption_score';
    state.sort.dir = defaultDesc ? 'desc' : 'asc';
  }
  state.page = 1;
  fetchScores();
}

function renderTable() {
  const columns = getActiveColumns();
  const rowsToRender = state.rows;

  tableHeadEl.innerHTML = `
    <tr>
      ${columns
        .map((col) => {
          const isActive = state.sort.key === col.key;
          const arrow = isActive ? (state.sort.dir === 'asc' ? '▲' : '▼') : '↕';
          const classes = ['sortable'];
          if (col.numericClass) classes.push('num');
          if (isActive) classes.push('active');
          return `
            <th class="${classes.join(' ')}" data-sort-key="${col.key}" title="Sort by ${escapeHtml(col.label)}">
              ${escapeHtml(col.label)}<span class="sort-arrow">${arrow}</span>
            </th>
          `;
        })
        .join('')}
    </tr>
  `;

  tableHeadEl.querySelectorAll('th.sortable').forEach((th) => {
    th.addEventListener('click', () => handleSortClick(th.dataset.sortKey));
  });

  if (!rowsToRender.length) {
    tableBodyEl.innerHTML = `<tr><td colspan="${columns.length}" class="empty-state">No scores matched the selected filters.</td></tr>`;
    return;
  }

  if (state.showCaptionColumns) {
    tableBodyEl.innerHTML = rowsToRender
      .map((r) => `
        <tr>
          <td>${escapeHtml(r.year)}</td>
          <td>${escapeHtml(formatDate(r.date))}</td>
          <td>${escapeHtml(r.tournament)}</td>
          <td>${escapeHtml(r.corps_name)}</td>
          <td>
            ${escapeHtml(r.caption_name || '—')}
            ${r.caption_code ? `<span class="code-tag">${escapeHtml(r.caption_code)}</span>` : ''}
          </td>
          <td>${escapeHtml(r.judge_name || '—')}</td>
          <td class="num">${formatScore(r.caption_score)}</td>
          <td class="num">${r.caption_rank ?? '—'}</td>
          <td class="num">${formatScore(r.total_score)}</td>
          <td class="num">${r.overall_rank ?? '—'}</td>
        </tr>
      `)
      .join('');
  } else {
    tableBodyEl.innerHTML = rowsToRender
      .map((r) => `
        <tr>
          <td>${escapeHtml(r.year)}</td>
          <td>${escapeHtml(formatDate(r.date))}</td>
          <td>${escapeHtml(r.tournament)}</td>
          <td>${escapeHtml(r.corps_name)}</td>
          <td>${escapeHtml(r.division_name || '—')}</td>
          <td class="num">${formatScore(r.total_score)}</td>
          <td class="num">${r.overall_rank ?? '—'}</td>
        </tr>
      `)
      .join('');
  }
}

async function fetchScores() {
  const params = new URLSearchParams();

  for (const { key } of DIMENSIONS) {
    const values = [...state.selected[key]];
    if (values.length) {
      params.set(key, values.join(','));
    }
  }
  params.set('limit', String(state.limit));
  params.set('page', String(state.page));
  params.set('sortBy', state.sort.key);
  params.set('sortDir', state.sort.dir);
  if (state.selected.searches.size) {
    params.set('searches', [...state.selected.searches].join(','));
  }

  state.showCaptionColumns =
    state.selected.captions.size > 0 ||
    state.selected.judges.size > 0 ||
    state.selected.searches.size > 0;

  statusTextEl.textContent = 'Querying...';

  try {
    const res = await fetch(`/api/scores?${params.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    state.rows = data.rows || [];
    state.total = data.total ?? state.rows.length;
    state.totalPages = data.totalPages ?? 1;
    state.page = data.page ?? 1;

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

  globalSearchInputEl.addEventListener('input', (e) => {
    const val = e.target.value;
    clearSearchBtnEl.hidden = val.trim().length === 0;
    clearTimeout(suggestionTimer);
    if (!val.trim()) {
      closeSearchDropdown();
      return;
    }
    suggestionTimer = setTimeout(() => fetchSearchSuggestions(val), 150);
  });

  searchFormEl.addEventListener('submit', (e) => {
    e.preventDefault();
    addSearchFilter(globalSearchInputEl.value);
  });

  clearSearchBtnEl.addEventListener('click', () => {
    globalSearchInputEl.value = '';
    clearSearchBtnEl.hidden = true;
    closeSearchDropdown();
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#searchWrap')) {
      closeSearchDropdown();
    }
  });

  limitSelectEl.addEventListener('change', (e) => {
    state.limit = Number.parseInt(e.target.value, 10) || 100;
    state.page = 1;
    fetchScores();
  });

  for (const btn of firstPageBtnEls) btn.addEventListener('click', () => goToPage(1));
  for (const btn of prevPageBtnEls) btn.addEventListener('click', () => goToPage(state.page - 1));
  for (const btn of nextPageBtnEls) btn.addEventListener('click', () => goToPage(state.page + 1));
  for (const btn of lastPageBtnEls) btn.addEventListener('click', () => goToPage(state.totalPages));

  clearAllBtnEl.addEventListener('click', () => {
    for (const { key } of DIMENSIONS) {
      state.selected[key].clear();
      state.search[key] = '';
      const input = filterBarEl.querySelector(`[data-search="${key}"]`);
      if (input) input.value = '';
      updateDimensionUI(key);
    }
    state.selected.searches.clear();
    state.search.searches = '';
    globalSearchInputEl.value = '';
    clearSearchBtnEl.hidden = true;
    closeSearchDropdown();
    state.page = 1;
    renderActivePills();
    fetchScores();
  });

  try {
    const res = await fetch('/api/filters');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const filters = await res.json();

    for (const { key } of DIMENSIONS) {
      state.options[key] = Array.isArray(filters[key]) ? filters[key] : [];
      renderDropdownList(key);
    }

    await fetchScores();
  } catch (err) {
    console.error('Failed to initialize filters:', err);
    statusTextEl.textContent = 'Failed to load filters';
  }
}

init();