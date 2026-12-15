import { DatabaseSync } from 'node:sqlite';
import fs from 'fs';
import path from 'path';

const db = new DatabaseSync('dci.db');
db.exec('PRAGMA journal_mode = WAL;');

const schema = fs.readFileSync(path.resolve('schema.sql'), 'utf-8');
db.exec(schema);

export default db;