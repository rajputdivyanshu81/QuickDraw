"use client";

import { useEffect, useRef, useState } from "react";

const HEARD = 0.12;

/** Moves with the voice, so people see that their microphone works. */
export function MicLevel({ stream }: { stream: MediaStream | null }) {
    const bar = useRef<HTMLSpanElement>(null);
    const [heard, setHeard] = useState(false);

    useEffect(() => {
        setHeard(false);
        if (!stream || typeof AudioContext === "undefined") return;
        const audio = new AudioContext();
        const source = audio.createMediaStreamSource(stream);
        const analyser = audio.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const samples = new Float32Array(analyser.fftSize);
        const meter = bar.current;
        let frame = 0;
        const draw = () => {
            analyser.getFloatTimeDomainData(samples);
            const loudness = Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
            const level = Math.min(1, loudness * 5);
            if (level > HEARD) setHeard(true);
            if (meter) meter.style.transform = `scaleX(${level})`;
            frame = requestAnimationFrame(draw);
        };
        draw();
        // Some browsers keep sound asleep until the first click on the page
        const wake = () => void audio.resume().catch(() => {});
        wake();
        window.addEventListener("pointerdown", wake);
        window.addEventListener("keydown", wake, true);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("pointerdown", wake);
            window.removeEventListener("keydown", wake, true);
            if (meter) meter.style.transform = "scaleX(0)";
            void audio.close().catch(() => {});
        };
    }, [stream]);

    return (
        <div className="call-level">
            <span aria-hidden="true"><span ref={bar} /></span>
            <p role="status">{!stream ? "Your microphone is off." : heard ? "Your microphone works." : "Say something to test your microphone."}</p>
        </div>
    );
}
