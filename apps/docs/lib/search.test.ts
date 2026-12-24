import assert from "node:assert/strict";
import { test } from "node:test";
import { matcher, search, stem, type SearchEntry } from "./search.ts";

const entry = (page: string, heading: string, text: string): SearchEntry => ({ href: `/docs/${page}#${heading}`, page, heading, group: "Guides", text });
const INDEX = [
    entry("Video calls", "", "Talk to the people in a room."),
    entry("Video calls", "Record a call", "Only the host can start a recording."),
    entry("Recordings", "", "Watch, download and share."),
    entry("Shortcuts", "Tools", "Press V to select. Runs code with Ctrl+Enter."),
    entry("WebSocket events", "", `${"Long text. ".repeat(40)}The laser pointer is sent to the others. ${"More text. ".repeat(40)}`),
];
const titles = (query: string) => search(INDEX, query).map(({ page, heading }) => [page, heading].filter(Boolean).join(" > "));

test("puts the page with that name first and finds other forms of a word", () => {
    assert.deepEqual(titles("recording"), ["Recordings", "Video calls > Record a call"]);
    assert.deepEqual(titles("shortcut"), ["Shortcuts > Tools"]);
    assert.equal(stem("recordings"), "record");
    assert.equal(stem("used"), "used");
});

test("needs every word, and also finds the middle of one", () => {
    assert.deepEqual(titles("record host"), ["Video calls > Record a call"]);
    assert.deepEqual(titles("record elephant"), []);
    assert.deepEqual(titles("socket"), ["WebSocket events"]);
    assert.deepEqual(titles("  ?? "), []);
    assert.deepEqual(titles("ctrl+enter"), ["Shortcuts > Tools"]);
});

test("shows the text around what it found", () => {
    const [found] = search(INDEX, "laser");
    assert.match(found!.excerpt, /^….*laser pointer.*…$/);
    assert.ok(found!.excerpt.length < 160);
    assert.deepEqual("A Laser and lasers".match(matcher("laser")!), ["Laser", "lasers"]);
});
