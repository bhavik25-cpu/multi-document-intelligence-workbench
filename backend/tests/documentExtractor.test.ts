import { describe, expect, it } from 'vitest';
import { extractDocument } from '../src/services/documentExtractor';

describe('extractDocument', () => {
  it('returns UTF-8 text from a plain text file', async () => {
    const result = await extractDocument(Buffer.from('Hello document workbench'), 'text/plain', 'note.txt');
    expect(result).toBe('Hello document workbench');
  });

  it('parses CSV rows into readable text', async () => {
    const result = await extractDocument(Buffer.from('name,revenue\nNorthstar,1.25 crore'), 'text/csv', 'facts.csv');
    expect(result).toContain('Northstar | 1.25 crore');
  });
});
