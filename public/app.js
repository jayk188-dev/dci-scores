async function loadSeasonStats() {
  const year = document.getElementById('seasonSelect').value;
  const tbody = document.querySelector('#statsTable tbody');
  tbody.innerHTML = '<tr><td colspan="7">Loading...</td></tr>';

  const res = await fetch(`/api/stats/season/${year}`);
  const data = await res.json();

  if (!data.length) {
    tbody.innerHTML = '<tr><td colspan="7">No data found for this season. Run `npm run ingest` first.</td></tr>';
    return;
  }

  tbody.innerHTML = data.map(row => `
    <tr>
      <td><strong>${row.corps_name}</strong></td>
      <td>${row.division}</td>
      <td>${row.shows_performed}</td>
      <td>${row.high_score}</td>
      <td>${row.avg_score}</td>
      <td>${row.peak_ge}</td>
      <td>${row.peak_music}</td>
    </tr>
  `).join('');
}

document.getElementById('loadBtn').addEventListener('click', loadSeasonStats);
loadSeasonStats();
