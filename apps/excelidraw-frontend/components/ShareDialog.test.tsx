// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RoomAccessMessage, Sharing } from "@repo/common/share";
import { InterviewApiError } from "@/lib/interviews-api";

const KEY = "k".repeat(43), NEW = "n".repeat(43);
const api = vi.hoisted(() => ({ sharing: vi.fn(), changeSharing: vi.fn(), changePerson: vi.fn(), removePerson: vi.fn() }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ getToken: async () => "jwt" }) }));
vi.mock("@/lib/interviews-api", async (load) => ({ ...await load<object>(), createInterviewsApi: () => api }));
import { ShareDialog } from "./ShareDialog";

const ann = { userId: "ann", name: "Ann", role: "EDITOR" } as const;
let root: Root, box: HTMLElement;
const onChanged = vi.fn(), onClose = vi.fn();
const open = async (sharing: Sharing, role: RoomAccessMessage["role"] = "OWNER", practice = false) => {
    api.sharing.mockResolvedValue(sharing);
    await act(async () => root.render(<ShareDialog access={{ id: 7, role, canEdit: true }} practice={practice} onChanged={onChanged} onClose={onClose} />));
};
/** What the server says from now on, to the change and to the next look. */
const answers = (change: ReturnType<typeof vi.fn>, sharing: Sharing) => { change.mockResolvedValue(sharing); api.sharing.mockResolvedValue(sharing); };
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent === name || b.getAttribute("aria-label") === name);
const press = (name: string) => act(async () => button(name)!.click());
const link = () => box.querySelector<HTMLInputElement>('[aria-label="Link to this board"]')?.value;
const radio = (label: string) => [...box.querySelectorAll("label")].find((l) => l.textContent!.startsWith(label))!.querySelector("input")!;

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    vi.resetAllMocks();
    window.history.replaceState(null, "", "/canvas/7?screen=lld");
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => { act(() => root.unmount()); box.remove(); vi.unstubAllGlobals(); });

it("shows the secret link and changes what it allows", async () => {
    await open({ linkAccess: "EDIT", key: KEY, people: [] });
    expect(link()).toBe(`${window.location.origin}/canvas/7?screen=lld#k=${KEY}`);
    expect(radio("Can edit").checked).toBe(true);
    answers(api.changeSharing, { linkAccess: "NONE", key: KEY, people: [] });
    await act(async () => radio("Nobody new").click());
    expect(api.changeSharing).toHaveBeenCalledWith(7, { linkAccess: "NONE" });
    expect(radio("Nobody new").checked).toBe(true);
    expect(link()).toBeUndefined();
    expect(onChanged).toHaveBeenCalledTimes(1);
});

it("an older board says that its number can be guessed, and gets a secret link with one click", async () => {
    await open({ linkAccess: "EDIT", key: null, people: [] });
    expect(box.textContent).toContain("guesses its number, 7");
    expect(link()).toBe(`${window.location.origin}/canvas/7?screen=lld`);
    answers(api.changeSharing, { linkAccess: "EDIT", key: NEW, people: [] });
    await press("Make a secret link");
    expect(api.changeSharing).toHaveBeenCalledWith(7, { newLink: true });
    expect(link()).toContain(`#k=${NEW}`);
    expect(document.activeElement!.getAttribute("role")).toBe("status");
});

it("changes and removes people, and asks before removing", async () => {
    await open({ linkAccess: "EDIT", key: KEY, people: [ann] });
    answers(api.changePerson, { linkAccess: "EDIT", key: KEY, people: [{ ...ann, role: "VIEWER" }] });
    const select = box.querySelector("select")!;
    await act(async () => { select.value = "VIEWER"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(api.changePerson).toHaveBeenCalledWith(7, "ann", "VIEWER");
    expect(select.value).toBe("VIEWER");

    await press("Remove Ann");
    expect(api.removePerson).not.toHaveBeenCalled();
    answers(api.removePerson, { linkAccess: "EDIT", key: NEW, people: [] });
    await press("Yes, remove");
    expect(box.querySelector("select")).toBeNull();
    expect(link()).toContain(NEW);
    expect(onChanged).toHaveBeenCalledTimes(2);
});

it("says what went wrong, and still tells the room in case it worked", async () => {
    await open({ linkAccess: "EDIT", key: KEY, people: [] });
    api.changeSharing.mockRejectedValue(new InterviewApiError(0, "No connection"));
    await press("Make a new link");
    expect(box.querySelector('[role="alert"]')!.textContent).toBe("No connection");
    expect(onChanged).toHaveBeenCalledTimes(1);
});

it("tells others who can share, and asks the server for nothing", async () => {
    await open({ linkAccess: "EDIT", key: KEY, people: [] }, "EDITOR");
    expect(box.textContent).toContain("Only the owner of this board can share it");
    expect(api.sharing).not.toHaveBeenCalled();
});
