import type { MetadataRoute } from "next";
import { docsPath, SITE_URL } from "@/lib/links";
import { SLUGS } from "@/lib/nav";

export default function sitemap(): MetadataRoute.Sitemap {
    return ["", ...SLUGS.map(docsPath)].map((path) => ({ url: `${SITE_URL}${path}` }));
}
