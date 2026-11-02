import type { Metadata } from "next";
import Dashboard from "@/components/Dashboard";

export const metadata: Metadata = { title: "Workspace — OliveSoft" };

export default function WorkspacePage() {
  return <Dashboard />;
}
