import type { Metadata } from "next";
import { InterviewerConsole } from "@/components/interview/InterviewerConsole";

export const dynamic = "force-dynamic";
// The name people see when they pick a window to share
export const metadata: Metadata = { title: "PRIVATE, do not share | QuickDraw" };

export default async function ConsolePage({ params }: { params: Promise<{ roomId: string }> }) {
    const { roomId } = await params;
    return <InterviewerConsole roomId={roomId} />;
}
