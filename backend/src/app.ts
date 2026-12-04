import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import { initializeDatabase } from './db/init';
import { pool } from './db/pool';
import { documentsRouter } from './routes/documents';
import { analysesRouter } from './routes/analyses';
import { DocumentProcessingError } from './services/documentExtractor';

export const app = express();
let databaseInitialization: Promise<void> | undefined;

app.use(async (req, res, next) => {
  if (!req.path.startsWith('/api/')) return next();
  if (!process.env.DATABASE_URL) {
    return res.status(503).json({ status: 'error', database: 'not_configured', error: 'DATABASE_URL is not configured.' });
  }
  try {
    databaseInitialization ??= initializeDatabase();
    await databaseInitialization;
    return next();
  } catch (error) {
    databaseInitialization = undefined;
    console.error('Database schema initialization failed:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(503).json({ status: 'error', database: 'schema_initialization_failed', error: 'Database schema initialization failed. Check the production function logs.' });
  }
});

app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173',
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
  credentials: false
}));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected', schema: 'ready' });
  } catch {
    res.status(503).json({ status: 'error', database: 'disconnected' });
  }
});
app.use('/api/documents', documentsRouter);
app.use('/api/analyses', analysesRouter);

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return res.status(tooLarge ? 413 : 400).json({
      error: tooLarge ? 'The file exceeds the configured upload size limit.' : 'The upload exceeded the configured file or multipart limit.',
      code: error.code
    });
  }
  if (error instanceof DocumentProcessingError) {
    return res.status(error.statusCode).json({ error: error.message, code: error.code });
  }
  if (error instanceof SyntaxError && 'body' in error) {
    return res.status(400).json({ error: 'Request body contains invalid JSON.', code: 'INVALID_JSON' });
  }
  console.error(error instanceof Error ? error.message : 'Unknown request error');
  return res.status(500).json({ error: 'An unexpected server error occurred. Please retry or contact the application owner.' });
});

export default app;
