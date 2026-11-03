"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export type Theme = "dark" | "light";
export const THEME_KEY = "olivesoft-theme";
const themeColors: Record<Theme, string> = { dark: "#050b14", light: "#eef3f6" };

// Runs before first paint (see app/layout.tsx) so the saved theme never flashes.
export const themeBootScript = `try{document.documentElement.dataset.theme=localStorage.getItem("${THEME_KEY}")==="light"?"light":"dark"}catch(e){}`;

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeColors[theme]);
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("dark");
  useEffect(() => { setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark"); }, []);
  const next: Theme = theme === "light" ? "dark" : "light";
  // Both icons render; CSS shows the one for the active theme so the server markup never mismatches.
  return <button className="icon-button theme-toggle" onClick={() => { applyTheme(next); setTheme(next); }} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}>
    <Sun size={18} className="theme-icon-sun" /><Moon size={18} className="theme-icon-moon" />
  </button>;
}
