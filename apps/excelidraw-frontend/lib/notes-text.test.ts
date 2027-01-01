// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { NOTES_START, notesToText } from './notes-text';

const read = (html: string) => {
    const notes = document.createElement('div');
    notes.innerHTML = html;
    return notesToText(notes);
};

it('keeps the lines, as they look on the page', () => {
    expect(read('Reads first<div>Then writes<br></div><div><br></div><div>100 to 1</div>')).toBe('Reads first\nThen writes\n\n100 to 1');
    expect(read('<h3>In scope</h3><ul><li>Post a <b>tweet</b></li><li><p>Follow</p><ul><li>by name</li></ul></li></ul><p>a<br>b</p>'))
        .toBe('In scope\n- Post a tweet\n- Follow\n- by name\na\nb');
    expect(read('<p>one\n   line&nbsp;&nbsp;here</p>\n\n<p>two</p>')).toBe('one line here\ntwo');
    expect(read('<pre>if (a) {\n    b();\n}</pre><div>after</div>')).toBe('if (a) {\n    b();\n}\nafter');
    expect(read('<ol><li>Load</li><li>Store</li></ol>')).toBe('- Load\n- Store');
});

it('leaves out the problem card, the line under it and empty lists', () => {
    expect(read(`<div contenteditable="false"><h1>Design a URL Shortener</h1><p>secret</p></div><div>${NOTES_START}<br></div>`)).toBe('');
    expect(read(`<div contenteditable="false"><h1>Card</h1></div><div>${NOTES_START}<br></div><div>GET /:id</div>`)).toBe('GET /:id');
    expect(read('<h3>In scope</h3><ul><li><br></li></ul><h3>Out of scope</h3><ul><li><br></li></ul>')).toBe('In scope\nOut of scope');
    expect(read('<div><br></div>')).toBe('');
});
