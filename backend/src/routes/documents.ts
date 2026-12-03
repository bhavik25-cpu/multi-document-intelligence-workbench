import { Router } from 'express';
import multer from 'multer';
import { pool } from '../db/pool';
import { extractDocument } from '../services/documentExtractor';

export const documentsRouter = Router();
const maxSize = Number(process.env.MAX_FILE_SIZE_MB ?? 10) * 1024 * 1024;
const maxFiles = Number(process.env.MAX_FILES_PER_REQUEST ?? 10);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxSize, files: maxFiles },
  fileFilter: (_req, file, callback) => {
    const allowed = ['application/pdf', 'text/plain', 'text/csv', 'image/png', 'image/jpeg'];
    if (allowed.includes(file.mimetype)) callback(null, true);
    else callback(new Error(`Unsupported file type: ${file.mimetype}`));
  }
});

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
    const saved = [];
    for (const file of files) {
      const extractedText = await extractDocument(file.buffer, file.mimetype, file.originalname);
      if (!extractedText) {
        saved.push({ filename: file.originalname, error: 'No readable text was extracted.' });
        continue;
      }
      const result = await pool.query(
        'INSERT INTO documents (filename, mime_type, char_count, extracted_text) VALUES ($1, $2, $3, $4) RETURNING id, filename, mime_type, char_count, created_at',
        [file.originalname, file.mimetype, extractedText.length, extractedText]
      );
      saved.push(result.rows[0]);
    }
    res.status(201).json({ documents: saved });
  } catch (error) { next(error); }
});

documentsRouter.delete('/:id', async (req, res, next) => {
  try {
    const result = await pool.query('DELETE FROM documents WHERE id = $1 RETURNING id', [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Document not found.' });
    res.status(204).end();
  } catch (error) { next(error); }
});
