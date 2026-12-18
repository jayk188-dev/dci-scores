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
  { key: 'year', label: 'Year', type: 'number', width: '64px' },
  { key: 'date', label: 'Date', type: 'date', width: '98px' },
  { key: 'tournament', label: 'Tournament', type: 'string', width: '34%' },
  { key: 'corps_name', label: 'Corps', type: 'string', width: '22%' },
  { key: 'division_name', label: 'Division', type: 'string', width: '16%' },
  { key: 'total_score', label: 'Total Score', type: 'number', numericClass: true, width: '112px' },
  { key: 'overall_rank', label: 'Rank', type: 'number', numericClass: true, width: '72px' },
];

const COLUMNS_CAPTION = [
  { key: 'year', label: 'Year', type: 'number', width: '62px' },
  { key: 'date', label: 'Date', type: 'date', width: '98px' },
  { key: 'tournament', label: 'Tournament', type: 'string', width: '22%' },
  { key: 'corps_name', label: 'Corps', type: 'string', width: '15%' },
  { key: 'caption_name', label: 'Caption', type: 'string', width: '14%' },
  { key: 'judge_name', label: 'Judge', type: 'string', width: '13%' },
  { key: 'caption_score', label: 'Caption Score', type: 'number', numericClass: true, width: '126px' },
  { key: 'caption_rank', label: 'Caption Rank', type: 'number', numericClass: true, width: '122px' },
  { key: 'total_score', label: 'Total Score', type: 'number', numericClass: true, width: '112px' },
  { key: 'overall_rank', label: 'Overall Rank', type: 'number', numericClass: true, width: '122px' },
];

const state = {
  options: {
    years: [],
    corps: [],
    tournaments: [],
    captions: [],
    judges: [],
    judgeCaptions: {},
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
  judgeGroupMode: 'caption',
  judgeFocusCaption: '',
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

const containerEl = document.querySelector('.container');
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

function getJudgeEntries(judgeName) {
  const map = state.options.judgeCaptions || {};
  if (Array.isArray(map[judgeName])) return map[judgeName];
  const trimmed = String(judgeName || '').trim();
  return Array.isArray(map[trimmed]) ? map[trimmed] : [];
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
  closeSearchDropdown();
  renderActivePills();
  fetchScores();
}

function selectSearchSuggestion(kind, rawValue) {
  const value = String(rawValue || '').trim();
  if (!value) return;

  const dim = SUGGESTION_KIND_TO_DIMENSION[kind];
  globalSearchInputEl.value = '';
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

function scheduleSearchSuggestions(rawQuery) {
  clearTimeout(suggestionTimer);
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) {
    closeSearchDropdown();
    return;
  }
  suggestionTimer = setTimeout(() => fetchSearchSuggestions(trimmed), 120);
}

function syncJudgeSubbar() {
  const judgeModeHintEl = document.getElementById('judgeModeHint');
  const judgeFocusResetEl = document.getElementById('judgeFocusReset');
  if (!judgeModeHintEl) return;

  if (state.judgeGroupMode !== 'caption') {
    judgeModeHintEl.textContent = 'Alphabetical list';
    if (judgeFocusResetEl) judgeFocusResetEl.hidden = true;
    return;
  }

  if (state.search.judges) {
    judgeModeHintEl.textContent = `Matching "${state.search.judges}"`;
    if (judgeFocusResetEl) judgeFocusResetEl.hidden = !state.judgeFocusCaption;
    return;
  }

  if (state.judgeFocusCaption) {
    const label = state.judgeFocusCaption === '__OTHER__' ? 'Other' : state.judgeFocusCaption;
    judgeModeHintEl.textContent = `Showing ${label}`;
    if (judgeFocusResetEl) judgeFocusResetEl.hidden = false;
  } else {
    judgeModeHintEl.textContent = 'Click or search a caption to isolate';
    if (judgeFocusResetEl) judgeFocusResetEl.hidden = true;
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
      if (dim === 'judges') state.judgeFocusCaption = '';
      state.page = 1;
      updateDimensionUI(dim);
      renderActivePills();
      fetchScores();
    });
  });

  const judgeModeToggleEl = document.getElementById('judgeModeToggle');
  const judgeFocusResetEl = document.getElementById('judgeFocusReset');
  if (judgeModeToggleEl) {
    judgeModeToggleEl.addEventListener('click', () => {
      state.judgeGroupMode = state.judgeGroupMode === 'caption' ? 'alpha' : 'caption';
      if (state.judgeGroupMode !== 'caption') {
        state.judgeFocusCaption = '';
      }
      const isCaption = state.judgeGroupMode === 'caption';
      judgeModeToggleEl.classList.toggle('active', isCaption);
      judgeModeToggleEl.textContent = isCaption ? 'By Caption' : 'A–Z';
      syncJudgeSubbar();
      renderDropdownList('judges');
    });
  }
  if (judgeFocusResetEl) {
    judgeFocusResetEl.addEventListener('click', () => {
      state.judgeFocusCaption = '';
      syncJudgeSubbar();
      renderDropdownList('judges');
    });
  }

  document.addEventListener('click', closeAllDropdowns);
}

function closeAllDropdowns() {
  filterBarEl.querySelectorAll('.dropdown.open').forEach((dropdown) => {
    dropdown.classList.remove('open');
    const btn = dropdown.querySelector('.dropdown-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  });
}

function renderJudgeTagsHtml(judgeName) {
  const entries = getJudgeEntries(judgeName);
  if (!entries.length) return '';

  const allCaptionsTitle = entries.map((e) => e.name).join(', ');
  const groupTitleAttr = entries.length >= 2 ? ` title="${escapeHtml(allCaptionsTitle)}"` : '';

  if (entries.length === 1) {
    const entry = entries[0];
    const label = entry.code || entry.name;
    return `<span class="judge-caption-tags"><span class="judge-tag" title="${escapeHtml(entry.name)}">${escapeHtml(label)}</span></span>`;
  }

  if (entries.length === 2) {
    const tags = entries.map((entry) => {
      const label = entry.code || entry.name;
      return `<span class="judge-tag" title="${escapeHtml(allCaptionsTitle)}">${escapeHtml(label)}</span>`;
    });
    return `<span class="judge-caption-tags"${groupTitleAttr}>${tags.join('')}</span>`;
  }

  const first = entries[0];
  const firstLabel = first.code || first.name;
  const remaining = entries.length - 1;
  return `
    <span class="judge-caption-tags"${groupTitleAttr}>
      <span class="judge-tag" title="${escapeHtml(allCaptionsTitle)}">${escapeHtml(firstLabel)}</span>
      <span class="judge-tag" title="${escapeHtml(allCaptionsTitle)}">+${remaining}</span>
    </span>
  `;
}

function renderJudgeItemHtml(judgeName, selectedSet) {
  const checked = selectedSet.has(judgeName) ? 'checked' : '';
  return `
    <label class="dropdown-item" title="${escapeHtml(judgeName)}">
      <input type="checkbox" value="${escapeHtml(judgeName)}" ${checked} />
      <span class="judge-name" title="${escapeHtml(judgeName)}">${escapeHtml(judgeName)}</span>
      ${renderJudgeTagsHtml(judgeName)}
    </label>
  `;
}

function bindCheckboxSync(listEl, dim, selectedSet) {
  listEl.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
    checkbox.addEventListener('change', (e) => {
      const val = e.target.value;
      if (e.target.checked) {
        selectedSet.add(val);
      } else {
        selectedSet.delete(val);
      }

      if (dim === 'judges') {
        listEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
          if (cb.value === val) cb.checked = e.target.checked;
        });
      }

      state.page = 1;
      updateBadge(dim);
      renderActivePills();
      fetchScores();
    });
  });
}

function renderDropdownList(dim) {
  const listEl = filterBarEl.querySelector(`[data-list="${dim}"]`);
  if (!listEl) return;

  const query = state.search[dim];
  const allOptions = state.options[dim] || [];
  const selectedSet = state.selected[dim];

  if (dim === 'judges') {
    syncJudgeSubbar();
  }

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
        if (entry.code) {
          captionCodes.get(entry.name).add(String(entry.code).toLowerCase());
        }
      }
    }

    const matchingCaptions = new Set();
    let otherMatchesQuery = false;

    if (query) {
      for (const captionName of groups.keys()) {
        const nameMatch = captionName.toLowerCase().includes(query);
        const codeMatch = [...(captionCodes.get(captionName) || [])].some((c) => c.includes(query));
        if (nameMatch || codeMatch) {
          matchingCaptions.add(captionName);
        }
      }
      if ('other'.includes(query) && ungrouped.length) {
        otherMatchesQuery = true;
      }
    }

    const focusedCaption = state.judgeFocusCaption;
    const hasCaptionSearchMatch = matchingCaptions.size > 0 || otherMatchesQuery;

    const sortedCaptions = [...groups.keys()]
      .filter((name) => {
        if (focusedCaption && name !== focusedCaption) return false;
        if (!query) return true;
        if (hasCaptionSearchMatch) {
          if (matchingCaptions.has(name)) return true;
          return groups.get(name).some((j) => j.toLowerCase().includes(query));
        }
        return groups.get(name).some((j) => j.toLowerCase().includes(query));
      })
      .sort((a, b) => a.localeCompare(b));

    const sections = sortedCaptions.map((captionName) => {
      const captionMatched = query && matchingCaptions.has(captionName);
      const judgesInCaption = groups.get(captionName).filter((j) => {
        if (!query) return true;
        if (captionMatched) return true;
        return j.toLowerCase().includes(query);
      });
      const isFocused = focusedCaption === captionName;

      return `
        <button
          type="button"
          class="dropdown-group-header${isFocused ? ' focused' : ''}"
          data-focus-caption="${escapeHtml(captionName)}"
          title="${isFocused ? 'Click to show all captions' : 'Click to show only this caption'}"
        >
          <span>${escapeHtml(captionName)}</span>
          <span class="dropdown-group-count">${judgesInCaption.length}</span>
        </button>
        ${judgesInCaption.map((j) => renderJudgeItemHtml(j, selectedSet)).join('')}
      `;
    });

    const filteredUngrouped = ungrouped.filter((j) => {
      if (!query) return true;
      return otherMatchesQuery || j.toLowerCase().includes(query);
    });

    if (filteredUngrouped.length && (!focusedCaption || focusedCaption === '__OTHER__')) {
      const isFocused = focusedCaption === '__OTHER__';
      sections.push(`
        <button
          type="button"
          class="dropdown-group-header${isFocused ? ' focused' : ''}"
          data-focus-caption="__OTHER__"
          title="${isFocused ? 'Click to show all captions' : 'Click to show only uncategorized judges'}"
        >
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
        listEl.scrollTop = 0;
        renderDropdownList('judges');
      });
    });

    bindCheckboxSync(listEl, dim, selectedSet);
    return;
  }

  const filtered = query
    ? allOptions.filter((opt) => String(opt).toLowerCase().includes(query))
    : allOptions;

  if (!filtered.length) {
    listEl.innerHTML = `<div class="dropdown-empty">No matches</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((opt) => {
      const strVal = String(opt);
      if (dim === 'judges') {
        return renderJudgeItemHtml(strVal, selectedSet);
      }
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

  const colgroupHtml = `<colgroup>${columns
    .map((col) => `<col style="width: ${escapeHtml(col.width || 'auto')}" />`)
    .join('')}</colgroup>`;

  tableHeadEl.innerHTML = `
    ${colgroupHtml}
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

  if (!rowsToRender.length) {
    tableBodyEl.innerHTML = `<tr><td colspan="${columns.length}" class="empty-state">No scores matched the selected filters.</td></tr>`;
    return;
  }

  if (state.showCaptionColumns) {
    tableBodyEl.innerHTML = rowsToRender
      .map((r) => `
        <tr>
          <td title="${escapeHtml(r.year)}">${escapeHtml(r.year)}</td>
          <td title="${escapeHtml(formatDate(r.date))}">${escapeHtml(formatDate(r.date))}</td>
          <td class="tournament-cell" title="${escapeHtml(r.tournament)}"><span>${escapeHtml(r.tournament)}</span></td>
          <td title="${escapeHtml(r.corps_name)}">${escapeHtml(r.corps_name)}</td>
          <td title="${escapeHtml(r.caption_name || '—')}">${escapeHtml(r.caption_name || '—')}</td>
          <td title="${escapeHtml(r.judge_name || '—')}">${escapeHtml(r.judge_name || '—')}</td>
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
          <td title="${escapeHtml(r.year)}">${escapeHtml(r.year)}</td>
          <td title="${escapeHtml(formatDate(r.date))}">${escapeHtml(formatDate(r.date))}</td>
          <td class="tournament-cell" title="${escapeHtml(r.tournament)}"><span>${escapeHtml(r.tournament)}</span></td>
          <td title="${escapeHtml(r.corps_name)}">${escapeHtml(r.corps_name)}</td>
          <td title="${escapeHtml(r.division_name || '—')}">${escapeHtml(r.division_name || '—')}</td>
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

  containerEl?.classList.toggle('caption-mode', state.showCaptionColumns);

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
    scheduleSearchSuggestions(e.target.value);
  });

  globalSearchInputEl.addEventListener('focus', (e) => {
    if (e.target.value.trim()) {
      scheduleSearchSuggestions(e.target.value);
    }
  });

  searchFormEl.addEventListener('submit', (e) => {
    e.preventDefault();
    addSearchFilter(globalSearchInputEl.value);
  });

  clearSearchBtnEl.addEventListener('click', () => {
    clearTimeout(suggestionTimer);
    globalSearchInputEl.value = '';
    globalSearchInputEl.focus();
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
    state.judgeFocusCaption = '';
    clearTimeout(suggestionTimer);
    state.selected.searches.clear();
    state.search.searches = '';
    globalSearchInputEl.value = '';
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
    }
    state.options.judgeCaptions =
      filters.judgeCaptions && typeof filters.judgeCaptions === 'object'
        ? filters.judgeCaptions
        : {};

    for (const { key } of DIMENSIONS) {
      renderDropdownList(key);
    }

    await fetchScores();
  } catch (err) {
    console.error('Failed to initialize filters:', err);
    statusTextEl.textContent = 'Failed to load filters';
  }
}

init();