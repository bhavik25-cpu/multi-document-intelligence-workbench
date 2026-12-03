# Multi-Document Intelligence Workbench

This repository contains the source project. See \`docs/SETUP-WINDOWS.md\` for local setup instructions. The application uses a React + Vite frontend, an Express + TypeScript backend, and PostgreSQL persistence.

## AI analysis provider

The backend supports OpenRouter chat completions and a deterministic mock provider. To enable real LLM analysis:

1. Create an API key at https://openrouter.ai/keys.
2. Add \`OPENROUTER_API_KEY\` to \`backend/.env\` for local development, or to the backend project's server-side environment variables in Vercel for production.
3. Set \`OPENROUTER_MODEL=openrouter/free\` to use OpenRouter's free-model router. You can also select a specific model ID available to your account.
4. Leave \`AI_PROVIDER=auto\` to use OpenRouter whenever a key is configured. Without a key, the app uses the mock provider. Set \`AI_PROVIDER=mock\` to force mock analysis.

Never place the OpenRouter key in frontend code or any \`VITE_*\` variable. The key is read only by the Express backend. OpenRouter free models have usage and availability limits; see https://openrouter.ai/pricing.

The LLM receives the extracted text supplied for the selected documents and the user's analysis instruction. Input size is capped by \`OPENROUTER_MAX_TOTAL_CHARS\` and \`OPENROUTER_MAX_DOCUMENT_CHARS\`. The backend validates model-provided evidence quotes against the stored source text before returning them. AI findings may still be incomplete or incorrect, so review important conclusions against the originals.

## Source tree

The backend, frontend, tests, sample documents, CI workflow, and Windows setup instructions are included in this repository. Copy \`backend/.env.example\` to \`backend/.env\` and edit the database credentials and optional OpenRouter key before running locally. Run \`npm install\`, \`npm run dev\`, \`npm test\`, and \`npm run build\` as appropriate.
