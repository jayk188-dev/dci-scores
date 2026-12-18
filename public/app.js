const DIMENSIONS = [
  { key: 'years', label: 'Years' },
  { key: 'corps', label: 'Corps' },
  { key: 'tournaments', label: 'Tournaments' },
  { key: 'captions', label: 'Captions' },
  { key: 'judges', label: 'Judges' },
];

const COLUMNS_OVERALL = [
  { key: 'year', label: 'Year', type: 'number' },
  { key: 'date', label: 'Date', type: 'date' },
  { key: 'tournament', label: 'Tournament', type: 'string' },
  { key: 'corps_name', label: 'Corps', type: 'string' },
  { key: 'division_name', label: 'Division', type: 'string' },
  { key: 'round', label: 'Round', type: 'string' },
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
  },
  search: {
    years: '',
    corps: '',
    tournaments: '',
    captions: '',
    judges: '',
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

const pageRangeTextEl = document.getElementById('pageRangeText');
const pageInfoTextEl = document.getElementById('pageInfoText');
const firstPageBtnEl = document.getElementById('firstPageBtn');
const prevPageBtnEl = document.getElementById('prevPageBtn');
const nextPageBtnEl = document.getElementById('nextPageBtn');
const lastPageBtnEl = document.getElementById('lastPageBtn');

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

function sortRows(rows) {
  const { key, dir } = state.sort;
  if (!key) return rows;

  const colDef = getActiveColumns().find((c) => c.key === key);
  const type = colDef ? colDef.type : 'string';
  const multiplier = dir === 'asc' ? 1 : -1;

  return [...rows].sort((a, b) => {
    const valA = a[key];
    const valB = b[key];

    const emptyA = valA === null || valA === undefined || valA === '';
    const emptyB = valB === null || valB === undefined || valB === '';
    if (emptyA && emptyB) return 0;
    if (emptyA) return 1;
    if (emptyB) return -1;

    if (type === 'number') {
      return (Number(valA) - Number(valB)) * multiplier;
    }

    if (type === 'date') {
      const timeA = Date.parse(valA) || 0;
      const timeB = Date.parse(valB) || 0;
      return (timeA - timeB) * multiplier;
    }

    return String(valA).localeCompare(String(valB), undefined, {
      sensitivity: 'base',
      numeric: true,
    }) * multiplier;
  });
}

function updatePaginationUI() {
  const start = state.total === 0 ? 0 : (state.page - 1) * state.limit + 1;
  const end = state.total === 0 ? 0 : Math.min(state.page * state.limit, state.total);

  pageRangeTextEl.textContent =
    state.total === 0
      ? 'Showing 0 results'
      : `Showing ${start.toLocaleString()}–${end.toLocaleString()} of ${state.total.toLocaleString()}`;
  pageInfoTextEl.textContent = `Page ${state.page} of ${state.totalPages}`;

  const atFirst = state.page <= 1;
  const atLast = state.page >= state.totalPages;
  firstPageBtnEl.disabled = atFirst;
  prevPageBtnEl.disabled = atFirst;
  nextPageBtnEl.disabled = atLast;
  lastPageBtnEl.disabled = atLast;
}

function goToPage(nextPage) {
  const clamped = Math.min(Math.max(nextPage, 1), state.totalPages);
  if (clamped === state.page) return;
  state.page = clamped;
  fetchScores();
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
          <input
            type="search"
            class="dropdown-search"
            placeholder="Filter ${label.toLowerCase()}..."
            data-search="${key}"
          />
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

  const visible = filtered.slice(0, 200);
  const selectedSet = state.selected[dim];

  listEl.innerHTML =
    visible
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
      .join('') +
    (filtered.length > 200
      ? `<div class="dropdown-empty">Showing first 200 of ${filtered.length} — type to narrow</div>`
      : '');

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
}

function handleSortClick(colKey) {
  if (state.sort.key === colKey) {
    state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc';
  } else {
    state.sort.key = colKey;
    const colDef = getActiveColumns().find((c) => c.key === colKey);
    const defaultDesc =
      colKey === 'date' ||
      colKey === 'year' ||
      colKey === 'total_score' ||
      colKey === 'caption_score';
    state.sort.dir = defaultDesc && colDef ? 'desc' : 'asc';
  }
  renderTable();
}

function renderTable() {
  const columns = getActiveColumns();
  const sortedRows = sortRows(state.rows);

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

  if (!sortedRows.length) {
    tableBodyEl.innerHTML = `<tr><td colspan="${columns.length}" class="empty-state">No scores matched the selected filters.</td></tr>`;
    return;
  }

  if (state.showCaptionColumns) {
    tableBodyEl.innerHTML = sortedRows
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
    tableBodyEl.innerHTML = sortedRows
      .map((r) => `
        <tr>
          <td>${escapeHtml(r.year)}</td>
          <td>${escapeHtml(formatDate(r.date))}</td>
          <td>${escapeHtml(r.tournament)}</td>
          <td>${escapeHtml(r.corps_name)}</td>
          <td>${escapeHtml(r.division_name || '—')}</td>
          <td>${escapeHtml(r.round || '—')}</td>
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

  state.showCaptionColumns =
    state.selected.captions.size > 0 || state.selected.judges.size > 0;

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

  limitSelectEl.addEventListener('change', (e) => {
    state.limit = Number.parseInt(e.target.value, 10) || 100;
    state.page = 1;
    fetchScores();
  });

  firstPageBtnEl.addEventListener('click', () => goToPage(1));
  prevPageBtnEl.addEventListener('click', () => goToPage(state.page - 1));
  nextPageBtnEl.addEventListener('click', () => goToPage(state.page + 1));
  lastPageBtnEl.addEventListener('click', () => goToPage(state.totalPages));

  clearAllBtnEl.addEventListener('click', () => {
    for (const { key } of DIMENSIONS) {
      state.selected[key].clear();
      state.search[key] = '';
      const input = filterBarEl.querySelector(`[data-search="${key}"]`);
      if (input) input.value = '';
      updateDimensionUI(key);
    }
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