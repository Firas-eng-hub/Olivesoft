import { Check, CloudUpload, FileText, Loader2 } from "lucide-react";

// Looping, illustrative micro-animations for the landing feature tiles. No real data is shown.

export function DiscoveryViz() {
  return <div className="viz viz-discovery">
    <div className="radar"><span className="radar-sweep" /><span className="radar-ring r1" /><span className="radar-ring r2" /><span className="radar-ring r3" /><i className="blip b1" /><i className="blip b2" /><i className="blip b3" /><i className="blip b4" /></div>
    <div className="source-stack">{["TED", "Tavily", "SerpApi"].map((source, index) => <span key={source} style={{ animationDelay: `${index * 0.6}s` }}><b /> {source}</span>)}</div>
  </div>;
}

export function PipelineViz() {
  return <div className="viz viz-pipeline">
    <span className="threshold"><em>70%</em></span>
    {[86, 74, 63, 48].map((score, index) => <div key={score} className={`bar-row${score >= 70 ? " in" : ""}`}><span style={{ width: `${score}%`, animationDelay: `${index * 0.18}s` }} /></div>)}
  </div>;
}

export function MatrixViz() {
  const rows: [string, string][] = [["Supported", "green"], ["Partial", "amber"], ["Supported", "green"], ["Unknown", "muted"]];
  return <div className="viz viz-matrix">{rows.map(([label, tone], index) => <div key={index} className="matrix-row" style={{ animationDelay: `${index * 0.45}s` }}><span className="line" /><span className={`pill tone-${tone}`}>{label}</span></div>)}</div>;
}

export function ResearchViz() {
  return <div className="viz viz-research">{[92, 76, 84, 58].map((width, index) => <div key={index} className="research-line"><span style={{ width: `${width}%` }} /><b style={{ animationDelay: `${index * 0.5}s` }}>[{index + 1}]</b></div>)}</div>;
}

export function KnowledgeViz() {
  return <div className="viz viz-knowledge">
    <div className="drop-files">{[0, 1, 2].map((index) => <span key={index} style={{ animationDelay: `${index * 0.9}s` }}><FileText size={14} /></span>)}</div>
    <div className="drop-box"><CloudUpload size={18} /><span className="drop-progress"><i /></span><em><Check size={11} /> Indexed</em></div>
  </div>;
}

export function StudioViz() {
  return <div className="viz viz-studio">
    <div className="slides">{[0, 1, 2].map((index) => <span key={index} className={`slide s${index}`}><i /><i /><i /></span>)}</div>
    <div className="file-badges"><span>PPTX</span><span>PDF</span></div>
  </div>;
}

export function ActivityViz() {
  return <div className="viz viz-activity">{[["Intake", "done"], ["Matching", "run"], ["Proposal", "run2"]].map(([label, state]) => <div key={label} className={`job ${state}`}><span className="job-icon">{state === "done" ? <Check size={12} /> : <Loader2 size={12} className="spin" />}</span><span className="job-label">{label}</span><span className="job-bar"><i /></span></div>)}</div>;
}
