import type { Request, Response } from 'express';
import { app } from './app';
import { initializeDatabase } from './db/init';

let initialization: Promise<void> | undefined;

export default async function handler(req: Request, res: Response): Promise<void> {
  if (!process.env.DATABASE_URL) {
    res.status(503).json({
      status: 'error',
      database: 'not_configured',
      error: 'The production DATABASE_URL environment variable has not been configured.'
    });
    return;
  }

  try {
    initialization ??= initializeDatabase();
    await initialization;
  } catch (error) {
    initialization = undefined;
    console.error('Database initialization failed:', error instanceof Error ? error.message : 'Unknown error');
    res.status(503).json({ status: 'error', database: 'disconnected' });
    return;
  }

  app(req, res);
}
