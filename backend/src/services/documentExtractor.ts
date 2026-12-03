import { parse } from 'csv-parse/sync';
import pdf from 'pdf-parse';
import { createWorker } from 'tesseract.js';

export async function extractDocument(buffer: Buffer, mimeType: string, filename: string): Promise<string> {
  const ext = filename.toLowerCase().split('.').pop();
  if (mimeType === 'application/pdf' || ext === 'pdf') {
    const result = await pdf(buffer);
    return result.text.trim();
  }
  if (mimeType === 'text/csv' || ext === 'csv') {
    const rows = parse(buffer.toString('utf8'), { skip_empty_lines: true, relax_column_count: true });
    return rows.map((row: string[]) => row.join(' | ')).join('\n');
  }
  if (mimeType.startsWith('image/')) {
    const worker = await createWorker('eng');
    try {
      const result = await worker.recognize(buffer);
      return result.data.text.trim();
    } finally {
      await worker.terminate();
    }
  }
  return buffer.toString('utf8').trim();
}
