import { AnalysisResult, DocumentRecord, Evidence, Finding } from '../types';

type InputDocument = Pick<DocumentRecord, 'id' | 'filename'> & { extracted_text: string };

const patterns: Record<string, RegExp> = {
  company_name: /(?:company\s*name|name\s*of\s*(?:the\s*)?company|legal\s*name)\s*[:\-]?\s*([A-Z][A-Za-z0-9&.,()' -]{2,100})/i,
  revenue: /(?:annual\s*)?revenue\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,.]+\s*(?:crore|cr|lakh|lac|million|billion)?)/i,
  registration: /(?:registration\s*(?:no|number)|cin)\s*[:\-]?\s*([A-Z0-9-]{6,})/i,
  address: /(?:registered\s*)?address\s*[:\-]?\s*([^\n]{8,160})/i,
  liabilities: /(?:total\s*)?liabilities\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,.]+\s*(?:crore|cr|lakh|lac)?)/i
};

function evidence(doc: InputDocument, value: string): Evidence {
  const text = doc.extracted_text;
  const index = text.toLowerCase().indexOf(value.toLowerCase());
  const excerpt = index >= 0 ? text.slice(Math.max(0, index - 75), Math.min(text.length, index + value.length + 100)) : value;
  return { documentId: doc.id, filename: doc.filename, excerpt: excerpt.trim() };
}

export class MockAnalysisProvider {
  async analyze(documents: InputDocument[], prompt: string): Promise<AnalysisResult> {
    const facts: AnalysisResult['facts'] = [];
    const findings: Finding[] = [];
    const limitations = [
      'Heuristic mock analysis is not a generative LLM response.',
      'Values are extracted with simple patterns; manually verify source documents before relying on them.'
    ];
    const extractedByKey = new Map<string, { value: string; doc: InputDocument }[]>();

    for (const doc of documents) {
      for (const [key, pattern] of Object.entries(patterns)) {
        const match = doc.extracted_text.match(pattern);
        if (match?.[1]) {
          const value = match[1].trim().replace(/[.,;]+$/, '');
          const items = extractedByKey.get(key) ?? [];
          items.push({ value, doc });
          extractedByKey.set(key, items);
          facts.push({ key, value, evidence: [evidence(doc, match[0])] });
        }
      }
    }

    for (const [key, values] of extractedByKey.entries()) {
      const distinct = new Map(values.map((item) => [item.value.toLowerCase(), item]));
      if (distinct.size > 1) {
        const entries = [...distinct.values()];
        findings.push({
          category: 'discrepancy',
          title: `Conflicting ${key.replace(/_/g, ' ')} values`,
          description: entries.map((entry) => `${entry.doc.filename}: ${entry.value}`).join(' vs '),
          severity: key === 'company_name' || key === 'registration' ? 'high' : 'medium',
          evidence: entries.map((entry) => evidence(entry.doc, entry.value))
        });
      } else if (values.length === 1 && documents.length > 1) {
        findings.push({
          category: 'missing_information',
          title: `Only one document contains ${key.replace(/_/g, ' ')}`,
          description: `The value "${values[0].value}" was found in ${values[0].doc.filename}; it was not recognized in the other selected documents.`,
          severity: 'low',
          evidence: [evidence(values[0].doc, values[0].value)]
        });
      }
    }

    if (facts.length === 0) {
      findings.push({
        category: 'observation',
        title: 'No structured fields recognized',
        description: 'No company name, revenue, registration number, address, or liabilities were recognized by the mock patterns.',
        severity: 'low',
        evidence: documents.slice(0, 3).map((doc) => ({ documentId: doc.id, filename: doc.filename, excerpt: doc.extracted_text.slice(0, 180) }))
      });
    }

    const summary = facts.length
      ? `Reviewed ${documents.length} document(s) for the instruction: "${prompt}". Recognized ${facts.length} fact(s) and identified ${findings.length} item(s) requiring review.`
      : `Reviewed ${documents.length} document(s) for the instruction: "${prompt}". No structured fields were recognized; inspect extracted text and refine the prompt.`;

    return { provider: 'mock-heuristic', summary, facts, findings, limitations };
  }
}
