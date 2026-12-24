"use client";

import { Analytics } from "@vercel/analytics/next";

/** Page views without the parts after ? and #, which can hold the secret of an invite link or a recording. */
export function PageAnalytics() {
    return <Analytics beforeSend={(event) => ({ ...event, url: event.url.split(/[?#]/)[0]! })} />;
}
