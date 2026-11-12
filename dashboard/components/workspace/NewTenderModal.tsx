"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, FileUp, Plus, ShieldCheck, X } from "lucide-react";
import type { DiscoveryItem } from "@/components/Discovery";

export type TenderInput = { title: string; organization: string; summary: string; deadline: string; requirements?: string[]; source?: "manual" | "ted" | "tavily" | "serpapi"; sourceUrl?: string; file?: File | null };
const tenderFileTypes = ["pdf", "docx", "txt"];
const tenderFileMax = 10 * 1024 * 1024;
// Off until workflow 27, migration 031 and Storage CORS for the dashboard origin are live (handover finding O-H1).
const TENDER_FILE_UPLOAD = false;

/** Keeps Escape and Tab inside an open dialog and restores focus on close. */
export function useDialogFocus(dialogRef: React.RefObject<HTMLDivElement | null>, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); onCloseRef.current(); return; }
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusables = Array.from(dialog.querySelectorAll<HTMLElement>("button, input, textarea, select, a[href]")).filter((element) => !element.hasAttribute("disabled"));
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (active === last || !dialog.contains(active))) { event.preventDefault(); first.focus(); }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => { window.removeEventListener("keydown", onKeyDown); previouslyFocused?.focus(); };
  }, [dialogRef]);
}

export default function NewTenderModal({ onClose, onCreate, discovery }: { onClose: () => void; onCreate: (input: TenderInput) => Promise<void> | void; discovery?: DiscoveryItem | null }) {
  const [form, setForm] = useState<TenderInput>({ title: discovery?.title.slice(0, 100) ?? "", organization: discovery?.organization === "Review source" ? "" : discovery?.organization.slice(0, 80) ?? "", summary: discovery?.summary.slice(0, 700) ?? "", deadline: discovery?.deadline?.slice(0, 10) ?? "", source: discovery?.source.toLowerCase() as "ted" | "tavily" | "serpapi" | undefined, sourceUrl: discovery?.url });
  const [requirementsText, setRequirementsText] = useState(discovery?.requirements?.join("\n") ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(dialogRef, onClose);
  const [touched, setTouched] = useState({ title: false, organization: false, summary: false, requirements: false });
  const invalidTitle = form.title.trim().length < 4;
  const invalidOrganization = form.organization.trim().length < 2;
  // With a tender file, n8n extracts the summary and quoted requirements; both fields become optional.
  const fileKind = file?.name.split(".").pop()?.toLowerCase() ?? "";
  const invalidFile = file !== null && (!tenderFileTypes.includes(fileKind) || file.size === 0 || file.size > tenderFileMax);
  const invalidSummary = file ? form.summary.trim().length > 700 : form.summary.trim().length < 12;
  const requirements = requirementsText.split("\n").map((item) => item.trim()).filter(Boolean);
  const invalidRequirements = !file && requirements.length === 0;
  const invalidDeadline = Boolean(discovery) && (!/^\d{4}-\d{2}-\d{2}$/.test(form.deadline) || form.deadline < new Date().toISOString().slice(0, 10));
  const valid = !invalidTitle && !invalidOrganization && !invalidSummary && !invalidRequirements && !invalidDeadline && !invalidFile;
  const trimNotes = discovery ? [
    discovery.title.length > 100 ? `title trimmed to 100/${discovery.title.length} characters` : "",
    discovery.organization.length > 80 ? `organization trimmed to 80/${discovery.organization.length} characters` : "",
    discovery.summary.length > 700 ? `summary trimmed to 700/${discovery.summary.length} characters` : "",
  ].filter(Boolean).join(" · ") : "";
  async function submit(event: FormEvent) { event.preventDefault(); if (!valid || submitting) return; setSubmitting(true); try { await onCreate({ ...form, requirements, file }); } finally { setSubmitting(false); } }
  const touch = (field: keyof typeof touched) => () => setTouched((current) => ({ ...current, [field]: true }));

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" ref={dialogRef}>
      <div className="modal-head">
        <div>
          <span className="eyebrow">New opportunity</span>
          <h2 id="modal-title">Add an opportunity</h2>
          <p>{discovery ? "Check the source and correct these fields before submitting." : TENDER_FILE_UPLOAD ? "Enter the details or attach the tender file." : "Enter the details from the tender notice."}</p>
          {trimNotes && <p className="field-note">{trimNotes}</p>}
          {discovery && <a className="text-link" href={discovery.url} target="_blank" rel="noopener noreferrer">Open original notice <ArrowUpRight size={15} /></a>}
        </div>
        <button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button>
      </div>
      <form onSubmit={submit} className="form-stack">
        <label>Opportunity title
          <input autoFocus value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} onBlur={touch("title")} placeholder="e.g. Digital Infrastructure Program" maxLength={100} required aria-invalid={touched.title && invalidTitle} aria-describedby={touched.title && invalidTitle ? "tender-title-hint" : undefined} />
          {touched.title && invalidTitle && <span id="tender-title-hint" className="field-hint">At least 4 characters</span>}
        </label>
        <div className="form-grid">
          <label>Organization
            <input value={form.organization} onChange={(event) => setForm({ ...form, organization: event.target.value })} onBlur={touch("organization")} placeholder="Organization name" maxLength={80} required aria-invalid={touched.organization && invalidOrganization} aria-describedby={touched.organization && invalidOrganization ? "tender-organization-hint" : undefined} />
            {touched.organization && invalidOrganization && <span id="tender-organization-hint" className="field-hint">At least 2 characters</span>}
          </label>
          <label>Deadline
            <input type="date" value={form.deadline} onChange={(event) => setForm({ ...form, deadline: event.target.value })} required={Boolean(discovery)} aria-invalid={invalidDeadline} aria-describedby="tender-deadline-hint" />
            <span id="tender-deadline-hint" className={invalidDeadline ? "field-hint" : "field-note"}>{discovery ? "Choose an upcoming deadline from the source" : "Optional"}</span>
          </label>
        </div>
        <label>Brief summary
          <textarea value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} onBlur={touch("summary")} placeholder="What is the organization looking to achieve?" rows={3} maxLength={700} required={!file} aria-invalid={touched.summary && invalidSummary} aria-describedby={touched.summary && invalidSummary ? "tender-summary-hint" : undefined} />
          {touched.summary && invalidSummary && <span id="tender-summary-hint" className="field-hint">At least 12 characters</span>}
        </label>
        {TENDER_FILE_UPLOAD && !discovery && <label>Tender file (optional)
          <span className={`file-drop${file ? " has-file" : ""}${invalidFile ? " invalid" : ""}`}>
            <FileUp size={18} />
            <span>{file ? file.name : "Drop or choose a PDF, DOCX or TXT"}</span>
            <input type="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" onChange={(event) => setFile(event.target.files?.[0] ?? null)} aria-invalid={invalidFile} aria-describedby="tender-file-hint" />
          </span>
          <span id="tender-file-hint" className={invalidFile ? "field-hint" : "field-note"}>{invalidFile ? "PDF, DOCX or TXT up to 10 MB" : file ? "Summary and requirements will be extracted from the file, with verbatim quotes" : "Up to 10 MB; scanned PDFs need OCR first"}</span>
        </label>}
        <label>Requirements (one per line{file ? ", optional with a file" : ""})
          <textarea value={requirementsText} onChange={(event) => setRequirementsText(event.target.value)} onBlur={touch("requirements")} placeholder="List explicit opportunity requirements" rows={3} maxLength={3000} required={!file} aria-invalid={touched.requirements && invalidRequirements} aria-describedby={touched.requirements && invalidRequirements ? "tender-requirements-hint" : undefined} />
          {touched.requirements && invalidRequirements && <span id="tender-requirements-hint" className="field-hint">Add at least one requirement</span>}
        </label>
        <div className="modal-foot">
          <span><ShieldCheck size={15} /> Sent securely</span>
          <button type="submit" className="btn btn-primary" disabled={!valid || submitting}><Plus size={16} /> {submitting ? "Submitting..." : "Create opportunity"}</button>
        </div>
      </form>
    </div>
  </div>;
}
