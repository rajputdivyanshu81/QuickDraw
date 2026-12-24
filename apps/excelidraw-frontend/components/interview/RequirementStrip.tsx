import { useEffect, useState } from "react";

/** Shows the newest requirement on every tab until it is dismissed. All of them stay in the brief. */
export function RequirementStrip({ followUps, large }: { followUps: string[]; large: boolean }) {
    // Those already there when the page opened are not news
    const [read, setRead] = useState(followUps.length);
    const fresh = followUps.slice(read);
    useEffect(() => { if (followUps.length < read) setRead(followUps.length); }, [followUps.length, read]);
    return (
        <div role="status">
            {fresh.length > 0 && (
                // The same in both themes, because it has to be seen
                <div className="flex shrink-0 items-start gap-4 bg-[#f2b134] px-4 py-3 text-[#0a2227]">
                    <div className={`flex-1 ${large ? "text-xl" : "text-base"}`}>
                        <strong className="mr-2">New requirement:</strong>
                        {fresh.length === 1 ? fresh[0] : (
                            <ol className="list-decimal pl-6">{fresh.map((text) => <li key={text}>{text}</li>)}</ol>
                        )}
                    </div>
                    <button type="button" onClick={() => setRead(followUps.length)} className="rm-btn border-[#0a2227] hover:!bg-[#0a2227] hover:text-[#f2b134] focus-visible:outline-[#0a2227]">
                        Got it
                    </button>
                </div>
            )}
        </div>
    );
}
