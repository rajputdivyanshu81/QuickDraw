// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { onAiSettingsChange, parseStored, readStored, removeAiSettings, saveAiSettings } from "./ai-settings";

const claude = { provider: "anthropic", apiKey: "sk-ant-my-own-key", model: "claude-opus-5-6" } as const;
const grok = { provider: "xai", apiKey: "xai-my-own-key", model: "grok-4.7" } as const;
const stored = (userId: string) => parseStored(readStored(userId));

beforeEach(() => localStorage.clear());

it("keeps a key for each provider and uses the newest", () => {
    saveAiSettings("me", claude);
    saveAiSettings("me", grok);
    expect(stored("me")).toEqual({ active: "xai", saved: { anthropic: claude, xai: grok } });
});

it("removing the one in use turns AI off, rather than spending on another account", () => {
    saveAiSettings("me", claude);
    saveAiSettings("me", grok);
    removeAiSettings("me", "xai");
    expect(stored("me")).toEqual({ active: null, saved: { anthropic: claude } });
    removeAiSettings("me", "anthropic");
    expect(localStorage).toHaveLength(0);
});

it("does not share keys between accounts, or with someone signed out", () => {
    saveAiSettings("me", claude);
    expect(stored("someone-else").active).toBe(null);
    expect(readStored(null)).toBe(null);
});

it.each(["{", "null", "[]", '{"active":"anthropic"}', '{"active":"anthropic","saved":{"anthropic":{"provider":"xai","apiKey":"xai-12345","model":"m"}}}'])(
    "ignores damaged storage: %s", (text) => {
        expect(parseStored(text)).toEqual({ active: null, saved: {} });
    });

it("hears changes from this tab and from others", () => {
    const heard = vi.fn();
    const stop = onAiSettingsChange(heard);
    saveAiSettings("me", claude);
    window.dispatchEvent(new StorageEvent("storage"));
    stop();
    removeAiSettings("me", "anthropic");
    expect(heard).toHaveBeenCalledTimes(2);
});
