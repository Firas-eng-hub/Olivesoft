"use client";

import Link from "next/link";
import type { FormEvent, ReactNode } from "react";
import { motion } from "motion/react";
import { Activity, ArrowLeft, ArrowRight, Bell, BookOpen, ChevronRight, Command, FolderOpen, LayoutDashboard, Menu, Presentation, Radar, RefreshCcw, Search, X } from "lucide-react";
import OliveMark, { Wordmark } from "@/components/brand/OliveMark";
import { Aurora, Shimmer } from "@/components/motion";
import type { View } from "./shared";

const navItems: { id: View; label: string; icon: ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard size={18} /> },
  { id: "discover", label: "Opportunities", icon: <Search size={18} /> },
  { id: "pipeline", label: "Pipeline", icon: <Radar size={18} /> },
  { id: "knowledge", label: "Knowledge base", icon: <BookOpen size={18} /> },
  { id: "proposals", label: "Proposals", icon: <FolderOpen size={18} /> },
  { id: "activity", label: "Activity", icon: <Activity size={18} /> },
];
export const viewTitles: Record<View, string> = { overview: "Overview", discover: "Opportunities", pipeline: "Pipeline", lead: "Opportunity", knowledge: "Knowledge base", proposals: "Proposals", activity: "Activity" };

export function Sidebar({ view, open, pipelineCount, onNavigate, onClose }: { view: View; open: boolean; pipelineCount: number; onNavigate: (view: View) => void; onClose: () => void }) {
  return <aside className={`sidebar${open ? " sidebar-open" : ""}`}>
    <div className="sidebar-top">
      <button className="brand" onClick={() => onNavigate("overview")} aria-label="OliveSoft overview"><Wordmark size={30} /></button>
      <button className="mobile-only icon-button" onClick={onClose} aria-label="Close menu"><X size={18} /></button>
    </div>
    <span className="sidebar-label">Workspace</span>
    <nav className="main-nav" aria-label="Main navigation">{navItems.map((item) => {
      const active = view === item.id || (view === "lead" && item.id === "pipeline");
      return <button key={item.id} className={`nav-item${active ? " active" : ""}`} onClick={() => onNavigate(item.id)} aria-current={active ? "page" : undefined}>
        {active && <motion.span layoutId="nav-active" className="nav-active" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
        {item.icon}<span>{item.label}</span>
        {item.id === "pipeline" && <small title={`${pipelineCount} opportunities`}>{pipelineCount}</small>}
      </button>;
    })}</nav>
    <div className="sidebar-spacer" />
    <div className="sidebar-foot">
      <Link className="sidebar-link" href="/proposals"><Presentation size={16} /> Proposal studio <ArrowRight size={14} /></Link>
      <div className="sidebar-status"><span className="live-dot" /><div><strong>Live workspace</strong><small>Connected to n8n</small></div></div>
    </div>
  </aside>;
}

export function Topbar({ view, title, running, onMenu, onSearch, onActivity }: { view: View; title: string; running: boolean; onMenu: () => void; onSearch: () => void; onActivity: () => void }) {
  return <header className="topbar">
    <div className="topbar-left">
      <button className="mobile-only icon-button" onClick={onMenu} aria-label="Open menu"><Menu size={18} /></button>
      <span className="breadcrumb">Workspace <ChevronRight size={14} /> <strong key={view}>{title}</strong></span>
    </div>
    <div className="topbar-right">
      <span className="live-chip" title="Connected to the live n8n workspace"><span className="live-dot" /> Live</span>
      <button className="search-pill" onClick={onSearch} aria-label="Search opportunities"><Command size={15} /><span>Search opportunities</span><kbd>⌘K</kbd></button>
      <button className="icon-button bell" onClick={onActivity} aria-label="Activity"><Bell size={18} />{running && <span className="bell-dot" />}</button>
    </div>
  </header>;
}

function AccessFrame({ children }: { children: ReactNode }) {
  return <div className="access-screen"><Aurora intense /><Link className="access-back" href="/"><ArrowLeft size={15} /> OliveSoft home</Link><div className="access-card">{children}</div></div>;
}

export function LockScreen({ password, error, busy, onPassword, onSubmit }: { password: string; error: string; busy: boolean; onPassword: (value: string) => void; onSubmit: (event: FormEvent) => void }) {
  return <AccessFrame>
    <OliveMark size={54} animate />
    <span className="eyebrow">OliveSoft live workspace</span>
    <h1>Open the command center.</h1>
    <p>Enter the team password to load live opportunities from n8n.</p>
    <form onSubmit={onSubmit} className="access-form">
      <label htmlFor="workspace-password">Team password</label>
      <input id="workspace-password" type="password" autoFocus value={password} onChange={(event) => onPassword(event.target.value)} autoComplete="current-password" />
      {error && <span className="form-error" role="alert">{error}</span>}
      <button className="btn btn-primary btn-lg" disabled={!password || busy}>{busy ? "Connecting..." : "Open workspace"} <ArrowRight size={16} /></button>
    </form>
  </AccessFrame>;
}

export function UnavailableScreen({ error }: { error: string }) {
  return <AccessFrame>
    <OliveMark size={48} />
    <span className="eyebrow">OliveSoft workspace</span>
    <h1>Live workspace unavailable.</h1>
    <p role="alert">{error}</p>
    <button className="btn btn-primary btn-lg" onClick={() => window.location.reload()}>Try again <RefreshCcw size={16} /></button>
  </AccessFrame>;
}

export function LoadingScreen({ label = "Opening intelligence workspace..." }: { label?: string }) {
  return <div className="access-screen"><Aurora intense /><div className="loading"><OliveMark size={64} animate breathe /><Shimmer className="loading-bar" /><p>{label}</p></div></div>;
}
