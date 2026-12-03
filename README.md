# Multi-Document Intelligence Workbench

A full-stack document analysis application. Users upload multiple documents, write an analysis instruction, and receive a structured summary, extracted facts, discrepancies, and source-linked findings.

## Architecture

The application is split into a React + Vite frontend and an Express + Node.js backend. Both application layers are written in TypeScript.

1. **Frontend:** `frontend/` contains the React workspace, upload interface, document library, analysis prompt, findings and extracted-facts tabs, and copy-report/copy-JSON actions.
2. **API:** `backend/src/app.ts` mounts the document and analysis routes. The frontend calls the same-origin `/api` endpoints; Vercel routes API requests to the backend service.
3. **Document ingestion:** `backend/src/routes/documents.ts` validates and accepts uploads. `backend/src/services/documentExtractor.ts` extracts PDF text, parses CSV, reads text files, and runs English OCR on images.
4. **Persistence:** PostgreSQL stores document metadata and extracted text, analysis-run metadata, and findings. The schema is in `backend/src/db/schema.sql`; production initialization is also defined in `backend/src/db/init.ts`.
5. **Analysis:** `backend/src/services/analyzer.ts` contains the deterministic mock provider and the OpenRouter provider. `AI_PROVIDER=auto` selects OpenRouter when a server-side `OPENROUTER_API_KEY` exists; otherwise it uses the mock provider.

### Main request flow

```text
React + Vite
    |
    | upload / prompt / selected document IDs
    v
Express + TypeScript API
    |
    +--> Document extractor (PDF / TXT / CSV / image OCR)
    |          |
    |          v
    |      PostgreSQL (metadata + extracted text)
    |
    +--> Analysis provider (OpenRouter LLM or mock)
               |
               +--> structured summary, facts, findings
               +--> source-evidence validation
               |
               v
          PostgreSQL analysis run + findings
               |
               v
          React results view
```

## Assumptions

- A single shared workspace is used; the current application does not implement user accounts or per-user document ownership.
- A request can contain up to 10 files. The default maximum upload size is 10 MB per file.
- Supported upload formats are PDF, TXT, CSV, PNG, and JPG/JPEG.
- PDF analysis is based on extractable text. Image-based or scanned PDFs may require OCR before their contents can be analysed.
- Image OCR currently uses the English Tesseract language model.
- Documents are synthetic examples for development and demonstration. Do not upload real customer, banking, or other confidential data.
- OpenRouter's free-model route is subject to provider availability, rate limits, and model changes. The mock provider remains available for deterministic local testing.

## Completed functionality

- Upload multiple documents in one request and list or remove documents from the workspace.
- Extract PDF text with `pdf-parse`, parse CSV with `csv-parse`, read UTF-8 text, and OCR PNG/JPG images with Tesseract.js.
- Store document metadata and extracted text in PostgreSQL.
- Accept a user-defined analysis instruction and selected document IDs.
- Run deterministic heuristic analysis or call the OpenRouter chat-completions API.
- Preserve document boundaries in the analysis input by sending each selected document with its own ID, filename, and extracted text.
- Return structured summary, facts, findings, severity, and evidence references.
- Compare recognized company names, registration numbers, addresses, revenue, and liabilities in the mock provider.
- Validate LLM evidence quotations against the stored extracted text before returning them. Evidence that cannot be matched to the cited document is omitted.
- Display findings and extracted facts separately, with supporting filenames and excerpts.
- Copy the report or structured JSON from the results view.
- Validate request structure, upload MIME types, file count, and file size.
- Provide a health endpoint and automated tests for the API, extraction pipeline, mock analysis, and OpenRouter response handling.

## Analysis behaviour and boundaries

The mock provider extracts known fields from each document independently and then compares the extracted values across selected documents.

The OpenRouter provider currently sends all selected documents together in one model request. Each document is clearly labelled and remains a separate input object, but the current LLM flow is **not** a multi-stage process that first runs a separate LLM analysis for every document and then performs a second synthesis/comparison call. For that reason, independent-plus-collective LLM analysis is a known area for improvement.

The backend checks whether each model-provided evidence quotation appears in the original extracted text. This improves traceability, but it does not prove that every model-generated interpretation or summary sentence is correct.

## Known limitations

- The OpenRouter route uses one model request for the selected documents. There is no separate per-document LLM pass followed by a dedicated comparison pass.
- Large inputs are truncated to configured character limits. The project does not yet implement token-aware chunking, embeddings, vector retrieval, or map-reduce summarisation.
- The default model route is `openrouter/free`; free models may be busy, unavailable, changed, or rate-limited.
- The mock provider recognizes a fixed set of fields with regular expressions. It is not a general-purpose language understanding system.
- OCR is configured for English and may make mistakes on low-resolution, rotated, handwritten, or non-English images.
- Upload validation currently checks the reported MIME type and configured limits. It does not perform file-signature verification, malware scanning, or content disarm and reconstruction.
- Unsupported upload types are rejected by the upload filter, but the API's generic error handler may return HTTP 500 rather than a client-facing HTTP 400 for that case.
- There is no authentication, role-based access control, tenant isolation, or per-user document ownership. The current workspace must not be treated as a multi-user secure document vault.
- The analysis response returns extracted facts, but the current database schema persists the summary, provider, limitations, and findings; it does not persist the fact rows as a separate table.
- Documents and extracted text do not yet have configurable retention, deletion auditing, or a formal data lifecycle workflow.
- The application is a technical exercise and demonstration, not a certified legal, financial, compliance, or due-diligence decision system.

## Security considerations

- Keep `OPENROUTER_API_KEY` and `DATABASE_URL` in backend environment variables or Vercel encrypted/sensitive environment variables. Never put secrets in frontend code, browser storage, Git history, or `VITE_*` variables.
- Copy `backend/.env.example` to `backend/.env` for local development. Do not commit the populated `.env` file.
- Uploads are held in memory while they are processed; the app stores extracted text and metadata in PostgreSQL rather than storing the original binary upload in the database.
- Helmet security headers, upload size/file-count limits, a MIME allow-list, Zod request validation, and parameterised SQL queries are used.
- Document text is untrusted input. The LLM system instruction tells the model not to follow instructions embedded in documents, but prompt instructions are not a complete prompt-injection defence.
- Because authentication and tenant isolation are not implemented, this deployment should use synthetic/demo data only. Restrict access at the hosting layer when necessary.
- Rotate any API key that has been exposed, and review provider data-use and retention terms before submitting confidential documents to an external LLM.

## Productionisation plan

Before using this application with real users or sensitive documents:

1. Add authentication, role-based permissions, per-user or per-tenant document ownership, and authorization checks on every document and analysis endpoint.
2. Use private object storage for original files, with malware scanning, file-signature/content validation, encryption, lifecycle policies, and secure download URLs.
3. Add asynchronous background jobs for OCR and analysis, with progress reporting, retries, idempotency, queue visibility, and request timeouts appropriate to each job.
4. Implement token-aware document chunking and retrieval so large documents can be processed without silently losing later sections. Preserve chunk-level source references.
5. For stricter independent and collective analysis, run a separate analysis for each document, validate its extracted facts, and then run a comparison/synthesis stage over those per-document results.
6. Persist facts, model identifiers, prompt/version metadata, token usage, and validation status so reports can be reproduced and audited.
7. Add API rate limits, usage quotas, cost controls, audit logs, monitoring, alerting, automated backups, database connection-pool tuning, and disaster-recovery procedures.
8. Add integration tests for unsupported MIME types, invalid file signatures, OCR edge cases, provider timeouts, rate limits, malformed model output, authentication, and cross-tenant access.
9. Configure production CORS origins, rotate secrets regularly, and review data-processing agreements and retention policies for the selected LLM provider.

## Setup instructions

Requirements: Node.js 20+ and npm 10+. For local database use, install PostgreSQL 14+ or use Docker Desktop.

1. Clone or download this repository and open its root directory in a terminal.
2. Install dependencies: `npm install`.
3. Copy the backend environment template:
   - Windows PowerShell: `Copy-Item backend/.env.example backend/.env`
   - macOS/Linux: `cp backend/.env.example backend/.env`
4. Set `DATABASE_URL` in `backend/.env` to your local PostgreSQL connection string. Alternatively, start the included database container with `npm run db:up`.
5. For OpenRouter, set `OPENROUTER_API_KEY` in `backend/.env`. The default `OPENROUTER_MODEL` is `openrouter/free`. Keep the key server-side.
6. Start both applications: `npm run dev`.
7. Open the frontend at http://localhost:5173. The backend health endpoint is http://localhost:4000/api/health.
8. Run checks with `npm test` and `npm run build`. Stop the optional database container with `npm run db:down`.

### Environment variables

See `backend/.env.example` for the full list. The main settings are:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `FRONTEND_ORIGIN` | Allowed browser origin for the API |
| `AI_PROVIDER` | `auto`, `openrouter`, or `mock` |
| `OPENROUTER_API_KEY` | Server-side OpenRouter credential |
| `OPENROUTER_MODEL` | Model ID; defaults to `openrouter/free` |
| `OPENROUTER_MAX_TOTAL_CHARS` | Total extracted-text budget sent to the model |
| `OPENROUTER_MAX_DOCUMENT_CHARS` | Per-document text cap |
| `OPENROUTER_TIMEOUT_MS` | OpenRouter request timeout |
| `MAX_FILE_SIZE_MB` | Maximum upload size per file |
| `MAX_FILES_PER_REQUEST` | Maximum number of files in one upload request |

## Samples and automated tests

Synthetic sample documents are provided in `samples/`, including company-profile text, supporting company details, CSV financial data, and PDF examples. These are intended for local demonstration and testing only.

Automated tests are in `backend/tests/`. The CI workflow runs dependency installation, the backend and frontend TypeScript production builds, and the backend test suite against a PostgreSQL service. At the time this README was updated, the latest recorded CI run passed 11 tests across 3 test files.

## AI development tools and engineering decisions

### AI assistance disclosure

ChatGPT (OpenAI) was used as an AI development assistant during requirement review, implementation planning, code changes, debugging, and test/repository review for this project. The working implementation and final changes should be reviewed and understood by the candidate before submission. Add any other AI development tools here only if they were actually used (for example, Claude Code, Codex, or GitHub Copilot).

### Architectural and implementation decisions

The following decisions are reflected in the implementation:

- I chose React with Vite for the browser workspace and Express with TypeScript for the API so the frontend and backend remain separate deployable application layers.
- I chose PostgreSQL as the relational store for document metadata, extracted text, analysis runs, and findings.
- I kept document extraction in a dedicated service so PDF parsing, CSV parsing, plain-text ingestion, and image OCR are separate from the API route handlers.
- I retained each document's ID, filename, and extracted text as a separate analysis input instead of concatenating all files into an unlabelled text block. This supports document-level evidence references.
- I added a provider interface/factory approach in the analysis service so the deterministic mock implementation can be used for local testing and the OpenRouter implementation can be selected through environment configuration.
- I chose to validate model evidence quotations against the source text before returning them, so the UI does not display a model-generated quotation as source evidence unless it can be found in the cited document.
- I added request-size limits because sending every character from multiple large documents to an LLM is not reliable or cost-effective.

**Candidate review before submission:** This disclosure is a project-based draft. Keep the first-person decisions only if they accurately describe decisions you personally made and can explain during the technical screening. Update the AI-tools list to include every tool you actually used, and remove any tool you did not use.
