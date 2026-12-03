export type DocumentItem = {
  id: string;
  filename: string;
  mime_type: string;
  char_count: number;
  created_at: string;
};
export type Evidence = { documentId: string; filename: string; excerpt: string };
export type Finding = {
  category: 'discrepancy' | 'missing_information' | 'observation';
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high';
  evidence: Evidence[];
};
export type Analysis = {
  id: string;
  provider: string;
  summary: string;
  facts: { key: string; value: string; evidence: Evidence[] }[];
  findings: Finding[];
  limitations: string[];
};
