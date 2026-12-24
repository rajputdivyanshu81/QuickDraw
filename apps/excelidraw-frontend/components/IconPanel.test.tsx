// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ICON_DRAG, loadIcons } from "@/lib/board-icons";
import { IconPanel } from "./IconPanel";

let root: Root, box: HTMLElement;
const onPick = vi.fn();
const show = (open: boolean) => act(async () => root.render(<IconPanel open={open} onClose={() => {}} onPick={onPick} />));
const tiles = () => [...box.querySelectorAll<HTMLButtonElement>("li button")];
const type = (text: string) => act(async () => {
    const field = box.querySelector("input")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
});

beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    onPick.mockClear();
    document.body.append(box = document.createElement("div"));
    root = createRoot(box);
    await show(true);
    await act(async () => { await loadIcons(); });
    expect(tiles().length).toBeGreaterThan(400);
});
afterEach(async () => { await act(async () => root.unmount()); box.remove(); });

it("is ready to type in, and shows the groups first", () => {
    expect(document.activeElement).toBe(box.querySelector("input"));
    expect([...box.querySelectorAll("h3")].map((h) => h.textContent)).toContain("AWS");
});

it("finds an icon and adds it with a click or Enter", async () => {
    await type("kubernetes");
    expect(tiles()[0]!.title).toBe("Kubernetes");
    await act(async () => tiles()[0]!.click());
    await act(async () => box.querySelector("input")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(onPick.mock.calls.map(([icon]) => icon.name)).toEqual(["Kubernetes", "Kubernetes"]);
});

it("offers all categories when one has nothing", async () => {
    const press = (name: string) => act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent === name)!.click());
    await press("AWS");
    await type("kotlin");
    expect(tiles()).toHaveLength(0);
    await press("Search in all categories");
    expect(tiles()[0]!.title).toBe("Kotlin");
});

it("carries its drawing when dragged", () => {
    const data = new Map<string, string>();
    const drag = Object.assign(new Event("dragstart", { bubbles: true }), { dataTransfer: { setData: (k: string, v: string) => data.set(k, v), effectAllowed: "" } });
    act(() => { tiles()[0]!.dispatchEvent(drag); });
    expect(JSON.parse(data.get(ICON_DRAG)!)).toMatchObject({ name: tiles()[0]!.title, path: expect.stringMatching(/^M/) });
});
