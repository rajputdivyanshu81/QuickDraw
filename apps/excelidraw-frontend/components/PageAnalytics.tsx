"use client";

import { Analytics } from "@vercel/analytics/next";

/** Page views without the part after #, which holds the secret in invite links. */
export function PageAnalytics() {
    return <Analytics beforeSend={(event) => ({ ...event, url: event.url.split("#")[0]! })} />;
}
