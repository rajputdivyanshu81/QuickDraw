import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const play = vi.fn<() => Promise<void>>();
const players: { src: string; muted: boolean; pause: ReturnType<typeof vi.fn> }[] = [];
let sound: typeof import("./hint-sound");
const settled = () => new Promise((done) => setTimeout(done));
const refusal = (name: string) => Object.assign(new Error("no"), { name });

beforeEach(async () => {
    players.length = 0;
    play.mockReset().mockResolvedValue();
    vi.stubGlobal("Audio", class {
        src = "";
        muted = false;
        pause = vi.fn();
        play = play;
        constructor() { players.push(this); }
    });
    vi.resetModules();
    sound = await import("./hint-sound");
});
afterEach(() => vi.unstubAllGlobals());

it("the first click starts the player without a sound, and every hint uses the same one", async () => {
    sound.unlockHintSound();
    expect([players[0]!.src, players[0]!.muted]).toEqual(["/sounds/hint-added.mp3", true]);
    await settled();
    expect(players[0]!.pause).toHaveBeenCalledTimes(1);
    sound.unlockHintSound();
    expect(play).toHaveBeenCalledTimes(1);

    sound.playHintSound("failing");
    expect([players[0]!.src, players[0]!.muted]).toEqual(["/sounds/hint-failing-test.mp3", false]);
    await settled();
    expect(players).toHaveLength(1);
    expect(players[0]!.pause).toHaveBeenCalledTimes(1);
});

it("a hint that is faster than the first click is not cut off", async () => {
    sound.unlockHintSound();
    sound.playHintSound("added");
    await settled();
    expect(players[0]!.pause).not.toHaveBeenCalled();
});

it("tries again when the browser refuses the first key, but not when the file is missing", async () => {
    play.mockRejectedValueOnce(refusal("NotAllowedError")).mockRejectedValueOnce(refusal("NotSupportedError"));
    for (let i = 0; i < 3; i++) {
        sound.unlockHintSound();
        await settled();
    }
    expect(play).toHaveBeenCalledTimes(2);
});

it("nothing breaks when it is blocked, missing or not there at all", async () => {
    play.mockRejectedValue(refusal("NotAllowedError"));
    sound.playHintSound("another");
    await settled();

    vi.stubGlobal("Audio", undefined);
    vi.resetModules();
    const fresh = await import("./hint-sound");
    expect(() => { fresh.unlockHintSound(); fresh.playHintSound("added"); }).not.toThrow();
    await settled();
});

it("every recording is there", () => {
    for (const { sound: path } of Object.values(sound.HINT_NEWS)) {
        expect(existsSync(fileURLToPath(new URL(`../../public${path}`, import.meta.url))), path).toBe(true);
    }
});
