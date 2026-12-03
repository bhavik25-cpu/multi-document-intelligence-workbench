import { describe, expect, it } from 'vitest';
import { MockAnalysisProvider } from '../src/services/analyzer';

describe('MockAnalysisProvider', () => {
  it('detects conflicting company names and revenue values with evidence', async () => {
    const provider = new MockAnalysisProvider();
    const result = await provider.analyze([
      { id: '1', filename: 'a.txt', extracted_text: 'Company Name: Northstar Technologies Private Limited\nRevenue: ₹1.25 crore' },
      { id: '2', filename: 'b.txt', extracted_text: 'Company Name: Northstar Technology Private Limited\nRevenue: ₹1.08 crore' }
    ], 'Compare company names and revenue');
    expect(result.facts.length).toBeGreaterThanOrEqual(2);
    expect(result.findings.some((finding) => finding.category === 'discrepancy')).toBe(true);
    expect(result.findings.every((finding) => finding.evidence.length > 0)).toBe(true);
  });

  it('returns a useful observation when no known fields are present', async () => {
    const provider = new MockAnalysisProvider();
    const result = await provider.analyze([
      { id: '1', filename: 'notes.txt', extracted_text: 'A general note without structured values.' }
    ], 'Summarize');
    expect(result.findings[0]?.title).toBe('No structured fields recognized');
  });
});
