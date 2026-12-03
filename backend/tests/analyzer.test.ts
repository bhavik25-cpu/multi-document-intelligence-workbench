import { describe, expect, it, vi } from 'vitest';
import { MockAnalysisProvider, OpenRouterAnalysisProvider } from '../src/services/analyzer';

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

describe('OpenRouterAnalysisProvider', () => {
  it('returns LLM findings and only includes evidence quotes found in source text', async () => {
    const sourceText = 'Company Name: Northstar Technologies Private Limited. Revenue: INR 1.25 crore.';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      model: 'test/free-model',
      choices: [{
        message: {
          content: JSON.stringify({
            summary: 'The document identifies Northstar Technologies and reports revenue of INR 1.25 crore.',
            facts: [
              {
                key: 'company_name',
                value: 'Northstar Technologies Private Limited',
                evidence: [{ documentId: 'doc-1', quote: 'Company Name: Northstar Technologies Private Limited' }]
              },
              {
                key: 'invented',
                value: 'not in source',
                evidence: [{ documentId: 'doc-1', quote: 'This quotation does not appear in the document.' }]
              }
            ],
            findings: [{
              category: 'observation',
              title: 'Revenue reported',
              description: 'The document reports revenue of INR 1.25 crore.',
              severity: 'low',
              evidence: [{ documentId: 'doc-1', quote: 'Revenue: INR 1.25 crore' }]
            }],
            limitations: []
          })
        }
      }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

    const provider = new OpenRouterAnalysisProvider({
      apiKey: 'test-key',
      fetcher,
      model: 'openrouter/free'
    });
    const result = await provider.analyze([
      { id: 'doc-1', filename: 'company.txt', extracted_text: sourceText }
    ], 'Summarize the company and revenue');

    expect(fetcher).toHaveBeenCalledOnce();
    expect(result.provider).toContain('openrouter:test/free-model');
    expect(result.facts).toHaveLength(1);
    expect(result.facts[0].evidence[0].filename).toBe('company.txt');
    expect(result.findings).toHaveLength(1);
    expect(result.limitations.some((item) => item.includes('omitted'))).toBe(true);
  });

  it('reports invalid API keys without exposing credentials', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 401 }));
    const provider = new OpenRouterAnalysisProvider({ apiKey: 'test-secret', fetcher });
    await expect(provider.analyze([
      { id: 'doc-1', filename: 'company.txt', extracted_text: 'Company Name: Example Limited' }
    ], 'Summarize the company')).rejects.toThrow('OpenRouter rejected the API key');
  });

  it('requires a backend API key', () => {
    expect(() => new OpenRouterAnalysisProvider({ apiKey: '' })).toThrow('OPENROUTER_API_KEY is not configured');
  });
});
