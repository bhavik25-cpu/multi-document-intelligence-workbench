import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import { documentsRouter } from './routes/documents';
import { analysesRouter } from './routes/analyses';

export const app = express();
app.use((req, res, next) => {
  if (!process.env.DATABASE_URL && req.path.startsWith('/api/')) {
    res.status(503).json({
      status: 'error',
      database: 'not_configured',
      error: 'The production DATABASE_URL environment variable has not been configured.'
    });
    return;
  }
  next();
});
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', async (_req, res) => {
  const { pool } = await import('./db/pool');
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'error', database: 'disconnected' });
  }
});
app.use('/api/documents', documentsRouter);
app.use('/api/analyses', analysesRouter);

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof multer.MulterError) return res.status(400).json({ error: error.message });
  console.error(error);
  return res.status(500).json({ error: 'Internal server error' });
});

export default app;
