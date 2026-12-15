import express from 'express';
import db from './db.js';

const app = express();
const PORT = 3000;

app.use(express.static('public'));

// Complex query endpoint: Get stats per corps for a given season
app.get('/api/stats/season/:year', (req, res) => {
  const year = parseInt(req.params.year, 10);

  const query = db.prepare(`
    SELECT 
      c.name AS corps_name,
      c.division,
      COUNT(p.id) AS shows_performed,
      ROUND(MAX(p.total_score), 3) AS high_score,
      ROUND(AVG(p.total_score), 3) AS avg_score,
      ROUND(MAX(p.general_effect), 3) AS peak_ge,
      ROUND(MAX(p.music), 3) AS peak_music
    FROM performances p
    JOIN corps c ON p.corps_id = c.id
    JOIN events e ON p.event_id = e.id
    WHERE e.season = ?
    GROUP BY c.id
    ORDER BY high_score DESC
  `);

  const results = query.all(year);
  res.json(results);
});

// Lookup all tournaments for a specific corps in a season
app.get('/api/corps/:corpsName/season/:year', (req, res) => {
  const { corpsName, year } = req.params;

  const query = db.prepare(`
    SELECT e.event_date, e.name AS event_name, p.rank, p.total_score
    FROM performances p
    JOIN corps c ON p.corps_id = c.id
    JOIN events e ON p.event_id = e.id
    WHERE c.name LIKE ? AND e.season = ?
    ORDER BY e.event_date ASC
  `);

  res.json(query.all(`%${corpsName}%`, parseInt(year, 10)));
});

app.listen(PORT, () => {
  console.log(`DCI Stats server running at http://localhost:${PORT}`);
});
