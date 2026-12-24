// @vitest-environment jsdom
import { expect, it } from "vitest";
import { sanitizeNotes } from "./sanitize-notes";

it.each([
    `<img src=x onerror="alert(1)">`,
    `<script>alert(1)</script>`,
    `<svg onload="alert(1)"></svg>`,
    `<svg><a xlink:href="javascript:alert(1)"><text>x</text></a><script>alert(1)</script></svg>`,
    `<svg><foreignObject><img src=x onerror="alert(1)"></foreignObject></svg>`,
    `<a href="javascript:alert(1)">x</a>`,
    `<iframe srcdoc="<script>alert(1)</script>"></iframe>`,
    `<div contenteditable="false" onclick="alert(1)">x</div>`,
    `<form action="https://evil.test"><input name="password"></form>`,
])("removes %s", (html) => {
    expect(sanitizeNotes(html)).not.toMatch(/alert|script|onerror|onload|onclick|<form|<input|<iframe/i);
});

it("keeps formatting and the problem card, and is stable when saved again", () => {
    const html = `<div contenteditable="false" class="p-5"><h1 class="text-xl">Card</h1></div>`
        + `<h2>Title</h2><ul><li>a</li></ul><pre>code</pre><code class="x">y</code>`;
    const once = sanitizeNotes(html);
    expect(once).toBe(html);
    expect(once.split('contenteditable="false"')).toHaveLength(2);
    expect(sanitizeNotes(once)).toBe(once);
});

it("keeps pasted SVG drawings", () => {
    expect(sanitizeNotes(`<svg viewBox="0 0 9 9"><path d="M0 0L9 9"></path></svg>`)).toContain("<path");
});
