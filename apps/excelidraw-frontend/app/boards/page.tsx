import type { Metadata } from "next";
import { Boards } from "@/components/Boards";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My boards | QuickDraw" };

export default function BoardsPage() {
    return <Boards />;
}
