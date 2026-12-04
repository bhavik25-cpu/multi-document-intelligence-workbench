
# Multi-Document Intelligence Workbench

**INSIGHTDESK** is a full-stack document intelligence application. Upload several business documents, describe what you want to discover, and review a structured report containing a consolidated summary, extracted facts, discrepancies, missing-information observations, and source evidence.

The project uses React, TypeScript, Node.js/Express, PostgreSQL, document-parsing/OCR libraries, and an optional OpenRouter LLM integration. A deterministic mock analysis provider is included so the application can run without an LLM credential.

> **Project status:** Technical assignment / demonstration application. It is not a production-ready document vault or a certified legal, financial, compliance, or due-diligence system. Use synthetic or non-confidential documents only.

## Contents

- [Product overview](#product-overview)
- [Features](#features)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [How the application works](#how-the-application-works)
- [Requirements](#requirements)
- [Installation on Windows](#installation-on-windows)
- [Installation on macOS and Linux](#installation-on-macos-and-linux)
- [Environment configuration](#environment-configuration)
- [Run and use the application](#run-and-use-the-application)
- [Analysis providers](#analysis-providers)
- [Document extraction details](#document-extraction-details)
- [Database design](#database-design)
- [HTTP API reference](#http-api-reference)
- [Sample documents](#sample-documents)
- [Build, tests, and quality checks](#build-tests-and-quality-checks)
- [Deployment on Vercel](#deployment-on-vercel)
- [Troubleshooting](#troubleshooting)
- [Security and privacy](#security-and-privacy)
- [Assumptions and known limitations](#assumptions-and-known-limitations)
- [Productionisation roadmap](#productionisation-roadmap)
- [AI development tools and engineering decisions](#ai-development-tools-and-engineering-decisions)
- [Repository structure](#repository-structure)

---

## Product overview

InsightDesk is designed for reviewing a collection of related documents. Typical use cases include:

- Comparing information across an application form and supporting documents.
- Finding inconsistent company names, registration numbers, addresses, licence details, and financial values.
- Extracting key dates, obligations, financial figures, and other named facts.
- Identifying information that appears in one document but is not recognised in the others.
- Producing a consolidated report with references to the document that supports each result.

The user controls the analysis through a natural-language instruction. Example:

> Compare the company names, registration numbers, addresses, revenue and liabilities across all selected documents. Highlight conflicts and missing information. Cite the source document and quote the relevant text for every finding.

## Features

### Document workspace

- Upload multiple files in one operation using the file picker or drag-and-drop.
- View uploaded documents in a searchable library.
- Select one or more documents for an analysis.
- Remove a document from the workspace.
- Supported formats: PDF, TXT, CSV, PNG and JPG/JPEG.
- Default maximum: 10 files per upload request and 10 MB per file. These limits are configurable on the backend.

### Extraction pipeline

- PDF text extraction with pdf-parse v2.
- CSV parsing with csv-parse.
- UTF-8 plain-text ingestion.
- English OCR for PNG/JPG images with Tesseract.js.
- Extracted text and document metadata are stored in PostgreSQL for subsequent analysis.

### Analysis and reporting

- User-defined analysis prompt.
- OpenRouter LLM provider or deterministic mock provider.
- Structured response with summary, facts, findings, severity and evidence.
- Finding categories: discrepancy, missing_information, and observation.
- Evidence includes the source document ID, source filename and excerpt.
- OpenRouter evidence quotations are checked against the extracted text before they are returned.
- Results are displayed in separate Findings and Extracted facts tabs.
- Copy the consolidated report or copy the response as JSON.

### Engineering and operations

- React frontend and Express backend are separate application layers.
- TypeScript is used in both frontend and backend.
- PostgreSQL schema initialisation is automated and uses a transaction-level advisory lock.
- Zod validates analysis request payloads.
- Multer enforces upload size, file-count and MIME-type allow-list settings.
- Helmet adds common HTTP security headers.
- Automated tests run in GitHub Actions with a PostgreSQL service.

## Technology stack

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React 18, TypeScript, Vite | Workspace UI and user interaction |
| UI icons | Lucide React | Interface icons |
| Backend | Node.js, Express, TypeScript | REST API and orchestration |
| Validation | Zod, Multer | Request validation and upload limits |
| Database | PostgreSQL, pg | Document metadata, extracted text, analyses and findings |
| PDF | pdf-parse v2 | PDF text extraction |
| CSV | csv-parse | CSV parsing |
| Image OCR | Tesseract.js | English text recognition from images |
| LLM (optional) | OpenRouter Chat Completions API | Prompt-driven document interpretation |
| Testing | Vitest, Supertest | Unit and API integration tests |
| Hosting | Vercel | Frontend and backend deployment |

## Architecture

The frontend and backend are separate services in the same repository. In local development, Vite serves the frontend on port 5173 and proxies /api requests to Express on port 4000. In Vercel, vercel.json routes /api/* requests to the backend service and other routes to the frontend service.

### High-level architecture

```text
┌───────────────────────────────────────┐
│             React + Vite              │
│ Uploads | Document library | Prompt   │
│ Findings | Extracted facts | Copy     │
└───────────────────┬───────────────────┘
                    │ HTTP /api requests
                    ▼
┌───────────────────────────────────────┐
│        Express + TypeScript API       │
│                                       │
│  /api/health                          │
│  /api/documents                       │
│  /api/documents/upload                │
│  /api/analyses                        │
└─────────────┬─────────────────┬───────┘
              │                 │
              ▼                 ▼
┌──────────────────────┐  ┌────────────────────────┐
│ Document extraction  │  │ Analysis provider      │
│                      │  │                        │
│ PDF / TXT / CSV      │  │ OpenRouter LLM         │
│ PNG / JPG OCR        │  │ Deterministic mock     │
└──────────┬───────────┘  └────────────┬───────────┘
           │                           │
           ▼                           ▼
┌──────────────────────────────────────────────┐
│                  PostgreSQL                  │
│ documents | analysis_runs | findings         │
└──────────────────────────────────────────────┘
```

### Backend modules

| File | Responsibility |
|---|---|
| backend/src/app.ts | Express app, middleware, health endpoint, route mounting |
| backend/src/index.ts | Local development server startup and database initialisation |
| backend/src/server.ts | Vercel/serverless entry point |
| backend/src/routes/documents.ts | Document upload, list and delete endpoints |
| backend/src/routes/analyses.ts | Analysis request validation, provider invocation and result persistence |
| backend/src/services/documentExtractor.ts | PDF, CSV, text and image extraction |
| backend/src/services/analyzer.ts | Mock provider, OpenRouter provider and provider selection |
| backend/src/db/pool.ts | PostgreSQL connection pool |
| backend/src/db/init.ts | Idempotent runtime schema initialisation |
| backend/src/types/index.ts | Backend data types |

## How the application works

### 1. Upload and validate

The user selects or drops files into the workspace. The frontend sends the files as multipart/form-data to POST /api/documents/upload, using the multipart field name files.

The backend uses Multer memory storage. It checks the incoming MIME type against the supported allow-list and applies the configured file-size and file-count limits. Each accepted file is passed to the extraction service.

### 2. Extract text

The extraction service chooses a parser based on the file MIME type and/or filename extension:

1. PDF: PDFParse reads selectable PDF text.
2. CSV: csv-parse reads rows and converts each row to a text line.
3. PNG/JPG: Tesseract.js OCR recognises English text.
4. Text: the UTF-8 content is read as text.

If extraction succeeds and produces text, the backend stores the filename, MIME type, character count and extracted text in PostgreSQL. The original binary file is not stored in the database.

### 3. Select documents and write an instruction

The frontend refreshes the document library after upload. The user selects the documents to analyse and writes a prompt. The current API accepts between 1 and 10 document IDs and a prompt between 3 and 2,000 characters.

### 4. Run the selected analysis provider

The backend loads the selected rows from PostgreSQL and passes each document as a separate object containing its ID, filename and extracted text. It does not create an unlabelled concatenation of all source files.

Provider selection is controlled by AI_PROVIDER:

- auto: choose OpenRouter when OPENROUTER_API_KEY is configured; otherwise use the mock provider.
- openrouter: require and use the OpenRouter API key.
- mock: always use the deterministic rule-based provider.

**Important distinction:** the mock provider scans each document independently for a fixed set of fields and compares the extracted values across documents. The OpenRouter provider uses a two-stage LLM workflow. It analyses each selected document independently, splits long extracted text into overlapping chunks within configured per-document and total character budgets, validates each returned citation against that document, then sends only the separately identified per-document facts and summaries to a second collective comparison request. The synthesis stage returns cross-document discrepancies, missing information and a consolidated summary. Documents are never merged into one unstructured prompt.

### 5. Validate evidence and format the response

The OpenRouter provider requests JSON containing a summary, facts, findings and limitations. It accepts only the supported finding categories and severity values. For each fact or finding, it checks that the model's cited quote can be found in the extracted text of the document identified by documentId. Unsupported quotations or evidence-free items are omitted.

This quote check improves provenance, but it does not guarantee that every generated conclusion is correct. Users must verify important results against the original source documents.

### 6. Persist and display the result

The backend stores the analysis prompt, provider name, summary and limitations in analysis_runs. It persists extracted facts and their evidence in extracted_facts, and findings and their evidence in findings. GET /api/analyses/:id returns the saved facts and findings.

The frontend renders the consolidated summary, Findings tab and Extracted facts tab. The user can copy the report or JSON response.

---

## Requirements

Install the following before starting:

| Requirement | Version / notes |
|---|---|
| Node.js | 20 or later recommended; CI currently uses Node.js 22 |
| npm | 10 or later |
| PostgreSQL | 14 or later, or Docker Desktop with Docker Compose |
| Git | Required to clone the repository |
| OpenRouter account | Optional; needed only for real LLM analysis |
| Modern browser | Chrome, Edge, Firefox or Safari |

Check your versions:

```powershell
node --version
npm --version
git --version
docker --version
```

Docker is optional when PostgreSQL is already installed locally.

## Installation on Windows

The following steps use Windows 10/11, PowerShell and VS Code.

### Step 1 — Install required tools

Install:

- Node.js LTS: https://nodejs.org/
- Git: https://git-scm.com/download/win
- VS Code: https://code.visualstudio.com/
- Docker Desktop (optional): https://www.docker.com/products/docker-desktop/
- PostgreSQL (if you do not plan to use Docker): https://www.postgresql.org/download/windows/

After installation, close and reopen PowerShell so the updated PATH is loaded.

### Step 2 — Clone the repository

Open PowerShell and run:

```powershell
git clone https://github.com/bhavik25-cpu/multi-document-intelligence-workbench.git
cd multi-document-intelligence-workbench
```

Open the current directory in VS Code:

```powershell
code .
```

### Step 3 — Install project dependencies

Run this command from the repository root (the directory containing the root package.json):

```powershell
npm install
```

This repository uses npm workspaces. The root installation installs dependencies for the backend and frontend.

### Step 4 — Start PostgreSQL

Choose one of the following options.

#### Option A: Use Docker Desktop (recommended for a quick local setup)

1. Start Docker Desktop and wait until its engine is running.
2. From the repository root, run:

```powershell
npm run db:up
```

This starts the PostgreSQL 16 container defined in docker-compose.yml.

The development connection settings in docker-compose.yml are:

| Setting | Local value |
|---|---|
| Host | localhost |
| Port | 5432 |
| Database | document_workbench |
| Username | postgres |
| Password | postgres |

These credentials are for local development only. Do not use them for a public or production database.

Check that the container is running:

```powershell
docker ps
```

To stop the container later:

```powershell
npm run db:down
```

The named Docker volume preserves the local database files when the container is stopped. Do not delete the volume unless you intend to remove the local database data.

#### Option B: Use an existing PostgreSQL installation

1. Start the PostgreSQL Windows service.
2. Open pgAdmin or psql.
3. Create a database named document_workbench.
4. Keep the PostgreSQL username and password available for the next step.

Example using psql:

```powershell
psql -U postgres -h localhost -c "CREATE DATABASE document_workbench;"
```

If the database already exists, do not run the create command again. Use the existing database and put its credentials in DATABASE_URL.

### Step 5 — Create the backend environment file

From the repository root, run:

```powershell
Copy-Item backend/.env.example backend/.env
```

Open backend/.env in VS Code.

For the Docker Compose database, the local setting should be:

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/document_workbench
```

For an installed PostgreSQL database, replace the username, password, host, port and database name as appropriate.

### Step 6 — Configure the AI provider

You can start without an API key.

**Option 1: Mock mode (no API key)**

Set:

```env
AI_PROVIDER=mock
OPENROUTER_API_KEY=
```

The application uses fixed regular-expression patterns to recognise company name, revenue, registration number, address and liabilities. This is useful for local setup and predictable tests, but it is not a generative LLM.

**Option 2: OpenRouter LLM mode**

1. Create an API key at https://openrouter.ai/keys.
2. Add the key to backend/.env:

```env
AI_PROVIDER=auto
OPENROUTER_API_KEY=your_openrouter_api_key
OPENROUTER_MODEL=google/gemma-4-26b-a4b-it:free
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
```

3. Save the file and restart the backend if it was already running.

Keep this key private. Do not add it to frontend environment variables, React source code, or GitHub. OpenRouter free models have provider-specific availability and usage limits; free does not mean unlimited or guaranteed availability.

### Step 7 — Start the frontend and backend

From the repository root:

```powershell
npm run dev
```

The root command starts both workspaces:

| Service | Local address |
|---|---|
| React + Vite frontend | http://localhost:5173 |
| Express backend health | http://localhost:4000/api/health |

Keep this terminal open while using the application. Stop both services with Ctrl + C.

### Step 8 — Check that the backend is connected

Open this address in your browser:

http://localhost:4000/api/health

A successful response should look similar to:

```json
{
  "status": "ok",
  "database": "connected",
  "schema": "ready"
}
```

If the frontend says the API is offline, check that the backend terminal is running and that the database connection is correct.

### Step 9 — Open the application

Go to http://localhost:5173.

Upload one or more sample documents, write an analysis instruction, select the documents, and run an analysis. The detailed workflow is described in [Run and use the application](#run-and-use-the-application).

---

## Installation on macOS and Linux

The same root-level npm workspace commands are used on macOS and Linux.

1. Install Node.js 20+, npm 10+, Git, and either PostgreSQL 14+ or Docker.
2. Clone the repository:

```bash
git clone https://github.com/bhavik25-cpu/multi-document-intelligence-workbench.git
cd multi-document-intelligence-workbench
```

3. Install the workspaces:

```bash
npm install
```

4. Start PostgreSQL with Docker, if using the included configuration:

```bash
npm run db:up
```

5. Copy the environment template and edit it:

```bash
cp backend/.env.example backend/.env
```

6. Configure DATABASE_URL and, if using OpenRouter, OPENROUTER_API_KEY.
7. Start both services:

```bash
npm run dev
```

8. Open http://localhost:5173 and verify the backend at http://localhost:4000/api/health.

---

## Environment configuration

All runtime configuration is read by the backend. The committed template is backend/.env.example. A local backend/.env file is ignored by Git.

| Variable | Default | Description |
|---|---|---|
| PORT | 4000 | Local Express port |
| NODE_ENV | development | Runtime environment |
| FRONTEND_ORIGIN | http://localhost:5173 | CORS origin allowed by Express |
| DATABASE_URL | Local PostgreSQL URL in the example | PostgreSQL connection string |
| AI_PROVIDER | auto | auto, openrouter, or mock |
| OPENROUTER_API_KEY | Empty | Server-side OpenRouter API key |
| OPENROUTER_MODEL | google/gemma-4-26b-a4b-it:free | OpenRouter model ID or free-model router |
| OPENROUTER_BASE_URL | https://openrouter.ai/api/v1 | OpenRouter API base URL |
| OPENROUTER_MAX_TOTAL_CHARS | 120000 | Maximum combined extracted-text character budget processed across selected documents |
| OPENROUTER_MAX_DOCUMENT_CHARS | 60000 | Maximum per-document extracted-text character budget |
| OPENROUTER_TIMEOUT_MS | 90000 | Timeout per OpenRouter stage/chunk request in milliseconds |
| OPENROUTER_CHUNK_SIZE | 8000 | Target characters per independent document-analysis chunk, with overlap |
| MAX_FILE_SIZE_MB | 10 | Maximum upload size per file |
| MAX_FILES_PER_REQUEST | 10 | Maximum files accepted in one upload request |

### Provider selection behaviour

| AI_PROVIDER | Key configured? | Behaviour |
|---|---:|---|
| auto | Yes | Uses OpenRouter |
| auto | No | Uses mock analysis |
| openrouter | Yes | Uses OpenRouter |
| openrouter | No | Provider initialisation fails with a configuration error |
| mock | Either | Uses deterministic mock analysis |

After changing environment variables, restart the local backend. In Vercel, environment-variable changes apply to new deployments; redeploy the project after changing a variable.

---

## Run and use the application

1. **Check system status.** The header should report that the API/database is connected.
2. **Upload documents.** Drag files into the upload area or select them through the file picker. Multiple files can be uploaded together.
3. **Review the library.** Search filenames, select the documents to compare, or remove a document that should not be included.
4. **Write an instruction.** Describe exactly which information should be extracted or compared. Be clear about the fields, differences and missing information you care about.
5. **Run analysis.** The application sends the selected document IDs and prompt to the backend.
6. **Review the summary.** The results area shows the consolidated summary and identifies the provider used.
7. **Inspect findings.** The Findings tab shows discrepancies, missing-information items and observations, with source evidence where available.
8. **Inspect facts.** The Extracted facts tab shows key-value pairs and the source filenames.
9. **Copy the result.** Use Copy report for a readable report or Copy JSON for structured output.

### Prompt examples

**Company document comparison**

```text
Compare company name, registration number, registered address, licence number,
annual revenue and total liabilities across all selected documents.
Identify every mismatch and missing field. Cite the supporting filename and
include the exact source excerpt for each finding.
```

**Application form validation**

```text
Compare the application form with the supporting documents. Identify fields
that do not match, fields that are missing from supporting documents, and
values that appear only in one source. Do not infer a value that is not present.
```

**Financial review**

```text
Extract revenue, liabilities and cash balance from each document. Preserve
the stated currency, unit and reporting period. Highlight conflicting values
and explain which document supports each value.
```

**Key dates and obligations**

```text
Extract all dates, deadlines, obligations and renewal periods. Group them by
document, preserve the wording and identify any conflicting or missing dates.
```

### Tips for better results

- Select only the documents relevant to the question.
- Use clear field names and specify whether you want extraction, comparison, or both.
- Tell the model to preserve units, currency, dates and reporting periods.
- Prefer text-based PDFs over image-only scans when possible.
- Check all important outputs against the source evidence.

---

## Analysis providers

### OpenRouter

The backend makes a server-side request to the OpenRouter chat-completions endpoint:

POST https://openrouter.ai/api/v1/chat/completions

The API key is sent as a backend Authorization bearer token. The selected model first receives one identified document (or one chunk of that document) at a time. A separate synthesis request receives the structured outputs from those independent calls.

The default model setting is google/gemma-4-26b-a4b-it:free. You can set OPENROUTER_MODEL to another model ID available to your OpenRouter account. Model availability, request limits, response format and performance depend on the selected upstream model.

The default model is pinned to `google/gemma-4-26b-a4b-it:free` rather than the dynamic `openrouter/free` router. The Gemma free endpoint supports JSON-object response formatting and configurable reasoning; the backend sets reasoning effort to `none` so the internal reasoning budget cannot consume all visible output tokens. It uses OpenRouter JSON-object mode plus the response-healing plugin, then validates the response structure and each evidence quote in the backend. The free variant is listed at $0 model pricing, but OpenRouter may apply free-tier request limits and availability can vary.

The expected structured model response contains:

- summary
- facts with key, value and evidence
- findings with category, title, description, severity and evidence
- limitations

The backend validates JSON structure, finding categories, severity values, and evidence quotations. An item without a supported source quote is not included in the validated facts/findings lists.

### Mock analysis

The mock provider uses regular expressions for the following fields:

| Field key | Recognised label examples |
|---|---|
| company_name | Company Name, Name of Company, Legal Name |
| revenue | Revenue, Annual Revenue |
| registration | Registration No, Registration Number, CIN |
| address | Address, Registered Address |
| liabilities | Liabilities, Total Liabilities |

It records values found in each document and compares values with the same field key across the selected documents. If multiple distinct values are found, it creates a discrepancy finding. If a field is found in only one document when multiple documents were selected, it can create a missing-information finding.

The mock provider is intentionally limited. A field may be missed if the document uses an unfamiliar label or layout.

### Important LLM limitations

- The OpenRouter implementation makes independent extraction calls per document/chunk, followed by a separate collective synthesis call.
- It does not yet run a separate LLM extraction pass for each document followed by a separate LLM comparison pass.
- The model's output may contain incorrect interpretations even when its evidence quote is present in the source.
- Text sent to the model is capped by the configured total and per-document character limits. Text beyond the limit is truncated and the response reports this limitation.
- The free model route may be busy, rate-limited, unavailable, or changed by the provider.

---

## Document extraction details

| Input type | Library / approach | Current behaviour |
|---|---|---|
| PDF | pdf-parse v2 (PDFParse) | Extracts selectable text from PDF pages |
| CSV | csv-parse/sync | Parses rows and turns values into readable text lines |
| TXT | Node.js Buffer UTF-8 conversion | Reads text content |
| PNG | Tesseract.js | English OCR |
| JPG / JPEG | Tesseract.js | English OCR |

### PDF notes

The PDF parser uses the PDF.js worker bootstrap from pdf-parse/worker. If a PDF is damaged or has an unsupported internal structure, the API returns an extraction error intended to help the user create a fresh PDF using Print → Save as PDF.

Scanned PDFs that contain only page images may not produce extracted text through the PDF text parser. The current OCR path is for uploaded image files; automatic page-by-page OCR of scanned PDFs is not implemented.

### Upload constraints

- Supported MIME types: application/pdf, text/plain, text/csv, image/png, image/jpeg.
- Default file size: 10 MB per file.
- Default maximum file count: 10 files per upload request.
- Files are held in memory during extraction.
- Empty/unreadable extraction results are returned as per-file upload errors and are not added to the document library.

The extractor checks the reported MIME type against the filename extension and verifies PDF, PNG and JPEG signatures before parsing. Text and CSV are checked for binary null bytes and valid UTF-8. Original upload binaries are handled in memory rather than saved as server-side files.

---

## Database design

PostgreSQL stores extracted text and analysis metadata.

### documents

| Column | Type | Purpose |
|---|---|---|
| id | UUID | Document identifier |
| filename | TEXT | Uploaded filename |
| mime_type | TEXT | Reported MIME type |
| char_count | INTEGER | Number of extracted characters |
| extracted_text | TEXT | Text used for analysis |
| created_at | TIMESTAMPTZ | Upload timestamp |

### analysis_runs

| Column | Type | Purpose |
|---|---|---|
| id | UUID | Analysis identifier |
| prompt | TEXT | User instruction |
| provider | TEXT | Provider/model label |
| summary | TEXT | Consolidated summary |
| limitations | JSONB | Analysis limitations |
| created_at | TIMESTAMPTZ | Analysis timestamp |

### findings

| Column | Type | Purpose |
|---|---|---|
| id | UUID | Finding identifier |
| analysis_id | UUID | Parent analysis; cascades on analysis deletion |
| category | TEXT | Discrepancy, missing information or observation |
| title | TEXT | Finding title |
| description | TEXT | Finding explanation |
| severity | TEXT | Low, medium or high |
| evidence | JSONB | Source evidence array |

The SQL schema is in backend/src/db/schema.sql. Production/runtime initialisation uses idempotent CREATE TABLE IF NOT EXISTS statements in backend/src/db/init.ts, protected by a PostgreSQL advisory transaction lock.

**Persistence note:** analysis_runs stores the request and consolidated report metadata; extracted_facts stores each extracted key/value and its evidence; findings stores interpreted discrepancies, missing information and observations with their evidence. All three are written in one database transaction.

---

## HTTP API reference

All API routes are prefixed with /api. The frontend uses same-origin requests. For local development, Vite proxies /api to http://localhost:4000.

| Method | Endpoint | Description |
|---|---|---|
| GET | /api/health | Database and schema health |
| GET | /api/documents | List document metadata |
| POST | /api/documents/upload | Upload multiple documents |
| DELETE | /api/documents/:id | Delete a document |
| POST | /api/analyses | Create an analysis |
| GET | /api/analyses/:id | Retrieve a stored analysis run, extracted facts and findings |

### GET /api/health

Successful response:

```json
{
  "status": "ok",
  "database": "connected",
  "schema": "ready"
}
```

### GET /api/documents

Returns an array of document metadata. Extracted document text is not included in the list response.

### POST /api/documents/upload

Content type: multipart/form-data.

Use the field name files for each file. Example:

```bash
curl -X POST http://localhost:4000/api/documents/upload \
  -F "files=@samples/company_profile.txt" \
  -F "files=@samples/supporting_company_details.txt"
```

The response contains successfully saved document records and per-file extraction errors, if any.

### DELETE /api/documents/:id

Deletes the specified document. Returns HTTP 204 when deletion succeeds or HTTP 404 if the document does not exist.

### POST /api/analyses

Content type: application/json.

Request body:

```json
{
  "documentIds": [
    "00000000-0000-4000-8000-000000000001"
  ],
  "prompt": "Compare the company names and revenue across the selected documents."
}
```

The example UUID is illustrative; use document IDs returned by GET /api/documents or the upload response.

Validation rules:
- documentIds must contain 1–10 UUID values.
- prompt must contain 3–2,000 characters after trimming.
- Every supplied document ID must exist.

The response contains the analysis ID, provider, summary, facts, findings, limitations and creation timestamp.

### GET /api/analyses/:id

Returns the stored analysis-run fields, extracted facts, findings and their verified provenance evidence.

### Common error conditions

| Status | Meaning |
|---|---|
| 400 | Invalid request data or missing files |
| 404 | Document or analysis was not found |
| 500 | Unexpected backend/provider/extraction error |
| 503 | Database or schema is unavailable |

Provider failures may also return a descriptive error message for an invalid API key, rate limit, unavailable free model or request timeout.

---

## Sample documents

The samples/ folder contains synthetic sample files for trying the workflow:

| File | Format | Purpose |
|---|---|---|
| 01_company_application_form.pdf | PDF | Example company application |
| 02_supporting_company_documents.pdf | PDF | Supporting company information |
| company_profile.txt | TXT | Company profile with named facts |
| supporting_company_details.txt | TXT | Similar company data with selected differences |
| company_financials.csv | CSV | Financial metrics in tabular form |

Use the two company documents together to try discrepancy detection. Use the CSV to test tabular extraction.

These are demonstration examples, not real customer or banking records.

---

## Build, tests, and quality checks

Run these commands from the repository root.

### Production build

```bash
npm run build
```

This runs the backend TypeScript build and then the frontend TypeScript/Vite production build.

### Automated tests

```bash
npm test
```

The backend test suite uses Vitest and Supertest. The current test files cover:

- backend/tests/analyzer.test.ts: mock analysis, OpenRouter response parsing, evidence validation and API-key error handling.
- backend/tests/documentExtractor.test.ts: plain text, CSV, valid PDF and damaged PDF extraction.
- backend/tests/health.test.ts: database health and an upload → list → analyse → retrieve → delete API workflow.

The database integration tests require a reachable PostgreSQL database through DATABASE_URL and are skipped when that variable is not configured. GitHub Actions starts PostgreSQL 16 and runs these tests in CI.

### CI workflow

GitHub Actions is configured in .github/workflows/ci.yml. On pushes and pull requests targeting main, the workflow:

1. Starts a PostgreSQL 16 service container.
2. Sets up Node.js 22.
3. Runs npm install.
4. Runs npm run build.
5. Runs npm test.

Check the latest result at:

https://github.com/bhavik25-cpu/multi-document-intelligence-workbench/actions

---

## Deployment on Vercel

The repository contains vercel.json with two services:

- frontend: Vite application built from frontend/.
- backend: Express application with backend/src/server.ts as the entry point.

The top-level rewrite sends /api/* to the backend service and other routes to the frontend service.

### Deployment steps

1. Push the repository to GitHub.
2. In Vercel, import the GitHub repository bhavik25-cpu/multi-document-intelligence-workbench.
3. Keep the repository root as the project root so Vercel can read the root vercel.json.
4. Configure the required environment variables for the backend service / project environment.
5. Set the deployment target to Production for the production environment.
6. Deploy and inspect the build logs.
7. Open the deployed application and verify /api/health.

### Production environment variables

At minimum, configure:

- DATABASE_URL: a production PostgreSQL connection string (for example, a Neon PostgreSQL connection).
- OPENROUTER_API_KEY: a server-side sensitive/encrypted OpenRouter key if using the LLM provider.
- AI_PROVIDER=auto.
- OPENROUTER_MODEL=google/gemma-4-26b-a4b-it:free (or another model ID enabled for the account).
- FRONTEND_ORIGIN: the production frontend origin if a non-default CORS origin is required.

Never expose the OpenRouter key to the browser or store it in a VITE_* variable. Do not commit the production database URL or API key.

Vercel environment variables are read when a new deployment is built. Redeploy after adding or changing them.

### Post-deployment verification

1. Open https://<your-domain>/api/health and confirm that the status is ok.
2. Open the frontend and confirm that the system connection indicator shows connected.
3. Upload a small synthetic TXT or CSV sample.
4. Run a prompt-based analysis.
5. Confirm that the summary identifies the active provider and that the result includes evidence tied to the uploaded filename.
6. Inspect Vercel runtime logs if a request fails. Do not print or share environment-variable values in logs or screenshots.

---

## Troubleshooting

| Problem | Likely cause | Suggested action |
|---|---|---|
| npm or node is not recognised | Node.js is missing or PATH was not refreshed | Install Node.js LTS, close/reopen PowerShell, then check node --version and npm --version |
| npm install fails | Network, permissions or npm cache issue | Check internet access, use a supported Node/npm version, then retry npm install |
| ECONNREFUSED for PostgreSQL | Database is not running or wrong port | Start Docker/PostgreSQL and verify port 5432 |
| Database authentication failed | Incorrect DATABASE_URL credentials | Check database username, password, host, port and database name in backend/.env |
| API health says database disconnected | Backend cannot reach PostgreSQL | Check DATABASE_URL, PostgreSQL status and database logs |
| Frontend reports API offline | Backend is stopped or API/database is unavailable | Check the backend terminal and http://localhost:4000/api/health |
| Port 5432 is already in use | Another PostgreSQL service is using the port | Stop the conflicting service or change the Docker port mapping and DATABASE_URL together |
| Port 4000 or 5173 is already in use | Another process occupies a development port | Stop the process or update the relevant backend/Vite port configuration |
| OpenRouter returns 401 | Invalid, revoked or misconfigured key | Create a valid key and set it only in the backend environment |
| OpenRouter returns 402 | Account/provider cannot serve the request under the current balance or free route | Review the OpenRouter account and model availability |
| OpenRouter returns 429 | Request or account rate limit reached | Wait before retrying or review the account's usage limits |
| OpenRouter returns malformed or truncated JSON | The upstream provider returned invalid JSON or stopped early | The backend uses Gemma's JSON-object mode, disables reasoning, enables response healing and validates the JSON and source evidence |
| OpenRouter times out | Provider delay or excessive input | Retry with fewer/smaller documents |
| PDF reports XRef or structure error | Damaged or unsupported PDF | Open the file in a PDF viewer and use Print → Save as PDF, then upload the new file |
| No text is extracted from a scanned PDF | PDF contains page images rather than selectable text | Use a text-based PDF or convert pages into image files for the current OCR path |
| Image OCR returns poor text | Low resolution, rotation, handwriting or unsupported language | Use a clear, upright image with readable printed English text |
| No facts are recognised in mock mode | The document labels differ from the fixed regular-expression patterns | Use OpenRouter or rewrite the sample using the labels documented in Mock analysis |
| Analysis omits some document content | Text was truncated to fit the request budget | Adjust OPENROUTER_MAX_TOTAL_CHARS and OPENROUTER_MAX_DOCUMENT_CHARS, while considering model context and request limits |

For local development, stop and restart npm run dev after changing backend/.env.

---

## Security and privacy

This application is a technical demonstration. It does not currently implement authentication, user accounts, tenant isolation or per-user document authorisation. Anyone who can reach an unprotected deployment may be able to access the shared document workspace and its APIs. Do not use the public deployment as a store for confidential documents.

Current safeguards:

- helmet middleware adds standard security-related HTTP headers.
- Multer limits upload size and file count and applies a MIME-type allow-list.
- Zod validates the analysis request schema.
- SQL statements use parameterised query values.
- Uploads are processed in memory; original upload binaries are not stored in PostgreSQL.
- API keys and database credentials are intended to remain in backend environment variables.
- OpenRouter evidence quotes are checked against extracted source text before being displayed as citations.

Current security gaps:

- No authentication, authorisation, user-level access controls or tenant isolation.
- No file magic-byte/signature validation, malware scanning or content-disarm workflow.
- No configurable document retention schedule or audit trail.
- No complete prompt-injection defence for untrusted document content.
- No formal encrypted object-storage workflow for original source files.

Before production use, add the controls listed in Productionisation roadmap. Review the selected LLM provider's privacy, logging, retention and data-use terms before sending any document content to an external service. Rotate any credential that has been shared or exposed.

## Assumptions and known limitations

### Assumptions

- This is a single shared demonstration workspace.
- The intended documents are synthetic or non-confidential. The hosted app is a shared demonstration workspace without per-user isolation.
- A maximum of 10 files is selected for a single analysis.
- PDF text is extractable; automatic OCR of scanned PDF pages is not yet included.
- OCR is configured for English.
- The LLM is an external optional provider; the mock provider allows local use without a key.

### Known limitations

1. **LLM provider availability:** The two-stage OpenRouter pipeline depends on upstream model availability and free-tier limits. In `auto` mode, transient upstream failures are clearly labelled and fall back to the deterministic mock provider.
2. **Large documents:** Text is processed in overlapping chunks within per-document and total character budgets. Content beyond those budgets is explicitly reported as truncated; embeddings, vector retrieval and a vector database are not implemented.
3. **Mock provider scope:** Mock analysis recognises only a fixed set of company and financial fields through regular expressions.
4. **OCR scope:** OCR supports English images and may be inaccurate for low-quality, rotated, handwritten or non-English content.
5. **PDF scope:** The PDF path extracts selectable text; scanned PDF pages are not automatically OCR-processed.
6. **Upload validation:** MIME type is checked, but file signatures are not verified. Unsupported MIME errors may be passed through the generic error handler rather than always returning a client-facing HTTP 400.
7. **Shared workspace:** There is no authentication or per-user document ownership.
8. **Facts persistence:** Facts are returned in the analysis response but are not stored as separate database rows.
9. **Report retrieval:** GET /api/analyses/:id returns the stored run and findings, not a reconstructed facts array.
10. **LLM reliability:** A validated source quote does not guarantee that the model's interpretation or overall conclusion is correct.
11. **No streaming:** The user waits for the analysis request to finish; progress streaming and background job processing are not implemented.
12. **No formal audit trail:** Provider token usage, model version history, prompt versions and a full analysis audit record are not currently maintained.

## Productionisation roadmap

Before this application is used with sensitive documents or multiple organisations, the following improvements are recommended:

1. **Identity and access:** Add authentication, role-based permissions, per-user/tenant ownership and authorisation checks for every document and analysis endpoint.
2. **File security:** Validate magic bytes and file contents, scan uploads for malware, and store originals in private encrypted object storage with lifecycle policies.
3. **Asynchronous processing:** Move OCR and long-running analysis to a job queue with progress updates, retry handling, idempotency and dead-letter monitoring.
4. **Large-document pipeline:** Add token-aware budgeting, persisted chunk/source offsets, retrieval and optional vector search to reduce truncation for very large documents.
5. **Analysis quality:** Add model/version telemetry, structured-output schema versioning, retry/idempotency policies and more evaluation fixtures for the two-stage workflow.
6. **Data model:** Persist facts, source spans, model/provider versions, prompt versions, usage metadata and validation results.
7. **Operational controls:** Add rate limiting, tenant quotas, usage/cost monitoring, structured logs, alerting, backups and disaster recovery.
8. **Security hardening:** Configure strict CORS, secret rotation, audit trails, retention policies and provider data-processing requirements.
9. **Quality assurance:** Expand tests to cover malformed file types, invalid signatures, OCR edge cases, model timeouts, rate limits, prompt injection, auth and tenant isolation.
10. **Reliability:** Add request tracing, health/readiness distinction, database pool tuning and load testing.

## AI development tools and engineering decisions

### AI development tools disclosure

ChatGPT (OpenAI) was used as an AI development assistant for requirement review, implementation planning, code changes, debugging, README preparation and test/repository review. The candidate should add any other tools actually used during development or the monitored exercise (for example, Claude Code, Codex or GitHub Copilot) and remove tools that were not used.

AI assistance does not replace the candidate's responsibility to understand, verify and explain the submitted code.

### Architecture and implementation decisions reflected in the project

- **React + Vite:** A lightweight frontend build and development environment for the interactive document workspace.
- **Express + TypeScript:** A separate backend API keeps upload, extraction, analysis and database operations out of browser code.
- **PostgreSQL:** A relational database stores document metadata, extracted text, analysis runs and findings.
- **Dedicated extraction service:** PDF, CSV, text and image OCR handling is isolated from Express route handlers, making extraction code easier to test and extend.
- **Document-level identifiers:** Each selected document is passed to the analysis provider with its own ID and filename. This preserves source boundaries and supports evidence traceability.
- **Provider selection:** A mock provider enables deterministic development/testing, while the OpenRouter provider enables prompt-driven LLM analysis through backend configuration.
- **Evidence verification:** LLM evidence quotations are checked against extracted text before they are returned as source excerpts.
- **Input budgets:** Character caps limit the text sent to the LLM and distribute the configured input budget across selected documents.

### Candidate's personal contribution statement

Before submitting this assignment, the candidate should personalise this section and be prepared to explain the decisions they personally made. Suggested points to cover:

- Which architecture and technology choices were made personally, and why?
- Which parts were implemented independently and which parts were AI-assisted?
- How were the document boundaries and source evidence preserved?
- What trade-offs were made for the 60-minute exercise?
- What would be changed first for production use?

Do not claim to have used a development tool or personally authored a decision unless that statement is accurate.

---

## Repository structure

```text
multi-document-intelligence-workbench/
├── backend/
│   ├── src/
│   │   ├── db/
│   │   │   ├── init.ts
│   │   │   ├── pool.ts
│   │   │   └── schema.sql
│   │   ├── routes/
│   │   │   ├── analyses.ts
│   │   │   └── documents.ts
│   │   ├── services/
│   │   │   ├── analyzer.ts
│   │   │   └── documentExtractor.ts
│   │   ├── types/
│   │   │   └── index.ts
│   │   ├── app.ts
│   │   ├── index.ts
│   │   └── server.ts
│   ├── tests/
│   │   ├── analyzer.test.ts
│   │   ├── documentExtractor.test.ts
│   │   └── health.test.ts
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── lib/api.ts
│   │   ├── types/index.ts
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── styles.css
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── docs/
│   └── SETUP-WINDOWS.md
├── samples/
│   ├── 01_company_application_form.pdf
│   ├── 02_supporting_company_documents.pdf
│   ├── company_financials.csv
│   ├── company_profile.txt
│   └── supporting_company_details.txt
├── .github/workflows/ci.yml
├── docker-compose.yml
├── vercel.json
├── package.json
└── README.md
```

## Useful project links

- **GitHub repository:** https://github.com/bhavik25-cpu/multi-document-intelligence-workbench
- **Live application:** https://multi-document-intelligence-workben.vercel.app
- **GitHub Actions:** https://github.com/bhavik25-cpu/multi-document-intelligence-workbench/actions
- **OpenRouter keys:** https://openrouter.ai/keys
- **OpenRouter pricing and model availability:** https://openrouter.ai/pricing

---

**Maintainer note:** Keep this README aligned with the current implementation. Update the setup, API reference, environment-variable list, limitations and AI-tool disclosure whenever the project behaviour changes.
