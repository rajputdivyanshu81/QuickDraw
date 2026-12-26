import DOMPurify from "dompurify";

/**
 * Makes saved notes safe to put on the page. Anyone in the room can write them,
 * so they may contain scripts. Browser only.
 * `toRead`: for a file, where nothing can be edited.
 */
export function sanitizeNotes(html: string, toRead = false): string {
    return DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true, svg: true },
        // The problem card relies on this. Without it the editor adds a second card.
        ADD_ATTR: toRead ? [] : ["contenteditable"],
        FORBID_TAGS: ["style", "form", "input", "textarea", "select", "button"],
    });
}
