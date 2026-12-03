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
    const requestBody = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(requestBody.max_tokens).toBe(6000);
    expect(requestBody.reasoning).toEqual({ effort: 'low' });
    expect(requestBody.provider).toEqual({ allow_fallbacks: true, require_parameters: true });
    expect(requestBody.response_format.type).toBe('json_schema');
    expect(requestBody.response_format.json_schema.strict).toBe(true);
    expect(requestBody.response_format.json_schema.schema.required).toEqual(['summary', 'facts', 'findings', 'limitations']);
    expect(requestBody.plugins).toContainEqual({ id: 'response-healing' });
    expect(result.provider).toContain('openrouter:test/free-model');
    expect(result.facts).toHaveLength(1);
    expect(result.facts[0].evidence[0].filename).toBe('company.txt');
    expect(result.findings).toHaveLength(1);
    expect(result.limitations.some((item) => item.includes('omitted'))).toBe(true);
  });

  it('extracts valid JSON from a fenced response with surrounding prose', async () => {
    const sourceText = 'Company Name: Example Technologies Private Limited';
    const structured = {
      summary: 'Example Technologies is named in the source.',
      facts: [{
        key: 'company_name',
        value: 'Example Technologies Private Limited',
        evidence: [{ documentId: 'doc-1', quote: 'Company Name: Example Technologies Private Limited' }]
      }],
      findings: [],
      limitations: []
    };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      model: 'test/json-model',
      choices: [{
        message: { content: 'Here is the result:\\n```json\\n' + JSON.stringify(structured) + '\\n```\\n' },
        finish_reason: 'stop'
      }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const provider = new OpenRouterAnalysisProvider({ apiKey: 'test-key', fetcher });

    const result = await provider.analyze([
      { id: 'doc-1', filename: 'company.txt', extracted_text: sourceText }
    ], 'Summarize the company');

    expect(result.facts).toHaveLength(1);
    expect(result.summary).toContain('Example Technologies');
  });

  it('explains an empty response caused by the model exhausting its reasoning token budget', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      id: 'gen-empty',
      model: 'test/reasoning-model',
      choices: [{ message: { content: '' }, finish_reason: 'length' }],
      usage: {
        completion_tokens: 6000,
        completion_tokens_details: { reasoning_tokens: 5900 }
      }
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const provider = new OpenRouterAnalysisProvider({ apiKey: 'test-key', fetcher });

    await expect(provider.analyze([
      { id: 'doc-1', filename: 'company.txt', extracted_text: 'Company Name: Example Limited' }
    ], 'Summarize the company')).rejects.toThrow(
      'OpenRouter returned no visible analysis because the model exhausted its output-token budget'
    );
  });

  it('reads text-block content returned by compatible chat-completion providers', async () => {
    const sourceText = 'Company Name: Example Technologies Private Limited';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      model: 'test/text-block-model',
      choices: [{
        message: {
          content: [{ type: 'text', text: JSON.stringify({
            summary: 'Example Technologies is named in the source.',
            facts: [{
              key: 'company_name',
              value: 'Example Technologies Private Limited',
              evidence: [{ documentId: 'doc-1', quote: 'Company Name: Example Technologies Private Limited' }]
            }],
            findings: [],
            limitations: []
          }) }]
        },
        finish_reason: 'stop'
      }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const provider = new OpenRouterAnalysisProvider({ apiKey: 'test-key', fetcher });

    const result = await provider.analyze([
      { id: 'doc-1', filename: 'company.txt', extracted_text: sourceText }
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
