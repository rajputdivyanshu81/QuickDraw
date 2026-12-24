import { expect, it } from "vitest";
import { QuestionDraftSchema, missingFrom } from "@repo/common/interview";
import { EMPTY_QUESTION, cannotSave, isQuestionForm, isReady, toForm, toQuestion } from "./question-form";

const form = {
    ...toForm(EMPTY_QUESTION), title: " Coffee machine ", description: "Design one",
    requirements: "- Makes coffee\n\n2. Takes coins\n3 sizes of cup", followUps: [{ prompt: "Add tea", lookFor: "" }, { prompt: " ", lookFor: "" }],
};

it("reads one item from each line and leaves out bullets and empty lines", () => {
    const question = toQuestion(form);
    expect(question).toMatchObject({
        title: "Coffee machine", requirements: ["Makes coffee", "Takes coins", "3 sizes of cup"], followUps: [{ prompt: "Add tea", lookFor: "" }],
    });
    // The server keeps exactly this, so reloading does not look like an edit
    expect(QuestionDraftSchema.parse(question)).toEqual(question);
    expect(toQuestion(toForm(question))).toEqual(question);
});

it("a draft may be empty, and says what is missing", () => {
    expect(cannotSave(toForm(EMPTY_QUESTION))).toBeNull();
    expect(isReady(toForm(EMPTY_QUESTION))).toBe(false);
    expect(missingFrom(EMPTY_QUESTION)).toEqual(["a title", "a description", "at least one requirement"]);
    expect(isReady(form)).toBe(true);
});

it("explains what the server would refuse", () => {
    expect(cannotSave({ ...form, requirements: "x\n".repeat(21) })).toContain("Remove 1");
    expect(cannotSave({ ...form, constraints: `ok\n${"x".repeat(501)}` })).toContain("Line 2 of the constraints");
    expect(cannotSave({ ...form, followUps: [{ prompt: "", lookFor: "speed" }] })).toContain("no question");
});

it("ignores a stored draft of another shape", () => {
    expect(isQuestionForm(JSON.parse(JSON.stringify(form)))).toBe(true);
    for (const bad of [null, {}, { ...form, followUps: [null] }, { ...form, requirements: [] }]) expect(isQuestionForm(bad)).toBe(false);
});
