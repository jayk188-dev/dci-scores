import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DB_PATH = path.resolve(process.cwd(), 'dci.db');
const OUT_PATH = path.resolve(process.cwd(), 'dump.sql');

const db = new DatabaseSync(DB_PATH, { readOnly: true });

function sqlLiteral(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : 'NULL';
  }
  if (val instanceof Uint8Array) {
    return `X'${Buffer.from(val).toString('hex')}'`;
  }
  return `'${String(val).replaceAll("'", "''")}'`;
}

const tables = db
  .prepare(`
    SELECT name, sql
    FROM sqlite_master
    WHERE type = 'table'
      AND name NOT LIKE 'sqlite_%'
    ORDER BY name ASC
  `)
  .all();

const lines = ['PRAGMA foreign_keys=OFF;'];

for (const table of tables) {
  if (!table.sql) continue;
  lines.push(`${table.sql.trim()};`);

  const info = db.prepare(`PRAGMA table_info("${table.name.replaceAll('"', '""')}")`).all();
  const cols = info.map((c) => `"${String(c.name).replaceAll('"', '""')}"`);
  if (!cols.length) continue;

  const rows = db.prepare(`SELECT * FROM "${table.name.replaceAll('"', '""')}"`).all();
  for (const row of rows) {
    const vals = info.map((c) => sqlLiteral(row[c.name]));
    lines.push(`INSERT INTO "${table.name.replaceAll('"', '""')}" (${cols.join(', ')}) VALUES (${vals.join(', ')});`);
  }
}

const indexes = db
  .prepare(`
    SELECT sql
    FROM sqlite_master
    WHERE type = 'index'
      AND sql IS NOT NULL
    ORDER BY name ASC
  `)
  .all();

for (const idx of indexes) {
  lines.push(`${idx.sql.trim()};`);
}

lines.push('PRAGMA foreign_keys=ON;');
fs.writeFileSync(OUT_PATH, `${lines.join('\n')}\n`, 'utf8');
db.close();

console.log(`Wrote ${OUT_PATH} (${tables.length} tables)`);
