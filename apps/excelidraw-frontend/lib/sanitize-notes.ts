import DOMPurify from "dompurify";

/**
 * Makes saved notes safe to put on the page. Anyone in the room can write them,
 * so they may contain scripts. Browser only.
 */
export function sanitizeNotes(html: string): string {
    return DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true, svg: true },
        // The problem card relies on this. Without it the editor adds a second card.
        ADD_ATTR: ["contenteditable"],
        FORBID_TAGS: ["style", "form", "input", "textarea", "select", "button"],
    });
}
