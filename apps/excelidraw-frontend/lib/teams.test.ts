import { describe, expect, it } from "vitest";
import type { TeamCandidate } from "@repo/common/team";
import { parseRoomLink } from "./interview-labels";
import { TEAM_KEY, takeInviteToken, teamInviteUrl } from "./invite-token";
import { findCandidates, idFrom } from "./teams";

const one = (id: number, more: Partial<TeamCandidate>): TeamCandidate => ({ id, name: "", email: null, position: null, status: "IN_PROGRESS", rounds: 0, ...more });
const all = [one(1, { name: "Ann Lee", position: "Backend" }), one(2, { name: "Bo", email: "bo@acme.test", status: "OFFER" }), one(3, { name: "Lee Backend" })];
const ids = (text: string, status: Parameters<typeof findCandidates>[2] = "") => findCandidates(all, text, status).map((c) => c.id);

it("finds candidates by every word, in any order", () => {
    expect(ids("")).toEqual([1, 2, 3]);
    expect(ids(" backend  LEE ")).toEqual([1, 3]);
    expect(ids("acme")).toEqual([2]);
    expect(ids("lee", "OFFER")).toEqual([]);
    expect(ids("", "OFFER")).toEqual([2]);
});

it("reads only row numbers from an address", () => {
    expect(["7", "0", "-1", "1e3", "7x", "", null].map(idFrom)).toEqual([7, null, null, null, null, null, null]);
});

describe("a link to a team", () => {
    const token = "a".repeat(43);
    it("is kept apart from one to an interview", () => {
        const store = new Map<string, string>();
        const storage = () => ({ getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
        const url = new URL(teamInviteUrl("https://q.test", token));
        const at = (hash: string) => ({ hash, pathname: url.pathname, search: "" });
        const history = { replaceState: () => {} };
        expect(takeInviteToken(at(url.hash), history, storage, TEAM_KEY)).toEqual({ status: "ready", token });
        expect(takeInviteToken(at(""), history, storage, TEAM_KEY)).toEqual({ status: "ready", token });
        expect(takeInviteToken(at(""), history, storage)).toEqual({ status: "none" });
    });
    it("can be pasted where a room link goes", () => {
        expect(parseRoomLink(teamInviteUrl("https://q.test", token), "https://q.test")).toEqual({ path: `/invite/team#${token}`, invite: true });
        expect(parseRoomLink("https://q.test/invite/team", "https://q.test")).toHaveProperty("problem");
        expect(parseRoomLink(`https://q.test/invite/other#${token}`, "https://q.test")).toHaveProperty("problem");
    });
});
