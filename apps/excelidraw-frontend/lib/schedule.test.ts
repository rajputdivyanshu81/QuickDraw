import { afterEach, describe, expect, it } from "vitest";
import {
    addPage, bySoonest, calendarUrl, dayLabel, defaultWhen, fullWhen, isForgotten, isJoinable, lengthLabel, mailtoUrl,
    nextUp, phaseOf, readSchedule, readWhen, refreshPage, rulerPosition, startsIn, weekFrom, whenFrom,
} from "./schedule";

const ownZone = process.env.TZ;
afterEach(() => {
    if (ownZone === undefined) delete process.env.TZ;
    else process.env.TZ = ownZone;
});

/** Checks the offset too, so that no test can pass by running in the wrong zone. */
function inZone(zone: string, at: string, minutesFromUtc: number) {
    process.env.TZ = zone;
    expect(0 - new Date(at).getTimezoneOffset()).toBe(minutesFromUtc);
}
const t = (iso: string) => Date.parse(iso);

const interview = (change = {}) => ({
    roomId: 1, startsAt: "2027-01-10T10:00:00.000Z" as string | null, startedAt: null as string | null, endedAt: null as string | null,
    cancelledAt: null as string | null, roundMinutes: 60 as const, createdAt: "2027-01-01T00:00:00.000Z", ...change,
});

describe("where an interview stands", () => {
    it("opens 15 minutes early and stays open until its time is over", () => {
        const at = (time: string) => phaseOf(interview(), t(`2027-01-10T${time}Z`));
        expect(at("09:44:59")).toBe("ahead");
        expect(at("09:45:00")).toBe("open");
        expect(at("11:00:00")).toBe("open");
        expect(at("11:00:01")).toBe("late");
    });

    it("puts what really happened before the plan", () => {
        const now = t("2027-01-05T00:00:00Z");
        expect(phaseOf(interview({ startedAt: "2027-01-04T10:00:00Z" }), now)).toBe("running");
        expect(phaseOf(interview({ startedAt: "2027-01-04T10:00:00Z", endedAt: "2027-01-04T11:00:00Z" }), now)).toBe("finished");
        expect(phaseOf(interview({ cancelledAt: "2027-01-04T10:00:00Z" }), now)).toBe("cancelled");
        expect(phaseOf(interview({ startsAt: null }), now)).toBe("untimed");
        // Older servers and saved copies do not have the new fields
        expect(phaseOf(interview({ startsAt: undefined, cancelledAt: undefined }), now)).toBe("untimed");
        expect(["ahead", "cancelled", "finished"].map((p) => isJoinable(p as never))).toEqual([false, false, false]);
    });

    it("lets go of interviews nobody finished", () => {
        expect(isForgotten(interview(), t("2027-01-10T20:00:00Z"))).toBe(false);
        expect(isForgotten(interview(), t("2027-01-11T00:00:00Z"))).toBe(true);
        expect(isForgotten(interview({ startsAt: null }), t("2027-01-20T00:00:00Z"))).toBe(false);
        expect(isForgotten(interview({ startsAt: null }), t("2027-02-20T00:00:00Z"))).toBe(true);
    });

    it("chooses the one to show at the top", () => {
        const now = t("2027-01-10T10:10:00Z");
        const open = interview({ roomId: 1 });
        const late = interview({ roomId: 2, startsAt: "2027-01-10T08:00:00Z" });
        const ahead = interview({ roomId: 3, startsAt: "2027-01-10T12:00:00Z" });
        const oldRoom = interview({ roomId: 4, startsAt: null });
        const newRoom = interview({ roomId: 5, startsAt: null, createdAt: "2027-01-10T10:00:00Z" });
        const forgotten = interview({ roomId: 6, startsAt: "2027-01-02T08:00:00Z", startedAt: "2027-01-02T08:00:00Z" });
        expect(nextUp([forgotten, oldRoom, newRoom, ahead, late, open], now)?.roomId).toBe(1);
        expect(nextUp([oldRoom, newRoom, ahead, late], now)?.roomId).toBe(5);
        expect(nextUp([oldRoom, ahead, late], now)?.roomId).toBe(3);
        expect(nextUp([oldRoom, late], now)?.roomId).toBe(2);
        expect(nextUp([oldRoom, forgotten], now)?.roomId).toBe(4);
        expect(nextUp([forgotten], now)).toBeUndefined();
        expect([oldRoom, newRoom, ahead, open].sort(bySoonest).map((i) => i.roomId)).toEqual([1, 3, 5, 4]);
    });
});

describe("the date and time fields", () => {
    it("reads them in the reader's own zone", () => {
        inZone("Asia/Kolkata", "2027-01-10T00:00:00Z", 330);
        const now = t("2027-01-01T00:00:00Z");
        expect(readWhen({ date: "2027-01-10", time: "15:30" }, now)).toEqual({ startsAt: "2027-01-10T10:00:00.000Z" });
        expect(whenFrom("2027-01-10T20:00:00Z")).toEqual({ date: "2027-01-11", time: "01:30" });
        inZone("America/New_York", "2027-01-10T00:00:00Z", -300);
        expect(readWhen({ date: "2027-01-10", time: "15:30" }, now)).toEqual({ startsAt: "2027-01-10T20:30:00.000Z" });
        inZone("Pacific/Auckland", "2027-01-10T00:00:00Z", 780);
        expect(readWhen({ date: "2027-01-10", time: "09:00" }, now)).toEqual({ startsAt: "2027-01-09T20:00:00.000Z" });
    });

    it("uses the right offset on both sides of a clock change", () => {
        inZone("America/New_York", "2027-03-13T12:00:00Z", -300);
        const now = t("2027-03-01T00:00:00Z");
        expect(readWhen({ date: "2027-03-13", time: "10:00" }, now).startsAt).toBe("2027-03-13T15:00:00.000Z");
        expect(readWhen({ date: "2027-03-14", time: "10:00" }, now).startsAt).toBe("2027-03-14T14:00:00.000Z");
    });

    it("says what happens to a time that is skipped or comes twice", () => {
        inZone("America/New_York", "2027-07-01T00:00:00Z", -240);
        const skipped = readWhen({ date: "2027-03-14", time: "02:30" }, t("2027-03-01T00:00:00Z"));
        expect(skipped.startsAt).toBe("2027-03-14T07:30:00.000Z");
        expect(skipped.note).toMatch(/skipped.*3:30/);
        const twice = readWhen({ date: "2027-11-07", time: "01:30" }, t("2027-11-01T00:00:00Z"));
        expect(twice.startsAt).toBe("2027-11-07T05:30:00.000Z");
        expect(twice.note).toMatch(/twice/);
        expect(readWhen({ date: "2027-11-07", time: "03:30" }, t("2027-11-01T00:00:00Z")).note).toBeUndefined();

        inZone("Australia/Lord_Howe", "2027-01-01T00:00:00Z", 660);
        expect(readWhen({ date: "2027-04-04", time: "01:45" }, t("2027-04-01T00:00:00Z")).note).toMatch(/twice/);
    });

    it("keeps a saved time that nobody changed, to the second", () => {
        inZone("America/New_York", "2027-11-07T06:30:20Z", -300);
        // The second 1:30 that night, which the fields cannot tell from the first
        const original = "2027-11-07T06:30:20.000Z";
        expect(readWhen(whenFrom(original), t("2027-12-01T00:00:00Z"), original)).toEqual({ startsAt: original });
        expect(readWhen({ date: "", time: "" }, 0, original)).toEqual({ startsAt: null });
    });

    it("explains what is wrong", () => {
        const now = t("2027-01-01T00:00:00Z");
        const problem = (date: string, time: string) => readWhen({ date, time }, now).problem;
        expect(readWhen({ date: "", time: "" }, now)).toEqual({ startsAt: null });
        expect(problem("2027-01-10", "")).toMatch(/both/);
        expect(problem("", "10:00")).toMatch(/both/);
        expect(problem("2026-12-01", "10:00")).toMatch(/passed/);
        expect(problem("2029-01-01", "10:00")).toMatch(/year/);
        expect(problem("20270-99-01", "10:00")).toMatch(/valid/);
    });

    it("checks the whole form before it is sent", () => {
        const form = { title: " Round 1 ", email: " a@site.com ", notes: "", when: { date: "", time: "" }, minutes: 60 as const };
        expect(readSchedule(form, 0)).toEqual({ schedule: { title: "Round 1", startsAt: null, candidateEmail: "a@site.com", candidateNotes: null } });
        expect(readSchedule({ ...form, email: "" }, 0)).toMatchObject({ schedule: { candidateEmail: null } });
        expect(readSchedule({ ...form, title: "  " }, 0)).toEqual({ problem: "Enter a title." });
        expect(readSchedule({ ...form, email: "a@b" }, 0)).toMatchObject({ problem: expect.stringMatching(/email/) });
        expect(readSchedule({ ...form, when: { date: "", time: "10:00" } }, 0)).toMatchObject({ problem: expect.stringMatching(/both/) });
    });

    it("suggests the next half hour on the reader's clock", () => {
        inZone("Asia/Kathmandu", "2027-01-10T00:00:00Z", 345);
        // 15:47 there, so 16:17 is half an hour away
        expect(defaultWhen(t("2027-01-10T10:02:00Z"))).toEqual({ date: "2027-01-10", time: "16:30" });
        inZone("Asia/Kolkata", "2027-01-10T00:00:00Z", 330);
        expect(defaultWhen(t("2027-01-10T18:10:00Z"))).toEqual({ date: "2027-01-11", time: "00:30" });
        expect(defaultWhen(t("2027-01-10T04:00:00Z"))).toEqual({ date: "2027-01-10", time: "10:00" });
    });
});

describe("the week", () => {
    it("has seven whole days, also when one has 23 or 25 hours", () => {
        const hours = (now: string) => weekFrom(t(now)).map(({ start, end }) => (end - start) / 3_600_000);
        inZone("America/New_York", "2027-03-12T20:00:00Z", -300);
        expect(hours("2027-03-12T20:00:00Z")).toEqual([24, 24, 23, 24, 24, 24, 24]);
        expect(hours("2027-11-04T20:00:00Z")).toEqual([24, 24, 24, 25, 24, 24, 24]);
        const week = weekFrom(t("2027-03-12T20:00:00Z"));
        expect(week.every(({ start }, i) => i === 0 || week[i - 1]!.end === start)).toBe(true);
        expect(week.map(({ start }) => whenFrom(start).time)).toEqual(Array(7).fill("00:00"));
    });

    it("starts on the reader's day, not the day in UTC", () => {
        inZone("Pacific/Auckland", "2027-01-10T12:00:00Z", 780);
        expect(whenFrom(weekFrom(t("2027-01-10T12:00:00Z"))[0]!.start).date).toBe("2027-01-11");
    });

    it("names days around a clock change", () => {
        inZone("America/New_York", "2027-03-14T03:00:00Z", -300);
        const now = t("2027-03-14T03:00:00Z"); // 10 in the evening on the 13th
        expect(dayLabel(t("2027-03-14T14:00:00Z"), now)).toBe("Tomorrow");
        expect(dayLabel(t("2027-03-13T14:00:00Z"), now)).toBe("Today");
        expect(dayLabel(t("2027-03-12T14:00:00Z"), now)).toBe("Yesterday");
        expect(dayLabel(t("2027-03-15T14:00:00Z"), now)).toMatch(/Monday/);
        expect(dayLabel(t("2028-03-15T14:00:00Z"), now)).toMatch(/2028/);
    });

    it("puts a time on the ruler", () => {
        inZone("Asia/Kolkata", "2027-01-10T00:00:00Z", 330);
        expect(rulerPosition(t("2027-01-10T08:30:00Z"))).toBe(50); // 14:00
        expect(rulerPosition(t("2027-01-10T00:00:00Z"))).toBe(0);
        expect(rulerPosition(t("2027-01-10T18:00:00Z"))).toBe(100);
    });
});

it("says how far away and how long", () => {
    inZone("UTC", "2027-01-10T00:00:00Z", 0);
    const now = t("2027-01-10T10:00:00Z");
    expect(startsIn(now, now)).toBe("now");
    expect(startsIn(now + 60_000, now)).toBe("in 1 minute");
    expect(startsIn(t("2027-01-10T13:00:00Z"), now)).toBe("in 3 hours");
    expect(startsIn(t("2027-01-12T09:00:00Z"), now)).toBe("in 2 days");
    expect(lengthLabel(20_000)).toBe("Under a minute");
    expect(lengthLabel(65 * 60_000)).toBe("1 h 5 min");
    expect(lengthLabel(120 * 60_000)).toBe("2 h");
    expect(fullWhen("2027-01-10T20:00:00Z", "Asia/Kolkata")).toMatch(/Monday.*11.*1:30.*GMT\+5:30.*\(Asia\/Kolkata\)/);
});

describe("links", () => {
    it("fills in a calendar event in UTC", () => {
        const url = new URL(calendarUrl({ title: "Backend & data, round 1", startsAt: "2027-01-10T23:30:00+05:30", minutes: 90, roomUrl: "https://site/canvas/7?interview=1" }));
        expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
        expect(url.searchParams.get("dates")).toBe("20270110T180000Z/20270110T193000Z");
        expect(url.searchParams.get("text")).toBe("Backend & data, round 1");
        expect(url.searchParams.get("details")).toContain("https://site/canvas/7?interview=1");
    });

    it("keeps every character of an email", () => {
        const text = "Hi & welcome +1?\nLink: https://site/invite#abc\n";
        const href = mailtoUrl({ to: "a+b@site.com", subject: "50% & more", text });
        expect(href).not.toContain(" ");
        expect(href).toMatch(/^mailto:a%2Bb@site\.com\?subject=50%25%20%26%20more&body=/);
        expect(decodeURIComponent(href.split("&body=")[1]!)).toBe(text.replaceAll("\n", "\r\n"));
        expect(href.split("#")).toHaveLength(1);
    });
});

describe("pages of earlier interviews", () => {
    const item = (roomId: number, extra = {}) => ({ roomId, createdAt: new Date(roomId * 1000).toISOString(), ...extra });

    it("refreshes the first page and keeps the older ones", () => {
        const first = refreshPage(null, { interviews: [item(9), item(8)], nextBefore: 8 });
        const both = addPage(first, { interviews: [item(8), item(7), item(6)], nextBefore: 6 });
        expect(both.interviews.map((i) => i.roomId)).toEqual([9, 8, 7, 6]);
        const fresh = refreshPage(both, { interviews: [item(10), item(9, { title: "new" })], nextBefore: 9 });
        expect(fresh.interviews.map((i) => i.roomId)).toEqual([10, 9, 8, 7, 6]);
        expect(fresh.interviews[1]).toMatchObject({ title: "new" });
        expect(fresh.nextBefore).toBe(6);
    });

    it("drops one that this person may no longer see", () => {
        const shown = { interviews: [item(9), item(8), item(7)], nextBefore: 7 };
        expect(refreshPage(shown, { interviews: [item(9), item(7)], nextBefore: 7 }).interviews.map((i) => i.roomId)).toEqual([9, 7]);
        expect(refreshPage(shown, { interviews: [item(9)], nextBefore: null }).interviews).toHaveLength(1);
        expect(refreshPage(shown, { interviews: [], nextBefore: null }).interviews).toEqual([]);
    });
});
