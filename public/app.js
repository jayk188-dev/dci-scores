const DIMENSIONS = [
  { key: 'years', label: 'Years' },
  { key: 'corps', label: 'Corps' },
  { key: 'tournaments', label: 'Tournaments' },
  { key: 'captions', label: 'Captions' },
  { key: 'judges', label: 'Judges' },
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
  limit: 250,
};

const filterBarEl = document.getElementById('filterBar');
const activePillsEl = document.getElementById('activePills');
const statusTextEl = document.getElementById('statusText');
const limitSelectEl = document.getElementById('limitSelect');
const clearAllBtnEl = document.getElementById('clearAllBtn');
const tableHeadEl = document.getElementById('tableHead');
const tableBodyEl = document.getElementById('tableBody');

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

  // Cap visible DOM checkboxes to 200 at a time so large lists stay instant; typing narrows further
  const visible = filtered.slice(0, 200);
  const selectedSet = state.selected[dim];

  listEl.innerHTML = visible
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
      updateDimensionUI(dim);
      renderActivePills();
      fetchScores();
    });
  });
}

function renderTable(rows, showCaptionColumns) {
  if (showCaptionColumns) {
    tableHeadEl.innerHTML = `
      <tr>
        <th>Year</th>
        <th>Date</th>
        <th>Tournament</th>
        <th>Corps</th>
        <th>Caption</th>
        <th>Judge</th>
        <th class="num">Caption Score</th>
        <th class="num">Caption Rank</th>
        <th class="num">Total Score</th>
        <th class="num">Overall Rank</th>
      </tr>
    `;
  } else {
    tableHeadEl.innerHTML = `
      <tr>
        <th>Year</th>
        <th>Date</th>
        <th>Tournament</th>
        <th>Corps</th>
        <th>Division</th>
        <th>Round</th>
        <th class="num">Total Score</th>
        <th class="num">Rank</th>
      </tr>
    `;
  }

  if (!rows.length) {
    const colSpan = showCaptionColumns ? 10 : 8;
    tableBodyEl.innerHTML = `<tr><td colspan="${colSpan}" class="empty-state">No scores matched the selected filters.</td></tr>`;
    return;
  }

  if (showCaptionColumns) {
    tableBodyEl.innerHTML = rows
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
    tableBodyEl.innerHTML = rows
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

  const showCaptionColumns =
    state.selected.captions.size > 0 || state.selected.judges.size > 0;

  statusTextEl.textContent = 'Querying...';

  try {
    const res = await fetch(`/api/scores?${params.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    renderTable(data.rows || [], showCaptionColumns);
    statusTextEl.textContent = `Showing ${data.count} ${data.count === 1 ? 'result' : 'results'}`;
  } catch (err) {
    console.error('Failed to fetch scores:', err);
    statusTextEl.textContent = 'Error loading scores';
  }
}

async function init() {
  buildDropdowns();

  limitSelectEl.addEventListener('change', (e) => {
    state.limit = Number.parseInt(e.target.value, 10) || 250;
    fetchScores();
  });

  clearAllBtnEl.addEventListener('click', () => {
    for (const { key } of DIMENSIONS) {
      state.selected[key].clear();
      state.search[key] = '';
      const input = filterBarEl.querySelector(`[data-search="${key}"]`);
      if (input) input.value = '';
      updateDimensionUI(key);
    }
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