import type { Metadata } from "next";
import { Lab } from "@/components/lab/Lab";

export const metadata: Metadata = {
  title: "yield0r lab: every state with sample data",
  robots: { index: false },
};

export default function LabPage() {
  return <Lab />;
}
