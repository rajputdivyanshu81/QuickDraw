// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ getToken: async () => "jwt" }) }));
vi.mock("@/config", () => ({ HTTP_BACKEND: "http://api" }));
vi.mock("@/lib/wake-backends", () => ({ wakeBackends: () => ({ http: Promise.resolve(true), ws: Promise.resolve(true) }) }));
import { DsaSubmissions } from "./DsaSubmissions";

let root: Root, box: HTMLElement, answers: Record<string, unknown>, asked: string[];
const show = (props: Partial<React.ComponentProps<typeof DsaSubmissions>> = {}) => act(async () => root.render(<DsaSubmissions problemId="two-sum" {...props} />));
const press = (name: string) => act(async () => { [...box.querySelectorAll("button")].find((b) => b.textContent!.includes(name))!.click(); });
const row = { language: "python", passed: 7, total: 7, accepted: true, createdAt: "2026-12-25T10:00:00.000Z" };

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    asked = [];
    answers = {
        "/two-sum": { submissions: [{ ...row, id: "b" }, { ...row, id: "a", passed: 2, accepted: false }, { ...row, id: "c", passed: 0, total: 0, accepted: false }] },
        "/two-sum/a": { submission: { ...row, id: "a", code: "<b>old</b>" } },
        "/three-sum": { submissions: [] },
    };
    vi.stubGlobal("fetch", async (url: string) => {
        const path = url.replace("http://api/dsa/submissions", "");
        asked.push(path);
        return path in answers ? Response.json(answers[path]) : Response.json({ message: "It is gone" }, { status: 404 });
    });
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => { act(() => root.unmount()); box.remove(); vi.unstubAllGlobals(); });

it("lists them, shows the code as text, and asks before it replaces anything", async () => {
    const onUse = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce("Your code is too long.");
    await show({ onUse });
    const rows = [...box.querySelectorAll("li")].map((li) => li.textContent);
    expect(rows[0]).toMatch(/^✓ Accepted, 7 of 7 testsPython, /);
    expect(rows[1]).toMatch(/^Not accepted, 2 of 7 tests/);
    expect(rows[2]).toMatch(/^Did not runPython/);
    expect(asked).toEqual(["/two-sum"]);
    await press("Not accepted");
    expect(box.querySelector("pre")!.textContent).toBe("<b>old</b>");
    await press("Use this code");
    expect(onUse).not.toHaveBeenCalled();
    await press("Keep my code");
    expect(onUse).not.toHaveBeenCalled();
    await press("Use this code");
    expect(box.textContent).toContain("This replaces your Python code for this problem.");
    await press("Replace it");
    expect(onUse.mock.calls).toEqual([[{ code: "<b>old</b>", language: "python" }]]);
    expect(box.textContent).toContain("It is in the editor now.");
    await press("Use this code");
    await press("Replace it");
    expect(box.textContent).toContain("Your code is too long.");
    expect(box.textContent).not.toContain("It is in the editor now.");
});

it("loads again after a Submit, and never shows the answers of another problem", async () => {
    await show({ version: 0 });
    await show({ version: 1 });
    expect(asked).toEqual(["/two-sum", "/two-sum"]);
    await show({ problemId: "three-sum", version: 1 });
    expect(box.querySelectorAll("li")).toHaveLength(0);
    expect(box.textContent).toContain("Nothing submitted yet.");
});

it("says what went wrong, and has no way to use the code where nobody can edit", async () => {
    await show();
    await press("Not accepted");
    expect(box.textContent).not.toContain("Use this code");
    delete answers["/two-sum/a"];
    await press("Not accepted");
    await press("Not accepted");
    expect(box.querySelector("[role=alert]")!.textContent).toContain("We couldn't find this");
});
