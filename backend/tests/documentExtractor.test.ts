import { describe, expect, it } from 'vitest';
import { extractDocument } from '../src/services/documentExtractor';

function createTextPdf(lines: string[]): Buffer {
  const escapePdfText = (value: string) => value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const commands = [
    'BT',
    '/F1 11 Tf',
    '50 780 Td',
    ...lines.flatMap((line, index) => index === 0
      ? [`(${escapePdfText(line)}) Tj`]
      : ['0 -18 Td', `(${escapePdfText(line)}) Tj`]),
    'ET'
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(commands, 'ascii')} >>\nstream\n${commands}\nendstream`
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

describe('extractDocument', () => {
  it('returns UTF-8 text from a plain text file', async () => {
    const result = await extractDocument(Buffer.from('Hello document workbench'), 'text/plain', 'note.txt');
    expect(result).toBe('Hello document workbench');
  });

  it('parses CSV rows into readable text', async () => {
    const result = await extractDocument(Buffer.from('name,revenue\nNorthstar,1.25 crore'), 'text/csv', 'facts.csv');
    expect(result).toContain('Northstar | 1.25 crore');
  });

  it('extracts selectable text from a PDF with a valid XRef table', async () => {
    const pdf = createTextPdf([
      'Company Name: Northstar Technologies Private Limited',
      'Registration Number: U12345MH2020PTC123456',
      'Revenue: INR 1.25 crore'
    ]);
    const result = await extractDocument(pdf, 'application/pdf', 'northstar-test.pdf');
    expect(result).toContain('Northstar Technologies Private Limited');
    expect(result).toContain('U12345MH2020PTC123456');
    expect(result).toContain('1.25 crore');
  });

  it('returns a helpful error for a damaged PDF', async () => {
    await expect(
      extractDocument(Buffer.from('not a PDF'), 'application/pdf', 'damaged.pdf')
    ).rejects.toThrow(/valid PDF signature/i);
  });

  it('rejects a PDF extension with non-PDF bytes before parsing', async () => {
    await expect(extractDocument(Buffer.from('not a PDF'), 'application/pdf', 'spoofed.pdf'))
      .rejects.toMatchObject({ code: 'INVALID_PDF_SIGNATURE', statusCode: 422 });
  });

  it('rejects MIME and extension mismatches', async () => {
    await expect(extractDocument(Buffer.from('hello'), 'text/csv', 'notes.txt'))
      .rejects.toMatchObject({ code: 'FILE_TYPE_MISMATCH', statusCode: 415 });
  });

  it('rejects binary bytes masquerading as UTF-8 text', async () => {
    await expect(extractDocument(Buffer.from([0xff, 0x00, 0xfe]), 'text/plain', 'binary.txt'))
      .rejects.toMatchObject({ code: 'INVALID_TEXT_FILE', statusCode: 422 });
  });

});
