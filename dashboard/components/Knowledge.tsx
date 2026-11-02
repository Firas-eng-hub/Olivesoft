"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { BookOpen, BrainCircuit, CloudUpload, Database, FileText, FolderOpen, LockKeyhole, Search, ShieldCheck, X } from "lucide-react";
import { friendlyError } from "@/lib/copy";

// Five knowledge families (RAG asset types cv, stack, project, client, tool); n8n 12/03 index them.
type Kind = "cv" | "expertise" | "project" | "client" | "tool";
type StoredKind = Kind | "other";
type Pending = { key: string; file: File; kind: Kind };
type StoredDocument = { id: string; docId: string; kind: StoredKind; name: string; version: number; state: string; storagePath: string; uploadedAt: string };
const kinds: Kind[] = ["cv", "expertise", "project", "client", "tool"];
const labels: Record<StoredKind, string> = { cv: "CV", expertise: "Expertise", project: "Project reference", client: "Client portfolio", tool: "Tool or accelerator", other: "Unrecognised type" };
const stateLabel = (state: string) => state === "indexed" ? "Ready" : state === "failed" ? "Indexing failed" : ["indexing", "pending", "uploaded"].includes(state) ? "Processing" : "Not indexed";
const accepted = ["pdf", "docx", "txt"];
const maxBytes = 4 * 1024 * 1024;

function sizeLabel(bytes: number) { return bytes < 1048576 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`; }

async function fetchDocuments(password: string): Promise<StoredDocument[]> {
  const response = await fetch("/api/knowledge/documents", { headers: { "x-olivesoft-upload-password": password }, cache: "no-store" });
  const result = await response.json();
  if (!response.ok || !Array.isArray(result.items)) throw new Error(result.error || "Could not load saved documents.");
  return result.items as StoredDocument[];
}

export default function Knowledge({ initialPassword = "" }: { initialPassword?: string }) {
  const picker = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<Kind>("cv");
  const [queue, setQueue] = useState<Pending[]>([]);
  const [documents, setDocuments] = useState<StoredDocument[]>([]);
  const [documentsError, setDocumentsError] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [query, setQuery] = useState("");
  const [password, setPassword] = useState(initialPassword);
  const [configured, setConfigured] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/knowledge/status", { cache: "no-store" }).then((response) => response.json()).then((value) => setConfigured(value.configured === true)).catch(() => setConfigured(false));
  }, []);

  useEffect(() => {
    if (!configured || !initialPassword) return;
    let active = true;
    fetchDocuments(initialPassword).then((items) => { if (active) { setDocuments(items); setDocumentsError(""); } }).catch((cause) => { if (active) setDocumentsError(friendlyError(cause, "We couldn't load your saved documents. Please try again.")); });
    return () => { active = false; };
  }, [configured, initialPassword]);

  function addFiles(files: FileList | File[]) {
    const incoming = Array.from(files);
    const valid = incoming.filter((file) => accepted.includes(file.name.split(".").pop()?.toLowerCase() ?? "") && file.size > 0 && file.size <= maxBytes);
    setError(valid.length === incoming.length ? "" : "Only nonempty PDF, DOCX, or TXT files up to 4 MB can be selected.");
    setQueue((current) => {
      const existing = new Set(current.map((item) => item.key));
      return [...current, ...valid.map((file) => ({ file, kind, key: `${file.name}:${file.size}:${file.lastModified}` })).filter((item) => !existing.has(item.key))];
    });
    if (picker.current) picker.current.value = "";
  }

  function onFilesSelected(event: ChangeEvent<HTMLInputElement>) { if (event.target.files) addFiles(event.target.files); }

  async function uploadSelected() {
    if (!configured || !password || busy) return;
    setBusy(true);
    setError("");
    for (const item of queue) {
      const body = new FormData();
      body.set("file", item.file);
      body.set("kind", item.kind);
      try {
        const response = await fetch("/api/knowledge/upload", { method: "POST", headers: { "x-olivesoft-upload-password": password }, body });
        const result = await response.json();
        if (!response.ok || typeof result.storagePath !== "string" || typeof result.bucket !== "string") throw new Error(result.error || "Upload failed. Please try again.");
        setDocuments((current) => [{ id: result.storagePath, docId: String(result.docId ?? ""), kind: item.kind, name: item.file.name, version: Number(result.version ?? 0), state: "indexing", storagePath: result.storagePath, uploadedAt: new Date().toISOString() }, ...current.filter((document) => document.docId !== result.docId)]);
        setQueue((current) => current.filter((entry) => entry.key !== item.key));
        fetchDocuments(password).then((items) => { setDocuments(items); setDocumentsError(""); }).catch(() => {});
      } catch (cause) {
        setError(friendlyError(cause, `${item.file.name}: Upload failed. Please try again.`));
        break;
      }
    }
    setBusy(false);
  }

  const count = (kind: StoredKind) => documents.filter((item) => item.kind === kind).length;
  const savedCounts = { cv: count("cv"), expertise: count("expertise"), project: count("project"), client: count("client"), tool: count("tool") };
  const visible = queue.filter((item) => `${item.file.name} ${labels[item.kind]}`.toLowerCase().includes(query.toLowerCase()));
  const visibleDocuments = documents.filter((item) => `${item.name} ${labels[item.kind]} ${item.docId}`.toLowerCase().includes(query.toLowerCase()));

  const metrics: { label: string; value: string; icon: React.ReactNode }[] = [
    { label: "CVs", value: String(savedCounts.cv), icon: <FileText size={18} /> },
    { label: "Expertise", value: String(savedCounts.expertise), icon: <BrainCircuit size={18} /> },
    { label: "Projects", value: String(savedCounts.project), icon: <BookOpen size={18} /> },
    { label: "Clients · Tools", value: `${savedCounts.client} · ${savedCounts.tool}`, icon: <Database size={18} /> },
  ];
  const flow = [
    ["Upload", "An authorized teammate selects a CV or expertise file."],
    ["Secure storage", "Files are stored privately, visible only to your team."],
    ["Smart indexing", "Text is extracted and prepared for accurate matching. This takes a moment."],
    ["Evidence review", "Matches cite the stored source for human validation."],
  ];

  return <div className="knowledge-view">
    <section className="knowledge-hero">
      <div className="knowledge-hero-copy">
        <span className="kicker"><span className={`pulse-dot${configured ? "" : " amber"}`} />{configured ? "Internal knowledge · secure private storage" : "Internal knowledge · uploads coming soon"}</span>
        <h1>Knowledge base<span className="accent-dot">.</span></h1>
        <p>Upload CVs, expertise, project references, client portfolios and tools. They power evidence-backed matching and stronger proposals.</p>
        <div className="btn-row"><button className="btn btn-primary" onClick={() => picker.current?.click()}><CloudUpload size={16} /> Choose files</button><span className="muted-inline"><ShieldCheck size={15} /> Files stay private until you submit them</span></div>
      </div>
      <div className="knowledge-orbit" aria-hidden="true"><span className="orbit-ring" /><span className="orbit-ring ring-2" /><span className="orbit-core"><BrainCircuit size={28} /></span><span className="orbit-node node-a"><FolderOpen size={14} /> Files</span><span className="orbit-node node-b"><Database size={14} /> Index</span><span className="orbit-node node-c"><BookOpen size={14} /> Evidence</span></div>
    </section>
    <div className="knowledge-metrics">{metrics.map((metric, index) => <div className="panel knowledge-metric" key={metric.label} style={{ animationDelay: `${index * 60}ms` }}><span className="knowledge-metric-icon">{metric.icon}</span><div><small>{metric.label}</small><strong>{metric.value}</strong></div></div>)}</div>
    <div className="knowledge-layout">
      <section className="panel knowledge-catalog">
        <div className="knowledge-catalog-head">
          <div><span className="eyebrow">Document intake</span><h2>Prepare an upload <span className="count-badge">{queue.length}</span></h2></div>
          <label className="search-field"><Search size={15} /><input aria-label="Search selected files" placeholder="Search files..." value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        </div>
        <div className="kind-tabs" role="group" aria-label="Document type">{kinds.map((option) => <button key={option} aria-pressed={kind === option} className={kind === option ? "active" : ""} onClick={() => setKind(option)}>{labels[option]}</button>)}</div>
        <div className={`dropzone${dragging ? " dragging" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files); }}>
          <input ref={picker} type="file" accept=".pdf,.docx,.txt" multiple onChange={onFilesSelected} aria-label={`Choose ${labels[kind]} files`} />
          <span className="dropzone-icon"><CloudUpload size={24} /></span>
          <strong>Drop {labels[kind].toLowerCase()} files here</strong>
          <p>PDF, DOCX or TXT · up to 4 MB each</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => picker.current?.click()}>Browse files</button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {queue.length > 0 && <>
          <div className="queue-head"><strong>Ready to upload</strong><span>{queue.length} file{queue.length === 1 ? "" : "s"}</span></div>
          {visible.length ? <div className="file-list">{visible.map((item) => <div className="file-row" key={item.key}>
            <span className={`file-icon kind-${item.kind}`}>{item.kind === "expertise" ? <BrainCircuit size={18} /> : item.kind === "project" ? <BookOpen size={18} /> : item.kind === "client" ? <FolderOpen size={18} /> : item.kind === "tool" ? <Database size={18} /> : <FileText size={18} />}</span>
            <div className="file-copy"><strong>{item.file.name}</strong><small>{labels[item.kind]} · {sizeLabel(item.file.size)}</small></div>
            <span className={`file-state${busy ? " uploading" : ""}`}><span className="dot dot-amber" /> {busy ? "Uploading" : "Not uploaded"}</span>
            <button className="icon-button" onClick={() => setQueue((current) => current.filter((entry) => entry.key !== item.key))} aria-label={`Remove ${item.file.name} from selection`}><X size={15} /></button>
          </div>)}</div> : <p className="muted">No selected files match that search.</p>}
          <div className="upload-foot">
            <div className="upload-access"><LockKeyhole size={15} />{configured ? <input type="password" aria-label="Team upload password" placeholder="Team upload password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="off" /> : <span>Uploads are being set up. Check back soon.</span>}</div>
            <button className="btn btn-primary" disabled={!configured || !password || busy} onClick={uploadSelected}><CloudUpload size={16} /> {busy ? "Uploading..." : "Upload files"}</button>
          </div>
        </>}
        {documentsError && <p className="form-error" role="alert">{documentsError}</p>}
        <div className="saved-docs"><strong>Saved documents <span className="count-badge">{documents.length}</span></strong>
          {visibleDocuments.length ? <ul>{visibleDocuments.map((item) => <li key={item.id}><FileText size={14} /><span>{item.name}</span><small>{labels[item.kind]}</small><em className={`doc-state state-${item.state === "indexed" ? "ready" : item.state === "failed" ? "failed" : "working"}`}>{stateLabel(item.state)}</em></li>)}</ul>
            : <p className="muted">{documents.length ? "No saved documents match this search." : "No saved documents yet."}</p>}
        </div>
      </section>
      <aside className="panel knowledge-flow">
        <span className="eyebrow">How it works</span>
        <h3>Evidence, end to end.</h3>
        <ol>{flow.map(([title, text], index) => <li key={title} style={{ animationDelay: `${index * 110}ms` }}><span>{String(index + 1).padStart(2, "0")}</span><div><strong>{title}</strong><small>{text}</small></div></li>)}</ol>
      </aside>
    </div>
  </div>;
}
