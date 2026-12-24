import { expect, it } from "vitest";
import { TOOL_KEYS, shortcutFor, viewKeys } from "./shortcuts";

const press = (key: string, more: object = {}, typing = false) =>
    shortcutFor({ key, code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more }, typing);

it("gives every tool its own key", () => {
    const keys = Object.values(TOOL_KEYS).map(({ key }) => key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const [tool, { key }] of Object.entries(TOOL_KEYS)) {
        expect(press(key.toLowerCase())).toEqual({ tool });
        expect(press(key)).toEqual({ tool }); // Caps Lock
    }
});

it("leaves browser shortcuts alone", () => {
    for (const key of ["c", "v", "r", "t", "p", "a", "l"]) {
        expect(press(key, { ctrlKey: true })).toBeNull();
        expect(press(key, { metaKey: true })).toBeNull();
        expect(press(key, { altKey: true })).toBeNull();
        expect(press(key.toUpperCase(), { shiftKey: true })).toBeNull();
    }
});

it("undoes and redoes", () => {
    expect(press("z", { ctrlKey: true })).toEqual({ action: "undo" });
    expect(press("Z", { metaKey: true, shiftKey: true })).toEqual({ action: "redo" });
    expect(press("y", { ctrlKey: true })).toEqual({ action: "redo" });
});

it("fits the board and opens help", () => {
    expect(press("!", { code: "Digit1", shiftKey: true })).toEqual({ action: "fit" });
    expect(press("?", { shiftKey: true })).toEqual({ action: "help" });
    expect(press("Escape")).toEqual({ action: "escape" });
});

it("only switches panels while someone is typing", () => {
    for (const key of ["v", "?", "Escape"]) expect(press(key, {}, true)).toBeNull();
    expect(press("z", { ctrlKey: true }, true)).toBeNull();
    expect(press("¡", { code: "Digit1", altKey: true }, true)).toEqual({ view: "Brief" });
    expect(press("5", { code: "Digit5", altKey: true })).toEqual({ view: "Split" });
    expect(press("6", { code: "Digit6", altKey: true })).toBeNull();
    // AltGr types characters on many keyboards
    expect(press("3", { code: "Digit3", altKey: true, ctrlKey: true }, true)).toBeNull();
});

it("lists only the panel keys that do something, and each does what the list says", () => {
    expect(viewKeys(["Notes"]).map((v) => v.key)).toEqual(["Alt+2", "Alt+4", "Alt+5"]);
    expect(viewKeys(["Brief", "Notes", "Code"])).toHaveLength(5);
    for (const { view, key } of viewKeys(["Brief", "Notes", "Code"])) {
        expect(press("", { code: `Digit${key.at(-1)}`, altKey: true })).toEqual({ view });
    }
});
