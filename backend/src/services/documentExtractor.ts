import { parse } from 'csv-parse/sync';
import 'pdf-parse/worker';
import { PDFParse } from 'pdf-parse';
import { createWorker } from 'tesseract.js';

export async function extractDocument(buffer: Buffer, mimeType: string, filename: string): Promise<string> {
  const ext = filename.toLowerCase().split('.').pop();
  if (mimeType === 'application/pdf' || ext === 'pdf') {
    let parser: PDFParse | undefined;
    try {
      // pdf-parse v2 uses a maintained PDF.js engine and an explicit worker
      // bootstrap, which is compatible with the Node 22 Vercel runtime.
      parser = new PDFParse({ data: new Uint8Array(buffer) });
      const result = await parser.getText();
      return result.text.trim();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/xref|invalid pdf|formaterror|unexpected end of file/i.test(message)) {
        throw new Error(
          'This PDF could not be read because its internal structure appears damaged or unsupported. Open it in a PDF viewer, choose Print → Save as PDF, and upload the newly saved file.'
        );
      }
      throw new Error(`PDF text extraction failed: ${message}`);
    } finally {
      if (parser) await parser.destroy();
    }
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
