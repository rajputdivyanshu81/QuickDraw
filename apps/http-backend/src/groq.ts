/**
 * Groq retires models, and then every request fails with a 404. Set GROQ_MODEL to
 * switch without a code change. Read on use, after the environment has loaded.
 */
export function groqModel() {
    const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
    // These models think before answering. Low keeps replies quick. Others refuse the option.
    return { model, ...(model.startsWith('openai/gpt-oss') && { reasoning_effort: 'low' }) };
}
