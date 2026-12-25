// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ acceptInvite: vi.fn(), replace: vi.fn() }));
vi.mock("@clerk/nextjs", () => ({
    useAuth: () => ({ isLoaded: true, isSignedIn: true, getToken: async () => "jwt" }),
    useUser: () => ({ user: null }),
}));
const router = { replace: mocks.replace };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/interviews-api", async (load) => ({ ...await load<object>(), createInterviewsApi: () => mocks }));
import { AcceptInvite } from "./AcceptInvite";

let root: Root, box: HTMLElement;
beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.resetAllMocks();
    window.history.replaceState(null, "", `/invite#${"t".repeat(43)}`);
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
    await act(async () => root.render(<AcceptInvite />));
});
afterEach(() => { act(() => root.unmount()); box.remove(); vi.unstubAllGlobals(); });
const join = () => act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent === "Join the interview")!.click());

it("tells someone who runs the interview why they would see its tools", async () => {
    mocks.acceptInvite.mockResolvedValue({ roomId: 7, role: "OWNER", joined: false });
    await join();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(box.querySelector("h1")!.textContent).toBe("You run this interview");
    expect(box.querySelector("a")!.getAttribute("href")).toBe("/canvas/7?interview=1");
});

it.each([
    { role: "CANDIDATE", joined: true }, { role: "CANDIDATE", joined: false }, { role: "INTERVIEWER", joined: true },
])("takes $role (new: $joined) straight to the room", async (answer) => {
    mocks.acceptInvite.mockResolvedValue({ roomId: 7, ...answer });
    await join();
    expect(mocks.replace).toHaveBeenCalledWith("/canvas/7?interview=1");
});
