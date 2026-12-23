import { expect, it } from "vitest";
import { invitationText } from "./invitation";

it("has the link, the length and tips", () => {
    const text = invitationText({ url: "https://site/invite#token=abc", track: "LLD", roundMinutes: 45 });
    expect(text).toContain("low-level design interview");
    expect(text).toContain("https://site/invite#token=abc\n");
    expect(text).toContain("about 45 minutes");
    expect(text).toContain("share your screen");
});
