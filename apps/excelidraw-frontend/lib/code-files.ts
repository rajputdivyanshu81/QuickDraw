import * as Y from 'yjs';
import {
    CODE_LANGUAGES,
    CODE_LANGUAGE_INFO,
    MAX_CODE_FILE_NAME,
    isCodeLanguage,
    starterFileName,
    type CodeLanguage
} from '@repo/common/code';

/** One file of the shared document. The layout is described in @repo/common/code. */
export interface CodeFile {
    id: string;
    name: string;
    language: CodeLanguage;
    text: Y.Text;
}

const filesMap = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('files');

export function listFiles(doc: Y.Doc): CodeFile[] {
    const files: (CodeFile & { createdAt: number })[] = [];
    filesMap(doc).forEach((file, id) => {
        const [name, language, text] = [file.get('name'), file.get('language'), file.get('text')];
        if (typeof name !== 'string' || !isCodeLanguage(language) || !(text instanceof Y.Text)) return;
        files.push({ id, name, language, text, createdAt: Number(file.get('createdAt')) || 0 });
    });
    return files
        .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
        .map(({ id, name, language, text }) => ({ id, name, language, text }));
}

export function totalChars(doc: Y.Doc): number {
    return listFiles(doc).reduce((sum, file) => sum + file.text.length, 0);
}

const STARTERS = new Set(CODE_LANGUAGES.map(l => CODE_LANGUAGE_INFO[l].starter));

/** The file every room begins with, or another plain starter, as long as nobody has changed it. */
export const isPlainStarter = (file: CodeFile) => file.text.toString() === CODE_LANGUAGE_INFO[file.language].starter;

/** Starter files nobody has changed are left out. */
function writtenFiles(doc: Y.Doc) {
    return listFiles(doc)
        .map(file => ({ name: file.name, text: file.text.toString() }))
        .filter(({ text }) => text.trim() && !STARTERS.has(text));
}

/** The files in a saved state, which the report gets as base64. */
export function readSavedCode(state: string | null): { name: string; text: string }[] {
    if (!state) return [];
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Uint8Array.from(atob(state), char => char.charCodeAt(0)));
    return writtenFiles(doc);
}

/** Every file as one text for the AI. */
export function allCode(doc: Y.Doc): string {
    return writtenFiles(doc)
        .map(({ name, text }) => `// File: ${name}\n${text.trimEnd()}`)
        .join('\n\n');
}

function splitName(name: string): { base: string; language: CodeLanguage | null } {
    const dot = name.lastIndexOf('.');
    const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
    const language = CODE_LANGUAGES.find(l => CODE_LANGUAGE_INFO[l].extension === extension) ?? null;
    return { base: language ? name.slice(0, dot) : name, language };
}

/** Adds a number before the extension while another file already has the name. */
function freeName(doc: Y.Doc, name: string, exceptId?: string): string {
    const taken = new Set(listFiles(doc).filter(f => f.id !== exceptId).map(f => f.name.toLowerCase()));
    const dot = name.lastIndexOf('.');
    const [base, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    let candidate = name;
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${base}${n}${extension}`;
    return candidate;
}

/** Returns the id of the new file. Without `content` it holds the starter code. */
export function addFile(doc: Y.Doc, language: CodeLanguage, content?: { name: string; text: string }): string {
    const id = crypto.randomUUID();
    doc.transact(() => {
        const file = new Y.Map<unknown>();
        file.set('name', freeName(doc, content?.name ?? starterFileName(language)));
        file.set('language', language);
        file.set('createdAt', Date.now());
        file.set('text', new Y.Text(content?.text ?? CODE_LANGUAGE_INFO[language].starter));
        filesMap(doc).set(id, file);
    });
    return id;
}

/**
 * For a file that every browser in the room adds by itself. Its bytes are always the same, so two that are added at
 * the same moment become one. Otherwise one person would write in a file, and the other would look at an empty one.
 */
export function addSharedFile(doc: Y.Doc, language: CodeLanguage, content: { name: string; text: string }): string {
    const all = JSON.stringify([language, content.name, content.text]);
    let hash = 0;
    for (let i = 0; i < all.length; i++) hash = (Math.imul(hash, 31) + all.charCodeAt(i)) >>> 0;
    const id = `shared-${hash}`;
    // Someone deleted it before, and the same bytes cannot bring it back
    const isUsed = Y.getState(doc.store, hash) > 0;
    if (isUsed || listFiles(doc).some(f => f.name.toLowerCase() === content.name.toLowerCase())) return addFile(doc, language, content);
    const only = new Y.Doc();
    only.clientID = hash;
    only.transact(() => {
        filesMap(only).set(id, new Y.Map<unknown>(Object.entries({ name: content.name, language, createdAt: 0, text: new Y.Text(content.text) })));
    });
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(only));
    // Not in one step with the line above: Yjs would think that somebody else writes under our client id, and change it
    filesMap(doc).get(id)!.set('createdAt', Date.now());
    only.destroy();
    return id;
}

export function deleteFile(doc: Y.Doc, id: string) {
    filesMap(doc).delete(id);
}

/** A known extension also sets the language: naming a file `cart.py` makes it Python. */
export function renameFile(doc: Y.Doc, id: string, wanted: string) {
    const file = filesMap(doc).get(id);
    // Control characters would break the layout of the tabs and of text sent to the AI
    const name = wanted.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_CODE_FILE_NAME);
    if (!file || !name || name === file.get('name')) return;
    doc.transact(() => {
        file.set('name', freeName(doc, name, id));
        const { language } = splitName(name);
        if (language && language !== file.get('language')) file.set('language', language);
    });
}

/**
 * Changes the language and the extension. The code is replaced with the new
 * starter only if nobody has edited the old one.
 */
export function setLanguage(doc: Y.Doc, id: string, language: CodeLanguage) {
    const file = filesMap(doc).get(id);
    const old = file?.get('language');
    if (!file || !isCodeLanguage(old) || old === language) return;
    const text = file.get('text') as Y.Text;
    const name = file.get('name') as string;
    const parts = splitName(name);
    doc.transact(() => {
        file.set('language', language);
        if (name === starterFileName(old)) file.set('name', freeName(doc, starterFileName(language), id));
        else if (parts.language) file.set('name', freeName(doc, `${parts.base}.${CODE_LANGUAGE_INFO[language].extension}`, id));
        if (text.toString() === CODE_LANGUAGE_INFO[old].starter) {
            text.delete(0, text.length);
            text.insert(0, CODE_LANGUAGE_INFO[language].starter);
        }
    });
}

/** The editor keeps changes with this origin for undo, like typing. */
export const REPLACED = 'replaced';

/** Puts other code into a file, for example an earlier answer. */
export function replaceCode(doc: Y.Doc, id: string, code: string) {
    const text = filesMap(doc).get(id)?.get('text');
    if (!(text instanceof Y.Text)) return;
    doc.transact(() => {
        text.delete(0, text.length);
        text.insert(0, code);
    }, REPLACED);
}
