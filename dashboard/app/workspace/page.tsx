import type { Metadata } from "next";
import Dashboard from "@/components/Dashboard";

export const metadata: Metadata = { title: "Workspace — OliveBranch" };

export default function WorkspacePage() {
  return <Dashboard />;
}
