import dotenv from 'dotenv';
dotenv.config();
import { app } from './app';
import { initializeDatabase } from './db/init';
import { pool } from './db/pool';

const port = Number(process.env.PORT ?? 4000);

initializeDatabase()
  .then(() => {
    app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
  })
  .catch(async (error) => {
    console.error('Database initialization failed:', error);
    await pool.end();
    process.exit(1);
  });

process.on('SIGINT', async () => { await pool.end(); process.exit(0); });
process.on('SIGTERM', async () => { await pool.end(); process.exit(0); });
