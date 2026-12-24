import { AiKeyForm } from "@/components/settings/AiKeyForm";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
    return (
        <>
            <h1>AI settings</h1>
            <p className="iv-lead">
                Use your own AI key for the AI assistant, AI feedback and the AI interviewer. Everything else in QuickDraw works without one.
            </p>
            <AiKeyForm />
        </>
    );
}
