import { describe, expect, it } from "vitest";
import { invitationSubject, invitationText } from "./invitation";

const url = "https://site.test/invite#token";
const planned = { track: null, roundMinutes: 45 as const, title: "Backend, round 1", startsAt: "2027-01-10T10:00:00Z", candidateNotes: "Bring water & a pen." };

describe("the invitation", () => {
    it("has the plan, the link and what to expect", () => {
        const text = invitationText({ url, interview: planned, expiresAt: "2027-01-08T10:00:00Z", timeZone: "Asia/Kolkata" });
        expect(text).toContain("invited to an interview on QuickDraw: Backend, round 1.");
        expect(text).toMatch(/When: .*10.*3:30.*GMT\+5:30 \(Asia\/Kolkata\)/);
        expect(text).toContain("about 45 minutes");
        expect(text).toContain(`${url}\n`);
        expect(text).toMatch(/stops working on .*8.*3:30.*https:\/\/site\.test\/interviews/);
        expect(text).toContain("Bring water & a pen.");
        for (const part of ["in your browser, with camera and microphone", "may be recorded", "laptop is best", "Sign in", "15 minutes early"]) expect(text).toContain(part);
    });

    it("works without a plan", () => {
        const text = invitationText({ url, interview: { track: "LLD", roundMinutes: 60, title: null, startsAt: null, candidateNotes: null } });
        expect(text).toContain("invited to a low-level design interview on QuickDraw.");
        expect(text).not.toMatch(/When:|undefined|null|From your interviewer|15 minutes/);
        expect(invitationSubject({ title: null })).toBe("Invitation: interview on QuickDraw");
    });

    it("does not promise a call this server cannot make", () => {
        const text = invitationText({ url, interview: planned, videoCall: false });
        expect(text).toContain("separate video call");
        expect(text).not.toMatch(/recorded|camera/);
    });
});
