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
                <div className="flex shrink-0 items-start gap-4 border-b-2 border-orange-500 bg-orange-50 px-4 py-3 text-gray-900">
                    <div className={`flex-1 ${large ? "text-xl" : "text-base"}`}>
                        <strong className="mr-2">New requirement:</strong>
                        {fresh.length === 1 ? fresh[0] : (
                            <ol className="list-decimal pl-6">{fresh.map((text) => <li key={text}>{text}</li>)}</ol>
                        )}
                    </div>
                    <button type="button" onClick={() => setRead(followUps.length)} className="shrink-0 rounded-md bg-gray-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-gray-700">
                        Got it
                    </button>
                </div>
            )}
        </div>
    );
}
