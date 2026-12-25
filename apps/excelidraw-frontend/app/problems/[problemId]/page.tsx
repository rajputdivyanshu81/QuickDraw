import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PracticePage } from "@/components/practice/PracticePage";
import { DSA_PROBLEMS } from "@/config/dsa-problems";

export const dynamic = "force-dynamic";

interface Props { params: Promise<{ problemId: string }> }
const titleOf = async ({ params }: Props) => {
    const { problemId } = await params;
    return DSA_PROBLEMS.find((p) => p.id === problemId)?.title ?? notFound();
};

export async function generateMetadata(props: Props): Promise<Metadata> {
    return { title: `${await titleOf(props)} | QuickDraw` };
}

export default async function ProblemPage(props: Props) {
    await titleOf(props);
    const { problemId } = await props.params;
    return <PracticePage key={problemId} problemId={problemId} />;
}
