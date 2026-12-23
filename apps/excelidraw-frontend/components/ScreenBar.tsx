"use client";

import { SCREENS, type Screen } from "@/lib/room-screen";

/** Above the room: what this person has beside the board. The others keep their own choice. */
export function ScreenBar({ screen, onScreen }: { screen: Screen; onScreen: (screen: Screen) => void }) {
    return (
        <div className="flex h-10 shrink-0 items-stretch gap-3 border-b border-line bg-board pr-3">
            <div role="group" aria-label="Your screen" className="flex">
                {SCREENS.map(({ id, label, title }) => (
                    <button key={id} type="button" title={title} aria-pressed={screen === id} onClick={() => onScreen(id)} className="rm-tab !h-full border-r border-rule !px-4 focus-visible:-outline-offset-2">
                        {label}
                    </button>
                ))}
            </div>
            <p className="hidden min-w-0 self-center truncate text-[13px] text-muted sm:block">Only your view changes. The board, notes and code are shared.</p>
        </div>
    );
}
