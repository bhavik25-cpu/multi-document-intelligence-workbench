import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { pool } from '../db/pool';
import { DocumentProcessingError, extractDocument } from '../services/documentExtractor';

export const documentsRouter = Router();
const maxSize = Number(process.env.MAX_FILE_SIZE_MB ?? 10) * 1024 * 1024;
const maxFiles = Number(process.env.MAX_FILES_PER_REQUEST ?? 10);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxSize, files: maxFiles, parts: maxFiles }
});

function safeFilename(input: string): string {
  const normalized = input.replace(/\\/g, '/');
  const base = normalized.split('/').pop() ?? 'document';
  const safe = base.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 180);
  return safe || 'document';
}

documentsRouter.get('/', async (_req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id, filename, mime_type, char_count, created_at FROM documents ORDER BY created_at DESC'
    );
    res.json(result.rows);
  } catch (error) { next(error); }
});

documentsRouter.post('/upload', upload.array('files', maxFiles), async (req, res, next) => {
  try {
    const files = (req.files ?? []) as Express.Multer.File[];
    if (!files.length) return res.status(400).json({ error: 'Select at least one file.' });
    const saved: Array<Record<string, unknown>> = [];
    let accepted = 0;
    for (const file of files) {
      const filename = safeFilename(file.originalname);
      let extractedText: string;
      try {
        extractedText = await extractDocument(file.buffer, file.mimetype, filename);
      } catch (error) {
        if (error instanceof DocumentProcessingError) {
          saved.push({ filename, error: error.message, code: error.code, status: error.statusCode });
          continue;
        }
        throw error;
      }
      if (!extractedText.trim()) {
        saved.push({ filename, error: 'No readable text was extracted.', code: 'NO_EXTRACTABLE_TEXT', status: 422 });
        continue;
      }
      // Database failures remain server errors instead of being misreported as bad files.
      const result = await pool.query(
        'INSERT INTO documents (filename, mime_type, char_count, extracted_text) VALUES ($1, $2, $3, $4) RETURNING id, filename, mime_type, char_count, created_at',
        [filename, file.mimetype, extractedText.length, extractedText]
      );
      saved.push(result.rows[0]);
      accepted += 1;
    }
    return res.status(accepted > 0 ? 201 : 422).json({ documents: saved, accepted, rejected: saved.length - accepted });
  } catch (error) { next(error); }
});

documentsRouter.delete('/:id', async (req, res, next) => {
  try {
    const parsed = z.string().uuid().safeParse(req.params.id);
    if (!parsed.success) return res.status(400).json({ error: 'Document ID must be a valid UUID.' });
    const result = await pool.query('DELETE FROM documents WHERE id = $1 RETURNING id', [parsed.data]);
    if (!result.rowCount) return res.status(404).json({ error: 'Document not found.' });
    res.status(204).end();
  } catch (error) { next(error); }
});
