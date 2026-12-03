import { pool } from './pool';

// Keep the production schema in TypeScript so Vercel's function bundler always
// includes it. Every statement is idempotent so cold starts and retries are safe.
const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    char_count INTEGER NOT NULL DEFAULT 0,
    extracted_text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS analysis_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prompt TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'mock',
    summary TEXT NOT NULL,
    limitations JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS findings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    analysis_id UUID NOT NULL REFERENCES analysis_runs(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'medium',
    evidence JSONB NOT NULL DEFAULT '[]'::jsonb
  )`,
  'CREATE INDEX IF NOT EXISTS idx_documents_created_at ON documents(created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_findings_analysis_id ON findings(analysis_id)'
];

export async function initializeDatabase(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialize concurrent initializations from serverless cold starts.
    await client.query('SELECT pg_advisory_xact_lock(734921001)');
    for (const statement of schemaStatements) {
      await client.query(statement);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
