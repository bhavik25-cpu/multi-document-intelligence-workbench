import { parse } from 'csv-parse/sync';
import 'pdf-parse/worker';
import { PDFParse } from 'pdf-parse';
import { createWorker } from 'tesseract.js';

export class DocumentProcessingError extends Error {
  constructor(message: string, public readonly statusCode: number, public readonly code: string) {
    super(message);
    this.name = 'DocumentProcessingError';
  }
}

function validateFormat(buffer: Buffer, mimeType: string, filename: string): void {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  const expected: Record<string, string[]> = {
    'application/pdf': ['pdf'],
    'text/plain': ['txt', 'text'],
    'text/csv': ['csv'],
    'image/png': ['png'],
    'image/jpeg': ['jpg', 'jpeg']
  };
  const extensions = expected[mimeType];
  if (!extensions) throw new DocumentProcessingError('Unsupported file type: ' + mimeType, 415, 'UNSUPPORTED_FILE_TYPE');
  if (!extensions.includes(ext)) throw new DocumentProcessingError('The file extension does not match its declared content type.', 415, 'FILE_TYPE_MISMATCH');
  if (buffer.length === 0) throw new DocumentProcessingError('The uploaded file is empty.', 422, 'EMPTY_FILE');

  if (mimeType === 'application/pdf') {
    const header = buffer.toString('latin1', 0, Math.min(buffer.length, 1024));
    if (!header.includes('%PDF-')) throw new DocumentProcessingError('The file does not contain a valid PDF signature.', 422, 'INVALID_PDF_SIGNATURE');
    return;
  }
  if (mimeType === 'image/png') {
    const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.length < signature.length || !buffer.subarray(0, 8).equals(signature)) {
      throw new DocumentProcessingError('The file does not contain a valid PNG signature.', 422, 'INVALID_IMAGE_SIGNATURE');
    }
    return;
  }
  if (mimeType === 'image/jpeg') {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      throw new DocumentProcessingError('The file does not contain a valid JPEG signature.', 422, 'INVALID_IMAGE_SIGNATURE');
    }
    return;
  }
  if (buffer.includes(0)) throw new DocumentProcessingError('Text and CSV documents must not contain binary null bytes.', 422, 'INVALID_TEXT_FILE');
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new DocumentProcessingError('The text file is not valid UTF-8. Save it as UTF-8 and upload it again.', 422, 'INVALID_TEXT_ENCODING');
  }
}

export async function extractDocument(buffer: Buffer, mimeType: string, filename: string): Promise<string> {
  validateFormat(buffer, mimeType, filename);
  if (mimeType === 'application/pdf') {
    let parser: PDFParse | undefined;
    try {
      parser = new PDFParse({ data: new Uint8Array(buffer) });
      const result = await parser.getText();
      const text = result.text.trim();
      if (!text) throw new DocumentProcessingError('No selectable text was found in this PDF. Scanned PDF OCR is not enabled; upload a text-based PDF or convert the page images to PNG/JPEG.', 422, 'NO_EXTRACTABLE_TEXT');
      return text;
    } catch (error) {
      if (error instanceof DocumentProcessingError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      throw new DocumentProcessingError(
        /xref|invalid pdf|formaterror|unexpected end of file/i.test(message)
          ? 'This PDF appears damaged or unsupported. Open it in a PDF viewer and use Print → Save as PDF, then upload it again.'
          : 'PDF text extraction failed. Check that the PDF opens correctly and contains selectable text.',
        422,
        'PDF_EXTRACTION_FAILED'
      );
    } finally {
      if (parser) await parser.destroy();
    }
  }
  if (mimeType === 'text/csv') {
    try {
      const rows = parse(buffer.toString('utf8'), { skip_empty_lines: true, relax_column_count: true });
      const text = rows.map((row: string[]) => row.join(' | ')).join('\n').trim();
      if (!text) throw new DocumentProcessingError('No readable rows were found in this CSV file.', 422, 'NO_EXTRACTABLE_TEXT');
      return text;
    } catch (error) {
      if (error instanceof DocumentProcessingError) throw error;
      throw new DocumentProcessingError('The CSV file could not be parsed. Check its quoting and delimiter formatting.', 422, 'CSV_PARSE_FAILED');
    }
  }
  if (mimeType === 'image/png' || mimeType === 'image/jpeg') {
    const worker = await createWorker('eng');
    try {
      const result = await worker.recognize(buffer);
      const text = result.data.text.trim();
      if (!text) throw new DocumentProcessingError('OCR did not detect readable English text in this image.', 422, 'OCR_NO_TEXT');
      return text;
    } catch (error) {
      if (error instanceof DocumentProcessingError) throw error;
      throw new DocumentProcessingError('OCR could not process this image. Try a clearer, upright PNG or JPEG.', 422, 'OCR_FAILED');
    } finally {
      await worker.terminate();
    }
  }
  const text = buffer.toString('utf8').trim();
  if (!text) throw new DocumentProcessingError('No readable text was extracted.', 422, 'NO_EXTRACTABLE_TEXT');
  return text;
}
