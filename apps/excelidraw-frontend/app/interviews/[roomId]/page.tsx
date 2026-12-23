import { InterviewDetail } from "@/components/interview/InterviewDetail";

export const dynamic = "force-dynamic";

export default async function InterviewPage({ params }: { params: Promise<{ roomId: string }> }) {
    const { roomId } = await params;
    return <InterviewDetail roomId={roomId} />;
}
