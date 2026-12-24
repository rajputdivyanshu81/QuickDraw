import { getSearchIndex } from "@/lib/content";

// Made once, when the site is built
export const dynamic = "force-static";

export function GET() {
    return Response.json(getSearchIndex());
}
