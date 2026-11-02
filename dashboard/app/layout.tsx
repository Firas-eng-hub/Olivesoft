import type { Metadata, Viewport } from "next";
import { DM_Sans, Geist, Outfit } from "next/font/google";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/shell.css";
import "./styles/views.css";
import "./styles/knowledge.css";
import "./styles/landing.css";
import "./styles/proposals.css";

const body = DM_Sans({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const display = Outfit({ subsets: ["latin"], variable: "--font-display", display: "swap" });
// Landing page typeface (one family, weights 400 to 700).
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap", weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "OliveSoft — From first signal to winning proposal",
  description: "Opportunity intelligence and proposal delivery: discovery, evidence-based matching, prospect research and generated proposals.",
  icons: { icon: [{ url: "/olivesoft-symbol.svg", type: "image/svg+xml" }] },
};

export const viewport: Viewport = { themeColor: "#050b14", colorScheme: "dark" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable} ${geist.variable}`}>
      <body>{children}</body>
    </html>
  );
}
