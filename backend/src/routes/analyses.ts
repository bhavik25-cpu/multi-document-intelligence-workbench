import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool';
import { createAnalysisProvider } from '../services/analyzer';

export const analysesRouter = Router();
const requestSchema = z.object({
  documentIds: z.array(z.string().uuid()).min(1).max(10).refine((ids) => new Set(ids).size === ids.length, 'Document IDs must be unique.'),
  prompt: z.string().trim().min(3).max(2000)
});
const provider = createAnalysisProvider();

analysesRouter.post('/', async (req, res, next) => {
  try {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid request.', details: parsed.error.flatten() });
    const { documentIds, prompt } = parsed.data;
    const docs = await pool.query(
      'SELECT id, filename, extracted_text FROM documents WHERE id = ANY($1::uuid[])',
      [documentIds]
    );
    if (docs.rows.length !== documentIds.length) return res.status(404).json({ error: 'One or more documents were not found.' });
    const result = await provider.analyze(docs.rows, prompt);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const run = await client.query(
        'INSERT INTO analysis_runs (prompt, provider, summary, limitations) VALUES ($1, $2, $3, $4) RETURNING id, created_at',
        [prompt, result.provider, result.summary, JSON.stringify(result.limitations)]
      );
      for (const fact of result.facts) {
        await client.query(
          'INSERT INTO extracted_facts (analysis_id, fact_key, fact_value, evidence) VALUES ($1, $2, $3, $4)',
          [run.rows[0].id, fact.key, fact.value, JSON.stringify(fact.evidence)]
        );
      }
      for (const finding of result.findings) {
        await client.query(
          'INSERT INTO findings (analysis_id, category, title, description, severity, evidence) VALUES ($1, $2, $3, $4, $5, $6)',
          [run.rows[0].id, finding.category, finding.title, finding.description, finding.severity, JSON.stringify(finding.evidence)]
        );
      }
      await client.query('COMMIT');
      res.status(201).json({ ...result, id: run.rows[0].id, createdAt: run.rows[0].created_at });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  } catch (error) { next(error); }
});

analysesRouter.get('/:id', async (req, res, next) => {
  try {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ error: 'Analysis ID must be a valid UUID.' });
    const run = await pool.query('SELECT * FROM analysis_runs WHERE id = $1', [id.data]);
    if (!run.rowCount) return res.status(404).json({ error: 'Analysis not found.' });
    const [findings, facts] = await Promise.all([
      pool.query('SELECT category, title, description, severity, evidence FROM findings WHERE analysis_id = $1 ORDER BY id', [id.data]),
      pool.query('SELECT fact_key AS key, fact_value AS value, evidence FROM extracted_facts WHERE analysis_id = $1 ORDER BY id', [id.data])
    ]);
    res.json({ ...run.rows[0], findings: findings.rows, facts: facts.rows });
  } catch (error) { next(error); }
});
