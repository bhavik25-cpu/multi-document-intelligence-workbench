import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertCircle, AlertTriangle, ArrowDownToLine, ArrowUpRight, Check, CheckCircle2,
  ChevronDown, CircleHelp, Clipboard, Clock3, File, FileImage, FileSpreadsheet, FileText,
  FolderUp, LayoutDashboard, LoaderCircle, Search, ShieldCheck, Sparkles, Trash2, UploadCloud,
  X
} from 'lucide-react';
import { api } from './lib/api';
import type { Analysis, DocumentItem, Finding } from './types';

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
function prettyBytes(chars: number) {
  return new Intl.NumberFormat('en-US').format(chars);
}
function IconForFile({ mime }: { mime: string }) {
  if (mime.includes('pdf') || mime.includes('text')) return <FileText size={19} />;
  if (mime.includes('csv')) return <FileSpreadsheet size={19} />;
  if (mime.includes('image')) return <FileImage size={19} />;
  return <File size={19} />;
}

export default function App() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [prompt, setPrompt] = useState('Compare the company names, registration numbers, addresses and financial figures across all documents. Highlight conflicts and missing information.');
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [tab, setTab] = useState<'findings' | 'facts'>('findings');
  const [query, setQuery] = useState('');
  const [health, setHealth] = useState<'loading' | 'ok' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const filteredDocs = useMemo(() => documents.filter((d) => d.filename.toLowerCase().includes(query.toLowerCase())), [documents, query]);

  async function refresh() {
    try {
      const [docs, status] = await Promise.all([api.listDocuments(), api.health()]);
      setDocuments(docs);
      setHealth(status.status === 'ok' ? 'ok' : 'error');
    } catch { setHealth('error'); }
  }
  useEffect(() => { void refresh(); }, []);

  async function uploadFiles(files: FileList | File[]) {
    if (!files.length) return;
    setBusy(true); setError('');
    try {
      const result = await api.upload(Array.from(files));
      const failures = result.documents.filter((item): item is { filename: string; error: string } => 'error' in item);
      if (failures.length) setError(failures.map((f) => `${f.filename}: ${f.error}`).join(' '));
      await refresh();
      setSelected((current) => [...new Set([...current, ...result.documents.filter((item): item is DocumentItem => 'id' in item).map((item) => item.id)])]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Upload failed.'); }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = ''; }
  }

  async function removeDocument(id: string) {
    setError('');
    try {
      await api.deleteDocument(id);
      setDocuments((items) => items.filter((item) => item.id !== id));
      setSelected((items) => items.filter((item) => item !== id));
      if (analysis) setAnalysis(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not delete the file.'); }
  }

  async function runAnalysis() {
    setBusy(true); setError(''); setAnalysis(null);
    try {
      const result = await api.analyze(selected, prompt);
      setAnalysis(result);
      setTab('findings');
    } catch (e) { setError(e instanceof Error ? e.message : 'Analysis failed.'); }
    finally { setBusy(false); }
  }

  async function copyReport() {
    if (!analysis) return;
    const text = [
      'MULTI-DOCUMENT INTELLIGENCE REPORT',
      analysis.summary,
      '',
      'FINDINGS',
      ...analysis.findings.map((f) => `[${f.severity.toUpperCase()}] ${f.title}\n${f.description}\n${f.evidence.map((e) => `- ${e.filename}: "${e.excerpt}"`).join('\n')}`),
      '',
      'FACTS',
      ...analysis.facts.map((f) => `${f.key}: ${f.value} (${f.evidence.map((e) => e.filename).join(', ')})`),
      '',
      'LIMITATIONS',
      ...analysis.limitations.map((item) => `- ${item}`)
    ].join('\n');
    await navigator.clipboard.writeText(text);
  }
  async function copyJson() {
    if (analysis) await navigator.clipboard.writeText(JSON.stringify(analysis, null, 2));
  }

  const severityIcon = (finding: Finding) => finding.category === 'discrepancy'
    ? <AlertTriangle size={17} /> : finding.category === 'missing_information'
      ? <Search size={17} /> : <Activity size={17} />;

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-mark"><Sparkles size={19} /></span><span>INSIGHTDESK <i>✳</i></span></a>
        <nav className="top-nav"><span className="nav-active"><LayoutDashboard size={16} /> Workspace</span><span><CircleHelp size={16} /> Guide</span></nav>
        <div className="top-actions"><span className={`connection ${health}`}><span />{health === 'ok' ? 'SYSTEM CONNECTED' : health === 'loading' ? 'CONNECTING' : 'API OFFLINE'}</span><span className="avatar">BD</span></div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span /> DOCUMENT INTELLIGENCE WORKSPACE</div>
          <h1>Clarity across<br /><em>every document.</em></h1>
          <p>Bring your files together. Surface what matters. Trace every insight back to its source.</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="art-card art-back"><span /><span /><span /></div>
          <div className="art-card art-front"><Sparkles size={22} /><b>DOCUMENT<br />INTELLIGENCE</b><small>Extract · Compare · Understand</small></div>
          <div className="art-glow" />
        </div>
      </section>

      <div className="workspace-grid">
        <section className="left-column">
          <div className="panel upload-panel">
            <div className="panel-heading"><div><div className="step-label">STEP 01</div><h2>Build your library</h2><p>Start by adding the documents you want to understand.</p></div><span className="heading-icon"><FolderUp size={21} /></span></div>
            <input ref={fileInput} type="file" multiple accept=".pdf,.txt,.csv,.png,.jpg,.jpeg" hidden onChange={(e) => e.target.files && void uploadFiles(e.target.files)} />
            <div className={`drop-zone ${dragging ? 'dragging' : ''} ${busy ? 'disabled' : ''}`}
              role="button"
              tabIndex={busy ? -1 : 0}
              aria-label="Upload multiple documents"
              aria-disabled={busy}
              onKeyDown={(e) => {
                if (!busy && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  fileInput.current?.click();
                }
              }}
              onDragOver={(e) => { e.preventDefault(); if (!busy) setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); if (!busy) void uploadFiles(e.dataTransfer.files); }}
              onClick={() => !busy && fileInput.current?.click()}>
              <div className="upload-icon">{busy ? <LoaderCircle className="spin" size={23} /> : <UploadCloud size={23} />}</div>
              <b>{busy ? 'Processing your files…' : 'Drop your files here'}</b>
              <span>or <strong>browse files</strong> from your computer</span>
              <small>PDF, TXT, CSV, PNG, JPG · Up to 10 MB each</small>
            </div>
            <div className="library-toolbar"><span>DOCUMENT LIBRARY <b>{documents.length}</b></span><div className="search-box"><Search size={14} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search files" /></div></div>
            <div className="document-list">
              {filteredDocs.length === 0 ? <div className="empty-docs"><FolderUp size={26} /><b>{documents.length ? 'No matching files' : 'Your library is empty'}</b><span>Upload documents to get started.</span></div> :
                filteredDocs.map((doc) => <div
                  className={`document-row ${selected.includes(doc.id) ? 'chosen' : ''}`}
                  key={doc.id}
                  role="checkbox"
                  aria-checked={selected.includes(doc.id)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected((current) => current.includes(doc.id) ? current.filter((id) => id !== doc.id) : [...current, doc.id]);
                    }
                  }}
                  onClick={() => setSelected((current) => current.includes(doc.id) ? current.filter((id) => id !== doc.id) : [...current, doc.id])}>
                  <div className="file-type-icon"><IconForFile mime={doc.mime_type} /></div><div className="file-meta"><b title={doc.filename}>{doc.filename}</b><small>{prettyBytes(doc.char_count)} extracted characters · {doc.mime_type.split('/')[1]?.toUpperCase()}</small></div>
                  <div className="select-check">{selected.includes(doc.id) && <Check size={14} />}</div>
                  <button className="remove-file" title="Remove document" onClick={(e) => { e.stopPropagation(); void removeDocument(doc.id); }}><Trash2 size={15} /></button>
                </div>)
              }
            </div>
            <div className="selection-footer"><span><b>{selected.length}</b> of {documents.length} selected</span><button className="text-button" onClick={() => setSelected(selected.length === documents.length ? [] : documents.map((d) => d.id))}>{selected.length === documents.length ? 'Deselect all' : 'Select all'}</button></div>
          </div>
        </section>

        <section className="right-column">
          <div className="panel prompt-panel"><div className="panel-heading"><div><div className="step-label">STEP 02</div><h2>Analysis instruction</h2><p>Tell the workbench what you want to discover.</p></div><span className="heading-icon"><Sparkles size={21} /></span></div>
            <label className="field-label" htmlFor="prompt">YOUR PROMPT</label>
            <textarea id="prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={5} placeholder="Compare the company names, addresses and financial figures across all documents…" />
            <div className="prompt-hint"><Sparkles size={13} /> Be specific for more useful results.</div>
            <button className="analyze-button" disabled={busy || !selected.length || prompt.trim().length < 3 || health !== 'ok'} onClick={() => void runAnalysis()}>
              {busy ? <><LoaderCircle className="spin" size={17} /> Analyzing documents…</> : <><Sparkles size={17} /> Analyze {selected.length || ''} document{selected.length === 1 ? '' : 's'} <ArrowUpRight size={16} /></>}
            </button>
            <div className="privacy-note"><ShieldCheck size={14} /> Documents are analyzed separately and compared with source traceability.</div>
          </div>
          <div className="workflow-card"><div className="workflow-head"><div><div className="step-label">HOW IT WORKS</div><h3>From files to findings</h3></div><Sparkles size={17} /></div><div className="workflow-steps"><div><span>1</span><b>Extract</b><small>Read text from each file</small></div><i /><div><span>2</span><b>Compare</b><small>Check facts across sources</small></div><i /><div><span>3</span><b>Understand</b><small>Review cited insights</small></div></div></div>
        </section>
      </div>

      {error && <div className="error-banner" role="alert" aria-live="polite"><AlertCircle size={16} />{error}<button onClick={() => setError('')}><X size={14} /></button></div>}

      <section className="results-section">
        <div className="results-heading"><div><div className="step-label">STEP 03</div><h2>Analysis results</h2><p>Your consolidated intelligence report will appear here.</p></div>
          {analysis && <div className="result-actions"><button className="outline-button" onClick={() => void copyReport()}><Clipboard size={15} /> Copy report</button><button className="outline-button" onClick={() => void copyJson()}><ArrowDownToLine size={15} /> Copy JSON</button></div>}
        </div>
        {!analysis ? <div className="results-empty"><div className="empty-art"><FileText size={28} /><span /><span /><span /></div><b>Insights are waiting to be discovered</b><span>Upload your documents, write an instruction, and run your first analysis.</span></div> :
          <div className="results-content">
            <div className="summary-card"><div className="summary-title"><span className="summary-icon"><Sparkles size={17} /></span><div><b>Consolidated summary</b><small>Generated by {analysis.provider}</small></div><span className="heuristic-badge">{analysis.provider.startsWith('mock') ? 'HEURISTIC ANALYSIS' : 'LLM ANALYSIS'}</span></div><p>{analysis.summary}</p></div>
            <div className="result-tabs"><button className={tab === 'findings' ? 'active' : ''} onClick={() => setTab('findings')}>Findings <span>{analysis.findings.length}</span></button><button className={tab === 'facts' ? 'active' : ''} onClick={() => setTab('facts')}>Extracted facts <span>{analysis.facts.length}</span></button></div>
            {tab === 'findings' ? <div className="finding-list">{analysis.findings.length ? analysis.findings.map((finding, index) => <div className="finding-card" key={`${finding.title}-${index}`}><div className={`finding-icon ${finding.category}`}>{severityIcon(finding)}</div><div className="finding-body"><div className="finding-title"><b>{finding.title}</b><span className={`severity ${finding.severity}`}>{finding.severity}</span></div><p>{finding.description}</p>{finding.evidence.length > 0 && <div className="evidence-list"><span className="evidence-label">SOURCE EVIDENCE</span>{finding.evidence.map((e, i) => <div className="evidence-item" key={`${e.documentId}-${i}`}><FileText size={13} /><div><b>{e.filename}</b><small>“{e.excerpt}”</small></div></div>)}</div>}</div></div>) : <div className="no-findings"><CheckCircle2 size={20} /> No findings were generated for the recognized fields.</div>}</div> :
              <div className="facts-table-wrap"><table className="facts-table"><thead><tr><th>FIELD</th><th>EXTRACTED VALUE</th><th>SOURCE</th></tr></thead><tbody>{analysis.facts.map((fact, index) => <tr key={`${fact.key}-${index}`}><td>{fact.key.replace(/_/g, ' ')}</td><td>{fact.value}</td><td>{fact.evidence.map((e) => e.filename).join(', ')}</td></tr>)}</tbody></table>{!analysis.facts.length && <div className="no-findings">No structured facts recognized.</div>}</div>}
            <div className="limitations"><div><AlertCircle size={15} /><b>Important limitations</b></div><ul>{analysis.limitations.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
          </div>
        }
      </section>
      <footer className="footer"><span>INSIGHTDESK <i>✳</i> MULTI-DOCUMENT INTELLIGENCE</span><span>Multi-document workspace <i>·</i> Backend-managed AI</span></footer>
    </main>
  );
}
