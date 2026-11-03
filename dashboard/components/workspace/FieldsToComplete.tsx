"use client";

import { Download, ListChecks } from "lucide-react";
import type { FieldToComplete } from "@/lib/types";

/** Builds a_completer.md from the list n8n stored with the deck; the dashboard only formats it. */
export function fieldsMarkdown(organization: string, fields: FieldToComplete[]): string {
  const cell = (value: string) => value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  const rows = fields.map((f) => `| ${f.slide ?? "–"} | ${cell(f.field)} | ${cell(f.expected)} |`);
  return [`# À compléter – ${organization}`, "", "Champs surlignés en jaune dans le PPTX, à remplir avant l’envoi.", "",
    "| Slide | Champ | Information attendue |", "| --- | --- | --- |", ...rows, ""].join("\n");
}

/** The [fields] a ready tender deck still needs, with the slide and the information expected. */
export default function FieldsToComplete({ fields, organization }: { fields: FieldToComplete[]; organization: string }) {
  if (!fields.length) return null;
  const download = () => {
    const url = URL.createObjectURL(new Blob([fieldsMarkdown(organization, fields)], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "a_completer.md";
    link.click();
    URL.revokeObjectURL(url);
  };
  return <details className="preview-actions" style={{ display: "block" }}>
    <summary style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, cursor: "pointer" }}>
      <strong style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><ListChecks size={15} /> À compléter ({fields.length})</strong>
      <button type="button" className="btn btn-ghost btn-sm" onClick={(event) => { event.preventDefault(); download(); }}><Download size={15} /> a_completer.md</button>
    </summary>
    <table style={{ width: "100%", marginTop: 12, fontSize: 13, borderCollapse: "collapse" }}>
      <thead><tr><th style={{ textAlign: "left" }}>Slide</th><th style={{ textAlign: "left" }}>Champ</th><th style={{ textAlign: "left" }}>Information attendue</th></tr></thead>
      <tbody>{fields.map((f, i) => <tr key={i}><td>{f.slide ?? "–"}</td><td><mark>{f.field}</mark></td><td>{f.expected}</td></tr>)}</tbody>
    </table>
  </details>;
}
