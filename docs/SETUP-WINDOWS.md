# Windows setup

Requirements: Node.js 20+, npm 10+, and PostgreSQL 14+ or Docker Desktop.

1. Extract the project and open it in VS Code.
2. Run `npm install` in the project root.
3. Copy the environment file: `Copy-Item backend/.env.example backend/.env`.
4. Update `DATABASE_URL` in `backend/.env` to match your local PostgreSQL credentials, or run `npm run db:up` to start the included PostgreSQL container.
5. Run `npm run dev`.
6. Open http://localhost:5173. Backend health: http://localhost:4000/api/health.

Run `npm test` and `npm run build` to test and build the project. Do not commit `backend/.env`.