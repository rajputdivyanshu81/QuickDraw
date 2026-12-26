// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CandidatePage, CandidateRound } from "@repo/common/team";
import { InterviewApiError } from "@/lib/interviews-api";

const mocks = vi.hoisted(() => ({
    api: { teams: vi.fn(), team: vi.fn(), candidate: vi.fn(), candidates: vi.fn(), saveCandidate: vi.fn(), decide: vi.fn(), acceptTeamInvite: vi.fn(), createTeam: vi.fn(), inviteToTeam: vi.fn(), emailTeamInvite: vi.fn(), leaveTeam: vi.fn(), create: vi.fn(), questions: vi.fn(), upcoming: vi.fn() },
    router: { replace: vi.fn(), push: vi.fn() }, query: { now: "" },
}));
vi.mock("next/link", () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/navigation", () => ({ useRouter: () => mocks.router, useSearchParams: () => new URLSearchParams(mocks.query.now), usePathname: () => "/" }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "bob", getToken: async () => "t" }), useUser: () => ({ user: null }) }));
vi.mock("@/lib/interviews-api", async (load) => ({ ...await load<object>(), createInterviewsApi: () => mocks.api }));

import { planNextPath } from "@/lib/teams";
import { ScheduleInterview } from "@/components/interview/ScheduleInterview";
import { AcceptTeamInvite } from "./AcceptTeamInvite";
import { Candidates } from "./Candidates";
import { TeamView } from "./TeamView";

let root: Root, box: HTMLElement;
const show = (page: React.ReactNode) => act(async () => root.render(page));
const button = (text: string) => [...box.querySelectorAll("button")].find((b) => b.textContent === text);
const press = (text: string) => act(async () => button(text)!.click());
const field = (label: string) => document.getElementById([...box.querySelectorAll("label")].find((l) => l.textContent === label)!.htmlFor) as HTMLInputElement;
const set = (input: HTMLElement, value: string) => act(async () => {
    const kind = input instanceof HTMLSelectElement ? HTMLSelectElement : input instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(kind.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
});

const team = { id: 1, name: "Acme", role: "MEMBER" as const, memberCount: 2 };
const people = [{ userId: "ann", name: "Ann", role: "ADMIN" }, { userId: "bob", name: "Bob", role: "MEMBER" }];
const round = (more: Partial<CandidateRound>): CandidateRound => ({
    roomId: 9, title: "First", createdAt: "2026-01-01T10:00:00Z", startsAt: null, startedAt: null, endedAt: null, cancelledAt: null, interviewers: ["Ann"], results: "none", reviews: [], ...more,
});
const page = (more: Partial<CandidatePage> = {}, notes = "Good"): CandidatePage => ({
    candidate: { id: 5, name: "Dan", email: "dan@x.test", position: null, status: "IN_PROGRESS", rounds: 1, notes, decidedAt: null, decidedByName: null }, rounds: [], isAdmin: false, ...more,
});

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.resetAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mocks.query.now = "team=1&candidate=5";
    mocks.api.teams.mockResolvedValue({ teams: [team] });
    mocks.api.team.mockResolvedValue({ team, members: people });
    mocks.api.candidates.mockResolvedValue({ candidates: [page().candidate] });
    mocks.api.questions.mockResolvedValue({ questions: [] });
    mocks.api.upcoming.mockResolvedValue({ interviews: [] });
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => { act(() => root.unmount()); box.remove(); vi.unstubAllGlobals(); });

it("says why scores are missing, and opens only rooms this person is in", async () => {
    mocks.api.candidate.mockResolvedValue(page({
        rounds: [
            round({ title: "Mine", results: "score-first" }), round({ title: "Other", roomId: null }),
            round({ title: "Done", results: "all", reviews: [{ authorName: "Ann", isAi: false, scores: { requirements: 3 }, average: 3, summary: "Fine" }] }),
        ]
    }));
    await show(<Candidates />);
    const [mine, other, done] = box.querySelectorAll("article");
    expect(mine!.textContent).toContain("Give your own score first");
    expect(mine!.querySelector("a")!.getAttribute("href")).toBe("/interviews/9");
    expect(other!.querySelector("a")).toBeNull();
    expect(other!.textContent).toContain("Only the interviewers of this round and the admins");
    expect(done!.textContent).toMatch(/Ann3\.0 of 4.*3 of 4, Good/);
    // Not an admin
    expect(button("Save decision")).toBeUndefined();
    expect(button("Delete this candidate")).toBeUndefined();
});

it("does not write over what someone else saved meanwhile, unless they say so", async () => {
    mocks.api.candidate.mockResolvedValue(page());
    await show(<Candidates />);
    await press("Edit");
    await set(field("Notes (optional)"), "Mine");
    mocks.api.candidate.mockResolvedValue(page({}, "Theirs"));
    await press("Save changes");
    expect(mocks.api.saveCandidate).not.toHaveBeenCalled();
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("Someone else changed this page");
    expect(box.querySelector(".iv-text")!.textContent).toBe("Theirs");
    mocks.api.saveCandidate.mockResolvedValue(page({}, "Mine"));
    await press("Save changes");
    expect(mocks.api.saveCandidate).toHaveBeenCalledWith(1, 5, { name: "Dan", email: "dan@x.test", position: "", notes: "Mine" });
    expect(box.querySelector("form")).toBeNull();
});

it("saves a decision only after a choice", async () => {
    mocks.api.candidate.mockResolvedValue(page({ isAdmin: true }));
    await show(<Candidates />);
    expect(button("Save decision")!.disabled).toBe(true);
    await act(async () => [...box.querySelectorAll<HTMLInputElement>("input[type=radio]")][1]!.click());
    mocks.api.decide.mockResolvedValue(page({ isAdmin: true, candidate: { ...page().candidate, status: "OFFER", decidedByName: "Ann", decidedAt: "2026-01-02T10:00:00Z" } }));
    await press("Save decision");
    expect(mocks.api.decide).toHaveBeenCalledWith(1, 5, "OFFER");
    expect(box.querySelector(".tm-decision")!.textContent).toMatch(/^OfferSet by Ann on /);
});

it("plans a round with the candidate from the address and people of the team", async () => {
    await show(<ScheduleInterview />);
    expect(field("Candidate").value).toBe("5");
    // The address is on their page, and bob does not choose himself
    expect(box.textContent).not.toContain("Candidate email");
    const boxes = box.querySelectorAll<HTMLInputElement>(".iv-choice input[type=checkbox]");
    expect(boxes).toHaveLength(1);
    await act(async () => boxes[0]!.click());
    await set(field("Title"), "First round");
    mocks.api.create.mockRejectedValue(new InterviewApiError(409, "No"));
    await press("Book interview");
    expect(mocks.api.create.mock.calls[0]![0]).toMatchObject({ mode: "company", team: { teamId: 1, candidateId: 5, interviewerIds: ["ann"] } });
});

it("takes the team and a built-in question from the address, and nothing made up", async () => {
    mocks.query.now = planNextPath(1, { track: "LLD", problemId: "parking-lot" }).split("?")[1]!;
    await show(<ScheduleInterview />);
    expect([field("For").value, field("Candidate").value, field("Question").value]).toEqual(["1", "", "parking-lot"]);
    act(() => root.unmount());
    root = createRoot(box);
    mocks.query.now = "track=LLD&problem=made-up&team=99";
    await show(<ScheduleInterview />);
    expect(field("For").value).toBe("");
    expect([...box.querySelectorAll("label")].some((l) => l.textContent === "Question")).toBe(false);
});

it("needs a candidate for a team, and changes nothing for people without one", async () => {
    mocks.query.now = "";
    await show(<ScheduleInterview />);
    expect(button("Book interview")!.disabled).toBe(false);
    await set(field("For"), "1");
    expect(button("Book interview")!.disabled).toBe(true);
    await set(field("For"), "");
    await set(field("Title"), "Alone");
    mocks.api.create.mockRejectedValue(new InterviewApiError(409, "No"));
    await press("Book interview");
    expect(mocks.api.create.mock.calls[0]![0].team).toBeUndefined();
});

it("asks before leaving, and shows a member no tools of an admin", async () => {
    mocks.query.now = "";
    await show(<TeamView />);
    expect(["Rename", "Remove", "Make a member", "Make an invite link"].filter(button)).toEqual([]);
    await press("Leave");
    expect(mocks.api.leaveTeam).not.toHaveBeenCalled();
    expect(box.querySelector(".iv-confirm")!.textContent).toContain("stay with the team");
    mocks.api.leaveTeam.mockRejectedValue(new InterviewApiError(409, "A team needs an admin."));
    await press("Yes, leave");
    expect(mocks.api.leaveTeam).toHaveBeenCalledWith(1, "bob", false);
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("A team needs an admin.");
});

it("deletes a team only after saying that, also when the others left meanwhile", async () => {
    mocks.query.now = "";
    await show(<TeamView />);
    await press("Leave");
    // The page learns that bob is alone now, while he reads something else
    mocks.api.team.mockResolvedValue({ team: { ...team, role: "ADMIN" }, members: [{ ...people[1], role: "ADMIN" }], invites: [], canEmail: false });
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    mocks.api.leaveTeam.mockRejectedValueOnce(new InterviewApiError(409, "Nobody else is in this team any more"));
    await press("Yes, leave");
    expect(mocks.api.leaveTeam.mock.calls).toEqual([[1, "bob", false]]);
    await press("Leave");
    expect(box.querySelector(".iv-confirm")!.textContent).toContain("the team and its candidates are deleted");
    mocks.api.leaveTeam.mockResolvedValue({ teamDeleted: true });
    await press("Yes, delete the team");
    expect(mocks.api.leaveTeam).toHaveBeenLastCalledWith(1, "bob", true);
});

it("does not stay busy, or make a team twice, when the list does not load again", async () => {
    mocks.query.now = "";
    mocks.api.teams.mockResolvedValueOnce({ teams: [] }).mockRejectedValue(new InterviewApiError(500, "No"));
    mocks.api.createTeam.mockResolvedValue({ team });
    await show(<TeamView />);
    await set(field("Name of the team"), "Acme");
    await press("Make the team");
    expect(button("Make the team")!.disabled).toBe(false);
    expect(field("Name of the team").value).toBe("");
    expect(mocks.api.createTeam).toHaveBeenCalledOnce();
});

it.each([[true, "/interviews/team?team=1"], [false, null]])("joins with a link (new: %s)", async (joined, to) => {
    window.history.replaceState(null, "", `/invite/team#${"t".repeat(43)}`);
    mocks.api.acceptTeamInvite.mockResolvedValue({ teamId: 1, joined });
    await show(<AcceptTeamInvite />);
    await press("Join the team");
    expect(mocks.api.acceptTeamInvite).toHaveBeenCalledWith("t".repeat(43));
    if (to) expect(mocks.router.replace).toHaveBeenCalledWith(to);
    else expect(box.textContent).toContain("Opening the link did not use it up");
});

it.each([
    ["joined", { teamId: 1, joined: true }], ["was refused", new InterviewApiError(410, "Not valid")]
])("a link that %s after another one was opened changes nothing for the new one", async (_, answer) => {
    const [first, second] = ["a".repeat(43), "b".repeat(43)];
    window.history.replaceState(null, "", `/invite/team#${first}`);
    let finish!: () => void;
    mocks.api.acceptTeamInvite.mockImplementationOnce(() => new Promise((resolve, reject) => { finish = () => (answer instanceof Error ? reject(answer) : resolve(answer)); }));
    await show(<AcceptTeamInvite />);
    await press("Join the team");
    window.history.replaceState(null, "", `/invite/team#${second}`);
    await act(async () => { window.dispatchEvent(new HashChangeEvent("hashchange")); });
    await act(async () => finish());
    expect(mocks.router.replace).not.toHaveBeenCalled();
    expect(JSON.stringify({ ...sessionStorage })).toContain(second);
    mocks.api.acceptTeamInvite.mockResolvedValue({ teamId: 2, joined: true });
    await press("Join the team");
    expect(mocks.api.acceptTeamInvite).toHaveBeenLastCalledWith(second);
    expect(mocks.router.replace).toHaveBeenCalledWith("/interviews/team?team=2");
});

it("emails an invitation, and still makes links to copy", async () => {
    const open = { id: "i1", role: "MEMBER", expiresAt: "2026-01-08T10:00:00Z", usedAt: null, email: "eve@x.test" };
    mocks.query.now = "team=1";
    mocks.api.team.mockResolvedValue({ team: { ...team, role: "ADMIN" }, members: people, invites: [open], canEmail: true });
    mocks.api.inviteToTeam.mockResolvedValue({ id: "i2", role: "MEMBER", expiresAt: open.expiresAt, token: "t".repeat(43) });
    await show(<TeamView />);
    await set(field("Email address"), "dan@x.test");
    await press("Send the invitation");
    expect(mocks.api.emailTeamInvite).toHaveBeenCalledWith(1, { email: "dan@x.test", role: "MEMBER", timeZone: expect.any(String) });
    expect(box.textContent).toContain("The invitation to dan@x.test is on its way");
    expect(field("Email address").value).toBe("");
    await press("Send again");
    expect(mocks.api.emailTeamInvite).toHaveBeenLastCalledWith(1, expect.objectContaining({ email: "eve@x.test" }));
    await press("Make a link to copy instead");
    expect(box.querySelector<HTMLInputElement>("[aria-label='Invite link']")!.value).toContain("/invite/team#");
});

it("has no email field when the server cannot send email", async () => {
    mocks.query.now = "team=1";
    mocks.api.team.mockResolvedValue({ team: { ...team, role: "ADMIN" }, members: people, invites: [], canEmail: false });
    await show(<TeamView />);
    expect(box.querySelector("#tm-email")).toBeNull();
    expect(button("Make an invite link")).toBeTruthy();
});
