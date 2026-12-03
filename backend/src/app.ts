import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import { initializeDatabase } from './db/init';
import { pool } from './db/pool';
import { documentsRouter } from './routes/documents';
import { analysesRouter } from './routes/analyses';

export const app = express();

let databaseInitialization: Promise<void> | undefined;

app.use(async (req, res, next) => {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  if (!process.env.DATABASE_URL) {
    res.status(503).json({
      status: 'error',
      database: 'not_configured',
      error: 'The production DATABASE_URL environment variable has not been configured.'
    });
    return;
  }

  try {
    databaseInitialization ??= initializeDatabase();
    await databaseInitialization;
    next();
  } catch (error) {
    databaseInitialization = undefined;
    console.error('Database schema initialization failed:', error instanceof Error ? error.message : 'Unknown error');
    res.status(503).json({
      status: 'error',
      database: 'schema_initialization_failed',
      error: 'Database schema initialization failed. Check the production function logs.'
    });
  }
});

app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173' }));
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
  if (error instanceof multer.MulterError) return res.status(400).json({ error: error.message });
  console.error(error);
  return res.status(500).json({ error: error instanceof Error ? error.message : 'Internal server error' });
});

export default app;
