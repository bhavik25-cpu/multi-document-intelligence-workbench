import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';
import { pool } from '../src/db/pool';

describe.skipIf(!process.env.DATABASE_URL)('production API database initialization', () => {
  beforeAll(async () => {
    await pool.query('SELECT 1');
  });

  afterAll(async () => {
    await pool.end();
  });

  it('reports database and schema readiness', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      database: 'connected',
      schema: 'ready'
    });
  });

  it('creates the schema and supports upload, list, analyze, retrieve and delete', async () => {
    const initialList = await request(app).get('/api/documents');
    expect(initialList.status).toBe(200);
    expect(Array.isArray(initialList.body)).toBe(true);

    const upload = await request(app)
      .post('/api/documents/upload')
      .attach(
        'files',
        Buffer.from(
          'Company Name: Northstar Technologies Private Limited\nRegistration Number: U12345MH2020PTC123456\nAddress: 12 Market Road, Pune, Maharashtra\nRevenue: INR 1.25 crore\nTotal Liabilities: INR 0.45 crore',
          'utf8'
        ),
        { filename: 'northstar-production-smoke-test.txt', contentType: 'text/plain' }
      );

    expect(upload.status).toBe(201);
    const document = upload.body.documents[0];
    expect(document.id).toBeTruthy();
    expect(document.filename).toBe('northstar-production-smoke-test.txt');

    const list = await request(app).get('/api/documents');
    expect(list.status).toBe(200);
    expect(list.body.some((item: { id: string }) => item.id === document.id)).toBe(true);

    let analysisId: string | undefined;
    try {
      const analysis = await request(app)
        .post('/api/analyses')
        .send({
          documentIds: [document.id],
          prompt: 'Extract the company name, registration number, address and revenue.'
        });
      expect(analysis.status).toBe(201);
      expect(analysis.body.id).toBeTruthy();
      expect(analysis.body.facts.length).toBeGreaterThan(0);
      analysisId = analysis.body.id;

      const retrieved = await request(app).get(`/api/analyses/${analysisId}`);
      expect(retrieved.status).toBe(200);
      expect(retrieved.body.id).toBe(analysisId);
      expect(retrieved.body.facts.length).toBeGreaterThan(0);
    } finally {
      if (analysisId) {
        await pool.query('DELETE FROM analysis_runs WHERE id = $1', [analysisId]);
      }
      await request(app).delete(`/api/documents/${document.id}`);
    }
  });

  it('reports unsupported and spoofed document formats as per-file client errors', async () => {
    const unsupported = await request(app)
      .post('/api/documents/upload')
      .attach('files', Buffer.from('<html>not a supported document</html>'), { filename: 'unsupported.html', contentType: 'text/html' });
    expect(unsupported.status).toBe(422);
    expect(unsupported.body.documents[0]).toMatchObject({ code: 'UNSUPPORTED_FILE_TYPE', status: 415 });

    const spoofed = await request(app)
      .post('/api/documents/upload')
      .attach('files', Buffer.from('not a PDF'), { filename: 'spoofed.pdf', contentType: 'application/pdf' });
    expect(spoofed.status).toBe(422);
    expect(spoofed.body.documents[0]).toMatchObject({ code: 'INVALID_PDF_SIGNATURE', status: 422 });
  });

});
