/** What a candidate sees until the interviewer starts. The server keeps the problem back until then. */
export function WaitingPanel() {
    return (
        <div role="status" className="flex h-full flex-col justify-center gap-4 overflow-y-auto p-8 text-lg md:px-12">
            <h2 className="text-[32px] font-bold leading-tight tracking-[-.02em] [font-stretch:116%]">Your interviewer will start soon</h2>
            <p>The problem, notes and code open here when the interview starts. Keep this tab open.</p>
            <p className="text-muted">You can try the board while you wait. Anything you draw stays, so erase it when you are done.</p>
        </div>
    );
}
