import { AccountData } from "@/components/settings/AccountData";
import { AiKeyForm } from "@/components/settings/AiKeyForm";
import { DeleteAccount } from "@/components/settings/DeleteAccount";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
    return (
        <>
            <h1>Settings</h1>
            <h2>AI settings</h2>
            <p className="iv-lead">
                Use your own AI key for the AI assistant, AI feedback, AI hints and the AI interviewer. Everything else in QuickDraw works without one.
            </p>
            <AiKeyForm />
            <AccountData />
            <DeleteAccount />
        </>
    );
}
