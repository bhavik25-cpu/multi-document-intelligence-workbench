import fs from 'node:fs';
import path from 'node:path';
import { pool } from './pool';

export async function initializeDatabase(): Promise<void> {
  const candidates = [
    path.join(__dirname, 'schema.sql'),
    path.join(process.cwd(), 'src/db/schema.sql'),
    path.join(process.cwd(), 'backend/src/db/schema.sql')
  ];
  const schemaPath = candidates.find((candidate) => fs.existsSync(candidate));
  if (!schemaPath) {
    throw new Error('Database schema file was not found in the deployment bundle.');
  }
  const schema = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(schema);
}
