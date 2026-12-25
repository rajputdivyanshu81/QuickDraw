import type { Metadata } from "next";
import { DsaProblems } from "@/components/DsaProblems";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "DSA problems | QuickDraw" };

export default function ProblemsPage() {
    return <DsaProblems />;
}
