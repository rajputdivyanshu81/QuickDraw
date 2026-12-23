import { Bot } from "lucide-react";
import "./interview.css";

/**
 * Tells everyone that an AI interviewer is on. For pages without VoiceInterviewer,
 * which shows its own notice. Show it to every role.
 * Get `aiEnabled` from useInterviewStatus(roomId).
 */
export function AiNotice({ aiEnabled }: { aiEnabled: boolean }) {
    // The empty box stays on the page so screen readers announce the text when it appears.
    return (
        <div role="status" className="iv-ai-notice-slot">
            {aiEnabled && (
                <p className="iv-ai-notice">
                    <Bot size={18} aria-hidden="true" />
                    <span><strong>AI interviewer is on.</strong> It can join the voice call and read the diagram and code.</span>
                </p>
            )}
        </div>
    );
}
