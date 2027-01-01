/** What tells about a new hint, in writing and as a recording. */
export const HINT_NEWS = {
    added: { text: "I added a hint.", sound: "/sounds/hint-added.mp3" },
    failing: { text: "I added a hint about the failing test.", sound: "/sounds/hint-failing-test.mp3" },
    another: { text: "I added another hint.", sound: "/sounds/hint-another.mp3" }
} as const;

/**
 * One player for the whole visit, because every problem is a page of its own. Browsers only play something later when
 * a click or a key came first, and in Safari it must have started this player.
 */
let player: HTMLAudioElement | null = null;
let isUnlocked = false;

/** Call it in a click or a key press. */
export function unlockHintSound() {
    if (isUnlocked) return;
    isUnlocked = true;
    void play(HINT_NEWS.added.sound, true).then(
        // The first hint can be faster than this
        () => { if (player?.muted) player.pause(); },
        // Some keys do not count, such as Escape. With any other error it would not work later either.
        (e) => { if (e instanceof Error && e.name === "NotAllowedError") isUnlocked = false; }
    );
}

/** A recording that is missing or blocked changes nothing, because the notice says the same. */
export const playHintSound = (kind: keyof typeof HINT_NEWS) => void play(HINT_NEWS[kind].sound, false).catch(() => { });

async function play(sound: string, muted: boolean) {
    player ??= new Audio();
    player.muted = muted;
    player.src = sound;
    await player.play();
}
