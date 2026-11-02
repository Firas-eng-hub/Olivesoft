"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { BookOpen, BrainCircuit, CloudUpload, FileQuestion, Layers, Database, FileText, FolderOpen, LockKeyhole, Search, ShieldCheck, X } from "lucide-react";
import { friendlyError } from "@/lib/copy";

// Five knowledge families (RAG asset types cv, stack, project, client, tool); n8n 12/03 index them.
type Kind = "cv" | "expertise" | "project" | "client" | "tool";
type StoredKind = Kind | "other";
type Pending = { key: string; file: File; kind: Kind };
type StoredDocument = { id: string; docId: string; kind: StoredKind; name: string; version: number; state: string; storagePath: string; uploadedAt: string };
const kinds: Kind[] = ["cv", "expertise", "project", "client", "tool"];
const plural: Record<StoredKind, string> = { cv: "CVs", expertise: "Expertise", project: "Project references", client: "Client portfolios", tool: "Tools and accelerators", other: "Other files" };
const labels: Record<StoredKind, string> = { cv: "CV", expertise: "Expertise", project: "Project reference", client: "Client portfolio", tool: "Tool or accelerator", other: "Unrecognised type" };
const stateLabel = (state: string) => state === "indexed" ? "Ready" : state === "failed" ? "Indexing failed" : ["indexing", "pending", "uploaded"].includes(state) ? "Processing" : "Not indexed";
const accepted = ["pdf", "docx", "txt"];
const maxBytes = 4 * 1024 * 1024;

function KindIcon({ kind, size }: { kind: StoredKind; size: number }) {
  return kind === "expertise" ? <BrainCircuit size={size} /> : kind === "project" ? <BookOpen size={size} /> : kind === "client" ? <FolderOpen size={size} /> : kind === "tool" ? <Database size={size} /> : kind === "other" ? <FileQuestion size={size} /> : <FileText size={size} />;
}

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
  const [family, setFamily] = useState<StoredKind | "all">("all");
  const [sort, setSort] = useState<"recent" | "name">("recent");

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

  const families: StoredKind[] = [...kinds, ...(documents.some((item) => item.kind === "other") ? ["other" as const] : [])];
  const count = (family: StoredKind) => documents.filter((item) => item.kind === family).length;
  const needle = query.trim().toLowerCase();
  const matches = documents
    .filter((item) => (family === "all" || item.kind === family) && (!needle || `${item.name} ${labels[item.kind]}`.toLowerCase().includes(needle)))
    .sort((x, y) => sort === "name" ? x.name.localeCompare(y.name) : new Date(y.uploadedAt).getTime() - new Date(x.uploadedAt).getTime());
  const groups = families.map((key) => ({ key, items: matches.filter((item) => item.kind === key) })).filter((group) => group.items.length);
  const readyCount = documents.filter((item) => item.state === "indexed").length;
  const processingCount = documents.filter((item) => ["indexing", "pending", "uploaded"].includes(item.state)).length;
  const needsPassword = !initialPassword;
  const flow = [
    ["Upload", "Choose the document family, then drop the files."],
    ["Secure storage", "Files are stored privately, visible only to your team."],
    ["Indexing", "Text is extracted and prepared for matching. This takes a moment."],
    ["Evidence", "Matches cite the stored source for review."],
  ];

  return <div className="knowledge-view">
    <section className="knowledge-hero">
      <div className="knowledge-hero-copy">
        <span className="kicker"><span className="pulse-dot" />Internal knowledge</span>
        <h1>Knowledge base<span className="accent-dot">.</span></h1>
        <p>CVs, expertise, project references, client portfolios and tools: the evidence behind every match and proposal.</p>
        <div className="knowledge-hero-stats">
          <div><strong>{documents.length}</strong><span>Documents</span></div>
          <div><strong>{readyCount}</strong><span>Ready for matching</span></div>
          {processingCount > 0 && <div><strong>{processingCount}</strong><span>Processing</span></div>}
        </div>
      </div>
      <div className="knowledge-orbit" aria-hidden="true"><span className="orbit-ring" /><span className="orbit-ring ring-2" /><span className="orbit-core"><BrainCircuit size={28} /></span><span className="orbit-node node-a"><FolderOpen size={14} /> Files</span><span className="orbit-node node-b"><Database size={14} /> Index</span><span className="orbit-node node-c"><BookOpen size={14} /> Evidence</span></div>
    </section>

    <div className="knowledge-layout">
      <section className="panel knowledge-catalog">
        <div className="knowledge-catalog-head"><div><span className="eyebrow">Add documents</span><h2>Upload</h2></div><span className="muted-inline"><ShieldCheck size={15} /> Private to your team</span></div>
        <div className="kind-tabs" role="group" aria-label="Document type">{kinds.map((option) => <button key={option} aria-pressed={kind === option} className={kind === option ? "active" : ""} onClick={() => setKind(option)}><KindIcon kind={option} size={14} /> {labels[option]}</button>)}</div>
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
          <div className="file-list">{queue.map((item) => <div className="file-row" key={item.key}>
            <span className={`file-icon kind-${item.kind}`}><KindIcon kind={item.kind} size={18} /></span>
            <div className="file-copy"><strong>{item.file.name}</strong><small>{labels[item.kind]} · {sizeLabel(item.file.size)}</small></div>
            <span className={`file-state${busy ? " uploading" : ""}`}><span className="dot dot-amber" /> {busy ? "Uploading" : "Waiting"}</span>
            <button className="icon-button" onClick={() => setQueue((current) => current.filter((entry) => entry.key !== item.key))} aria-label={`Remove ${item.file.name} from selection`}><X size={15} /></button>
          </div>)}</div>
          <div className="upload-foot">
            {needsPassword && <div className="upload-access"><LockKeyhole size={15} /><input type="password" aria-label="Team upload password" placeholder="Team password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="off" /></div>}
            {!configured && <span className="muted-inline">Uploads are temporarily unavailable.</span>}
            <button className="btn btn-primary" disabled={!configured || !password || busy} onClick={uploadSelected}><CloudUpload size={16} /> {busy ? "Uploading..." : `Upload ${queue.length} file${queue.length === 1 ? "" : "s"}`}</button>
          </div>
        </>}
      </section>
      <aside className="panel knowledge-flow">
        <span className="eyebrow">How it works</span>
        <h3>Evidence, end to end.</h3>
        <ol>{flow.map(([title, text], index) => <li key={title} style={{ animationDelay: `${index * 110}ms` }}><span>{String(index + 1).padStart(2, "0")}</span><div><strong>{title}</strong><small>{text}</small></div></li>)}</ol>
      </aside>
    </div>

    <section className="panel library">
      <div className="library-head">
        <div><span className="eyebrow">Document library</span><h2>Saved documents <span className="count-badge">{documents.length}</span></h2></div>
        <div className="library-controls">
          <label className="search-field"><Search size={15} /><input aria-label="Search saved documents" placeholder="Search documents..." value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          <div className="segmented" role="group" aria-label="Sort documents">{(["recent", "name"] as const).map((option) => <button key={option} aria-pressed={sort === option} onClick={() => setSort(option)}>{option === "recent" ? "Newest" : "A–Z"}</button>)}</div>
        </div>
      </div>
      <div className="family-cards">
        <button className={`family-card${family === "all" ? " active" : ""}`} aria-pressed={family === "all"} onClick={() => setFamily("all")}><span className="family-icon"><Layers size={16} /></span><span>All</span><strong>{documents.length}</strong></button>
        {families.map((key) => <button key={key} className={`family-card kind-${key}${family === key ? " active" : ""}`} aria-pressed={family === key} onClick={() => setFamily(key)}><span className="family-icon"><KindIcon kind={key} size={16} /></span><span>{plural[key]}</span><strong>{count(key)}</strong></button>)}
      </div>
      {documentsError && <p className="form-error" role="alert">{documentsError}</p>}
      {groups.length ? <div className="library-groups">{groups.map((group) => <div className="library-group" key={group.key}>
        <div className="library-group-head"><span className={`file-icon kind-${group.key}`}><KindIcon kind={group.key} size={16} /></span><strong>{plural[group.key]}</strong><span className="count-badge">{group.items.length}</span></div>
        <div className="library-table" role="table" aria-label={plural[group.key]}>
          <div className="library-row library-row-head" role="row"><span role="columnheader">Name</span><span role="columnheader">Version</span><span role="columnheader">Added</span><span role="columnheader">Status</span></div>
          {group.items.map((item) => <div className="library-row" role="row" key={item.id}>
            <span role="cell" className="library-name"><FileText size={15} /><span title={item.name}>{item.name}</span></span>
            <span role="cell" className="library-version">{item.version ? `v${item.version}` : "—"}</span>
            <span role="cell" className="library-date">{new Date(item.uploadedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
            <span role="cell"><em className={`doc-state state-${item.state === "indexed" ? "ready" : item.state === "failed" ? "failed" : "working"}`}>{stateLabel(item.state)}</em></span>
          </div>)}
        </div>
      </div>)}</div> : <div className="empty"><span className="empty-icon"><FolderOpen size={22} /></span><strong>{documents.length ? "No documents match" : "No documents yet"}</strong><span>{documents.length ? "Try another search or family." : "Uploaded files appear here, grouped by family."}</span></div>}
    </section>
  </div>;
}
