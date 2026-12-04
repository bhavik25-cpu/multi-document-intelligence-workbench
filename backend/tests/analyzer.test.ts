import { describe, expect, it, vi } from 'vitest';
import { AutoAnalysisProvider, MockAnalysisProvider, OpenRouterAnalysisProvider } from '../src/services/analyzer';

const response = (value: unknown, model = 'test/free-model') => new Response(JSON.stringify({
  id: 'gen-' + model,
  model,
  choices: [{ message: { content: JSON.stringify(value) }, finish_reason: 'stop' }]
}), { status: 200, headers: { 'Content-Type': 'application/json' } });

const individualResult = (documentId: string, companyName: string) => ({
  summary: 'The source names ' + companyName + '.',
  facts: [{
    key: 'company_name',
    value: companyName,
    evidence: [{ documentId, quote: 'Company Name: ' + companyName }]
  }],
  findings: [],
  limitations: []
});

describe('MockAnalysisProvider', () => {
  it('detects conflicting company names and revenue values with source evidence', async () => {
    const result = await new MockAnalysisProvider().analyze([
      { id: '1', filename: 'a.txt', extracted_text: 'Company Name: Northstar Technologies Private Limited\nRevenue: ₹1.25 crore' },
      { id: '2', filename: 'b.txt', extracted_text: 'Company Name: Northstar Technology Private Limited\nRevenue: ₹1.08 crore' }
    ], 'Compare company names and revenue');
    expect(result.facts.length).toBeGreaterThanOrEqual(2);
    expect(result.findings.some((finding) => finding.category === 'discrepancy')).toBe(true);
    expect(result.findings.every((finding) => finding.evidence.length > 0)).toBe(true);
  });
});

describe('OpenRouterAnalysisProvider two-stage workflow', () => {
  it('analyses documents independently before collective synthesis and validates evidence', async () => {
    const docs = [
      { id: 'doc-1', filename: 'application.txt', extracted_text: 'Company Name: Northstar Technologies Private Limited. Revenue: INR 1.25 crore.' },
      { id: 'doc-2', filename: 'supporting.txt', extracted_text: 'Company Name: Northstar Technology Private Limited. Revenue: INR 1.08 crore.' }
    ];
    const synthesis = {
      summary: 'The company name and revenue differ between the two documents.',
      findings: [{
        category: 'discrepancy',
        title: 'Company name mismatch',
        description: 'The company names are not identical.',
        severity: 'high',
        evidence: [
          { documentId: 'doc-1', quote: 'Company Name: Northstar Technologies Private Limited' },
          { documentId: 'doc-2', quote: 'Company Name: Northstar Technology Private Limited' }
        ]
      }],
      limitations: []
    };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(individualResult('doc-1', 'Northstar Technologies Private Limited'), 'model-a'))
      .mockResolvedValueOnce(response(individualResult('doc-2', 'Northstar Technology Private Limited'), 'model-a'))
      .mockResolvedValueOnce(response(synthesis, 'model-a'));
    const provider = new OpenRouterAnalysisProvider({ apiKey: 'test-key', fetcher });
    const result = await provider.analyze(docs, 'Compare names and revenue');

    expect(fetcher).toHaveBeenCalledTimes(3);
    const firstRequest = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    const secondRequest = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    const thirdRequest = JSON.parse(String(fetcher.mock.calls[2][1]?.body));
    expect(firstRequest.messages[1].content).toContain('independent_document_analysis');
    expect(firstRequest.messages[1].content).toContain('application.txt');
    expect(firstRequest.messages[1].content).not.toContain('supporting.txt');
    expect(secondRequest.messages[1].content).toContain('supporting.txt');
    expect(secondRequest.messages[1].content).not.toContain('application.txt');
    expect(thirdRequest.messages[1].content).toContain('collective_comparison');
    expect(thirdRequest.messages[1].content).toContain('independentlyAnalysedDocuments');
    expect(firstRequest.response_format).toEqual({ type: 'json_object' });
    expect(firstRequest.reasoning).toEqual({ effort: 'none' });
    expect(result.provider).toContain(':two-stage');
    expect(result.facts).toHaveLength(2);
    expect(result.findings.some((finding) => finding.title === 'Company name mismatch')).toBe(true);
    expect(result.findings[0].evidence).toHaveLength(2);
  });

  it('splits a long document into overlapping chunks before synthesis', async () => {
    const source = { id: 'doc-long', filename: 'long.txt', extracted_text: 'A'.repeat(12000) + '\nCompany Name: Long Document Limited' };
    const chunkResult = { summary: 'Chunk inspected.', facts: [], findings: [], limitations: [] };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(chunkResult))
      .mockResolvedValueOnce(response(chunkResult))
      .mockResolvedValueOnce(response(chunkResult))
      .mockResolvedValueOnce(response({ summary: 'All chunks were compared.', findings: [], limitations: [] }));
    const provider = new OpenRouterAnalysisProvider({
      apiKey: 'test-key', fetcher, chunkSize: 5000, maxTotalChars: 15000, maxDocumentChars: 15000
    });
    const result = await provider.analyze([source], 'Summarize this file');
    expect(fetcher).toHaveBeenCalledTimes(4);
    const chunkIndexes = fetcher.mock.calls.slice(0, 3).map((call) => {
      const body = JSON.parse(String(call[1]?.body));
      return JSON.parse(body.messages[1].content).document.chunkIndex;
    });
    expect(chunkIndexes).toEqual([1, 2, 3]);
    expect(result.limitations.some((item) => item.includes('overlapping text chunks'))).toBe(true);
  });

  it('returns a useful error for an empty model response', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      id: 'gen-empty', model: 'test/model', choices: [{ message: { content: '' }, finish_reason: 'length' }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const provider = new OpenRouterAnalysisProvider({ apiKey: 'test-key', fetcher });
    await expect(provider.analyze([
      { id: 'doc-1', filename: 'company.txt', extracted_text: 'Company Name: Example Limited' }
    ], 'Summarize the company')).rejects.toThrow('OpenRouter exhausted its output-token budget');
  });

  it('reads text-block JSON content from a compatible chat-completions response', async () => {
    const structured = individualResult('doc-1', 'Example Technologies Private Limited');
    const first = new Response(JSON.stringify({
      model: 'test/text-block-model',
      choices: [{ message: { content: [{ type: 'text', text: JSON.stringify(structured) }] }, finish_reason: 'stop' }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const second = response({ summary: 'Example Technologies appears in the source.', findings: [], limitations: [] });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const provider = new OpenRouterAnalysisProvider({ apiKey: 'test-key', fetcher });
    const result = await provider.analyze([
      { id: 'doc-1', filename: 'company.txt', extracted_text: 'Company Name: Example Technologies Private Limited' }
    ], 'Summarize the company');
    expect(result.facts).toHaveLength(1);
    expect(result.summary).toContain('Example Technologies');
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

describe('AutoAnalysisProvider', () => {
  it('uses a clearly labelled mock fallback for a transient OpenRouter rate limit', async () => {
    const failing = { analyze: vi.fn().mockRejectedValue(new Error('OpenRouter rate limit reached.')) } as unknown as OpenRouterAnalysisProvider;
    const provider = new AutoAnalysisProvider(failing, new MockAnalysisProvider());
    const result = await provider.analyze([
      { id: 'doc-1', filename: 'company.txt', extracted_text: 'Company Name: Example Limited' }
    ], 'Extract company name');
    expect(result.provider).toBe('mock-fallback');
    expect(result.limitations.some((item) => item.includes('temporarily unavailable or rate-limited'))).toBe(true);
  });
});
