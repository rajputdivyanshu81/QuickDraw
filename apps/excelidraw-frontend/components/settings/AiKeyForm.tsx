"use client";

import { useState, type FormEvent } from "react";
import { AI_KEY_PATTERN, AI_MODEL_PATTERN, AI_PROVIDERS, AI_PROVIDER_IDS, type AiProviderId } from "@repo/common/ai";
import { ErrorNote } from "@/components/interview/ErrorNote";
import { useAiSettings } from "@/hooks/useAiSettings";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { removeAiSettings, saveAiSettings } from "@/lib/ai-settings";
import { InterviewApiError } from "@/lib/interviews-api";

const OTHER = "other";

export function AiKeyForm() {
    const api = useInterviewsApi();
    const { userId, saved, active } = useAiSettings();
    const [picked, setPicked] = useState<AiProviderId | null>(null);
    const [apiKey, setApiKey] = useState("");
    const [pickedModel, setPickedModel] = useState<string | null>(null);
    const [otherModel, setOtherModel] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const [status, setStatus] = useState("");

    const provider = picked ?? active?.provider ?? AI_PROVIDER_IDS[0]!;
    const { label, keyHint, keysUrl, models } = AI_PROVIDERS[provider];
    const current = saved[provider];
    const isListed = (model: string) => (models as readonly string[]).includes(model);
    const choice = pickedModel ?? (!current ? models[0] : isListed(current.model) ? current.model : OTHER);
    const typedModel = otherModel ?? (current && !isListed(current.model) ? current.model : "");

    const clear = () => {
        setApiKey("");
        setPickedModel(null);
        setOtherModel(null);
        setError(null);
        setStatus("");
    };

    const save = async (e: FormEvent) => {
        e.preventDefault();
        if (!userId || busy) return;
        setStatus("");
        const settings = {
            provider,
            apiKey: apiKey.trim() || current?.apiKey || "",
            model: choice === OTHER ? typedModel.trim() : choice,
        };
        if (!AI_KEY_PATTERN.test(settings.apiKey)) return setError(new InterviewApiError(400, `Paste your ${label} API key.`));
        if (!AI_MODEL_PATTERN.test(settings.model)) return setError(new InterviewApiError(400, "Enter the model's name, for example " + models[0] + "."));

        setBusy(true);
        setError(null);
        try {
            await api.checkAiKey(settings);
            try {
                saveAiSettings(userId, settings);
            } catch {
                throw new InterviewApiError(400, "The key works, but this browser would not store it. Allow site data for QuickDraw, then try again.");
            }
            clear();
            setPicked(provider);
            setStatus(`The key works. QuickDraw now uses ${label} for you.`);
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    };

    const remove = () => {
        if (!userId) return;
        removeAiSettings(userId, provider);
        clear();
        setPicked(provider);
        setStatus(`Your ${label} key was removed from this browser.`);
    };

    return (
        <form className="iv-form" onSubmit={save}>
            <p>{active
                ? <>In use: <strong>{AI_PROVIDERS[active.provider].label}</strong>, {active.model}, key ending {active.apiKey.slice(-4)}.</>
                : "No key added yet, so the AI features are off for you."}</p>

            <fieldset className="iv-plain" disabled={busy}>
                <legend className="iv-label">Provider</legend>
                <div className="iv-choice">
                    {AI_PROVIDER_IDS.map((id) => (
                        <label key={id}>
                            <input
                                type="radio"
                                name="provider"
                                checked={id === provider}
                                onChange={() => { clear(); setPicked(id); }}
                            />
                            <span><b>{AI_PROVIDERS[id].label}</b>{saved[id] && (active?.provider === id ? " (in use)" : " (key saved)")}</span>
                        </label>
                    ))}
                </div>
            </fieldset>

            <div>
                <label className="iv-label" htmlFor="ai-key">API key</label>
                <input
                    id="ai-key"
                    className="iv-input"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    aria-describedby="ai-key-about"
                    placeholder={current ? `Saved key ending ${current.apiKey.slice(-4)}` : keyHint}
                    value={apiKey}
                    disabled={busy}
                    onChange={(e) => setApiKey(e.target.value)}
                />
                <p id="ai-key-about" className="iv-hint">
                    {current ? "Leave this empty to keep the saved key. " : ""}
                    <a href={keysUrl} target="_blank" rel="noreferrer">Get a key from {label}</a>
                </p>
            </div>

            <div>
                <label className="iv-label" htmlFor="ai-model">Model</label>
                <select id="ai-model" className="iv-input" value={choice} disabled={busy} onChange={(e) => setPickedModel(e.target.value)}>
                    {models.map((model) => <option key={model} value={model}>{model}</option>)}
                    <option value={OTHER}>Another model</option>
                </select>
                {choice === OTHER && (
                    <input
                        className="iv-input"
                        style={{ marginTop: 10 }}
                        aria-label="Model name"
                        placeholder={`The model's name from ${label}`}
                        spellCheck={false}
                        value={typedModel}
                        disabled={busy}
                        onChange={(e) => setOtherModel(e.target.value)}
                    />
                )}
            </div>

            {error !== null && <ErrorNote error={error} returnTo="/settings" />}
            <div className="iv-row">
                <button type="submit" className="qd-btn" disabled={busy || !userId}>{busy ? "Checking the key…" : "Check and save"}</button>
                {current && <button type="button" className="iv-link" disabled={busy} onClick={remove}>Remove this key</button>}
            </div>
            <p role="status" className="iv-status">{status}</p>

            <section aria-labelledby="ai-privacy-title">
                <h2 id="ai-privacy-title">Where your key goes</h2>
                <p className="iv-hint">It is stored only in this browser. When you use an AI feature, it passes through QuickDraw to the provider, and QuickDraw does not save it.</p>
                <p className="iv-hint">The provider bills you for what you use. Checking a key sends one very short message.</p>
                <p className="iv-hint">Anyone who uses this browser profile could use your key. On a shared computer, remove it when you finish.</p>
            </section>
        </form>
    );
}
