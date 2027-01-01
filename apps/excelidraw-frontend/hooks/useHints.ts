"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { HINT_LIMITS, type DsaHintRequest } from "@repo/common/ai";
import type { CurrentCodeFile } from "@/components/CodeEditor";
import type { Message } from "@/components/Conversation";
import { HINT_NEWS, playHintSound, unlockHintSound } from "@/components/practice/hint-sound";
import { createStuckWatch, type Stuck } from "@/components/practice/stuck";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { errorMessage } from "@/lib/interviews-api";
import { resultText, wasRight, type FinishedRun } from "@/lib/run/result-text";
import { useAiSettings } from "./useAiSettings";
import { useInterviewsApi } from "./useInterviews";

const CHANGED = "quickdraw:hints";
const SOUND_KEY = "quickdraw:hint-sound";
/** Each account decides for itself, because its code is sent and its own AI key pays. */
const hintsKey = (userId: string) => `quickdraw:hints:${userId}`;
/** What the browser did not want to store. It counts until the page closes. */
const unsaved = new Map<string, string>();

const read = (key: string) => {
    if (unsaved.has(key)) return unsaved.get(key)!;
    try { return localStorage.getItem(key); } catch { return null; }
};
function write(key: string, value: "on" | "off") {
    unsaved.delete(key);
    try { localStorage.setItem(key, value); } catch { unsaved.set(key, value); }
    window.dispatchEvent(new Event(CHANGED));
}
const subscribe = (callback: () => void) => {
    window.addEventListener(CHANGED, callback);
    window.addEventListener("storage", callback);
    return () => {
        window.removeEventListener(CHANGED, callback);
        window.removeEventListener("storage", callback);
    };
};
const useSaved = (key: string | null) => useSyncExternalStore(subscribe, () => (key === null ? null : read(key)), () => null);

/** In the capture phase, because the editor and the page keep some keys for themselves. */
function listen(types: string[], run: () => void) {
    const options = { capture: true, passive: true };
    for (const type of types) window.addEventListener(type, run, options);
    return () => { for (const type of types) window.removeEventListener(type, run, options); };
}

/** Not from problem-text.ts, which would bring the problems of all other rounds onto this page. */
export function problemForHint(problemId: string): string {
    const { title, difficulty, description, examples, constraints } = DSA_PROBLEMS.find((p) => p.id === problemId)!;
    return [
        `${title} (${difficulty})`,
        description,
        ...examples.map(({ input, output, explanation }, i) => `Example ${i + 1}: input ${input}, output ${output}. ${explanation}`),
        "Constraints:",
        ...constraints.map((item) => `- ${item}`)
    ].join("\n");
}

const LEFT_OUT = "\n(the rest is left out)";
const cutCode = (code: string) => code.length <= HINT_LIMITS.code ? code : code.slice(0, HINT_LIMITS.code - LEFT_OUT.length) + LEFT_OUT;

/**
 * Written hints for somebody who practises alone, with their own AI key. While they are on, one comes by itself when
 * the person seems to be stuck. Nothing here renders while somebody types.
 */
export function useHints(problemId: string) {
    const api = useInterviewsApi();
    const { userId, active: ai } = useAiSettings();
    const key = userId ? hintsKey(userId) : null;
    /** Also without an AI key, and then no hint can come. */
    const isOn = useSaved(key) === "on";
    const hasSound = useSaved(SOUND_KEY) !== "off";

    const [messages, setMessages] = useState<Message[]>([]);
    /** They asked for the hint that is on its way. */
    const [isBusy, setIsBusy] = useState(false);
    /** About a new hint, until they saw it. */
    const [news, setNews] = useState<{ text: string; failed: boolean } | null>(null);
    const [hasCode, setHasCode] = useState(false);

    const file = useRef<CurrentCodeFile | null>(null);
    const lastRun = useRef<FinishedRun | null>(null);
    /** The code that the last hint was about. */
    const hintedCode = useRef<string | null>(null);
    /** The hint on its way. There is never more than one. */
    const request = useRef<{ byItself: boolean; stop: AbortController } | null>(null);

    const onStuck = useRef<(why: Stuck) => void>(() => { });
    const [watch] = useState(() => createStuckWatch((why) => onStuck.current(why)));

    const cancel = useCallback((onlyByItself: boolean) => {
        if (!request.current || (onlyByItself && !request.current.byItself)) return;
        request.current.stop.abort();
        request.current = null;
        setIsBusy(false);
        watch.dropped();
    }, [watch]);

    const send = async (reason: DsaHintRequest["reason"], text?: string) => {
        if (!ai || !file.current) return;
        const byItself = reason !== "asked";
        if (request.current && !byItself && !text) {
            // The one on its way is as good, and each one costs them something
            request.current.byItself = false;
            setIsBusy(true);
            return;
        }
        const own = { byItself, stop: new AbortController() };
        request.current?.stop.abort();
        request.current = own;
        watch.asking();
        setIsBusy(!byItself);
        const conversation: Message[] = text ? [...messages, { role: "user", content: text }] : messages;
        setMessages(conversation);

        const { name, language, text: code } = file.current;
        const said = conversation.filter((m) => !m.failed);
        const run = lastRun.current?.name === name ? lastRun.current : null;
        try {
            const { hint } = await api.dsaHint({
                reason,
                problem: problemForHint(problemId),
                language,
                code: cutCode(code),
                result: run && resultText(run, run.code !== code),
                changed: hintedCode.current !== null && hintedCode.current !== code,
                messages: said.slice(-HINT_LIMITS.messages).map(({ role, content }) => ({ role, content }))
            }, ai, own.stop.signal);
            if (request.current !== own) return;
            request.current = null;
            hintedCode.current = code;
            watch.came(own.byItself);
            setIsBusy(false);
            setMessages((now) => [...now, { role: "assistant", content: hint }]);
            const kind = reason === "failed" ? "failing" : said.some((m) => m.role === "assistant") ? "another" : "added";
            setNews({ text: HINT_NEWS[kind].text, failed: false });
            if (own.byItself && read(SOUND_KEY) !== "off") playHintSound(kind);
        } catch (e) {
            if (request.current !== own) return;
            // The watch is not told, so it waits until a hint comes that they asked for
            request.current = null;
            setIsBusy(false);
            setMessages((now) => [...now, { role: "assistant", content: `${errorMessage(e)} No hint comes by itself until you ask for one.`, failed: true }]);
            setNews({ text: "The AI could not write a hint.", failed: true });
        }
    };
    useEffect(() => { onStuck.current = (why) => void send(why); });

    /** For the editor. Another file, or other code in it, makes a hint on its way useless. */
    const onFile = useCallback((next: CurrentCodeFile | null) => {
        const last = file.current;
        file.current = next;
        setHasCode(!!next);
        if (next?.name === last?.name && next?.text === last?.text) return;
        cancel(true);
        if (next?.name !== last?.name) return watch.openedOther();
        // The editor tells it a moment late, so this can be the code of a run that has already failed
        const ran = lastRun.current;
        if (ran?.name !== next?.name || ran?.code !== next?.text) watch.codeChanged();
    }, [watch, cancel]);

    /** For Run and Submit. */
    const onResult = useCallback((run: FinishedRun) => {
        lastRun.current = run;
        const isRight = wasRight(run.end);
        if (isRight) cancel(true);
        watch.ran(isRight, run.kind === "test");
    }, [watch, cancel]);

    // Turned off, or away from this problem
    useEffect(() => {
        if (!isOn) return;
        return () => {
            cancel(false);
            setNews(null);
        };
    }, [isOn, cancel]);

    const isWatching = isOn && !!ai && hasCode;
    useEffect(() => {
        if (!isWatching) return;
        watch.start();
        // "scroll" would also hear the page itself, when it goes to a new hint
        const stopListening = listen(["keydown", "pointerdown", "wheel"], watch.didSomething);
        document.addEventListener("visibilitychange", watch.viewChanged);
        return () => {
            stopListening();
            document.removeEventListener("visibilitychange", watch.viewChanged);
            cancel(true);
            watch.stop();
        };
        // Another AI key may work where the last one did not
    }, [isWatching, ai, watch, cancel]);

    // After a reload the browser waits for the first key or click
    useEffect(() => isOn && hasSound ? listen(["keydown", "click"], unlockHintSound) : undefined, [isOn, hasSound]);

    return {
        ai, isOn, hasSound, messages, isBusy, news,
        /** null until it is known who they are. */
        turn: key === null ? null : (on: boolean) => {
            write(key, on ? "on" : "off");
            if (on && hasSound) unlockHintSound();
        },
        turnSound: (on: boolean) => {
            write(SOUND_KEY, on ? "on" : "off");
            if (on) unlockHintSound();
        },
        canAsk: !!ai && hasCode,
        ask: () => void send("asked"),
        writeBack: (text: string) => void send("asked", text.trim()),
        /** They saw the news, or do not want to. */
        clearNews: useCallback(() => setNews(null), []),
        onFile, onResult
    };
}

export type HintsState = ReturnType<typeof useHints>;
