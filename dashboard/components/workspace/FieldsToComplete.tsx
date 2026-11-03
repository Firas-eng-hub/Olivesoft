"use client";

import { Download } from "lucide-react";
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
  return <section className="pp-card pp-todo" aria-label="Fields to complete">
    <div className="pp-card-head">
      <h3>Fields to complete ({fields.length})</h3>
      <button type="button" className="btn btn-ghost btn-sm" onClick={download}><Download size={15} /> a_completer.md</button>
    </div>
    <p className="pp-note">Highlighted in yellow in the PPTX. Fill them in before sending.</p>
    <ul className="pp-fields">{fields.map((f, i) => <li key={i}><mark>{f.field}</mark><span>Slide {f.slide ?? "–"}. {f.expected}</span></li>)}</ul>
  </section>;
}
