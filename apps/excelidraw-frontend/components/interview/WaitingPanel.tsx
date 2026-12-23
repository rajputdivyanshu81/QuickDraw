/** What a candidate sees until the interviewer starts. The server keeps the problem back until then. */
export function WaitingPanel() {
    return (
        <div role="status" className="flex h-full flex-col justify-center gap-3 bg-[#121212] p-8 pl-24 text-gray-300">
            <h2 className="text-2xl font-bold text-white">Your interviewer will start soon</h2>
            <p>The problem, notes and code open here when the interview starts. Keep this tab open.</p>
            <p className="text-gray-400">You can try the board while you wait. Anything you draw stays, so erase it when you are done.</p>
        </div>
    );
}
