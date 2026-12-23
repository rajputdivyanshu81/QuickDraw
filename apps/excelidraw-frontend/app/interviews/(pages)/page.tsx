import { redirect } from "next/navigation";
import { InterviewsHome } from "@/components/interview/InterviewsHome";

export const dynamic = "force-dynamic";

export default async function InterviewsPage({ searchParams }: { searchParams: Promise<{ question?: string | string[] }> }) {
    const { question } = await searchParams;
    // Links from before the form had its own page
    if (typeof question === "string") redirect(`/interviews/schedule?question=${encodeURIComponent(question)}`);
    return <InterviewsHome />;
}
