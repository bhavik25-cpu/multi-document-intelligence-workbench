import type { Request, Response } from 'express';
import { app } from './app';

// Database initialization lives in app middleware so every serverless entrypoint
// (including Vercel's Express adapter) runs it before serving API endpoints.
export default function handler(req: Request, res: Response): void {
  app(req, res);
}
