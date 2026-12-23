/**
 * Shared by the browser and the WebSocket server.
 *
 * A room's code is one Yjs document. Its root map `files` maps a file id to a
 * Y.Map with `name` (string), `language` (CodeLanguage), `createdAt` (number)
 * and `text` (Y.Text).
 *
 * Do not import yjs in this package: Node loads these files as ES modules while
 * the servers are CommonJS, which would load two copies of yjs.
 */
export const CODE_LANGUAGES = ['java', 'python', 'cpp', 'typescript', 'text'] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

export const CODE_LANGUAGE_INFO: Record<CodeLanguage, { label: string; extension: string; starter: string }> = {
    java: {
        label: 'Java',
        extension: 'java',
        starter: `import java.util.*;

public class Main {
    public static void main(String[] args) {
        // Start with your main classes
    }
}
`
    },
    python: {
        label: 'Python',
        extension: 'py',
        starter: `class Main:
    def run(self) -> None:
        # Start with your main classes
        pass


if __name__ == "__main__":
    Main().run()
`
    },
    cpp: {
        label: 'C++',
        extension: 'cpp',
        starter: `#include <iostream>
#include <memory>
#include <string>
#include <vector>

int main() {
    // Start with your main classes
    return 0;
}
`
    },
    typescript: {
        label: 'TypeScript',
        extension: 'ts',
        starter: `class Main {
  run(): void {
    // Start with your main classes
  }
}

new Main().run();
`
    },
    text: { label: 'Pseudocode', extension: 'txt', starter: '' }
};

/** The file every new room starts with. */
export const DEFAULT_CODE_LANGUAGE: CodeLanguage = 'java';

/**
 * Characters across all files in a room. The editor stops here, well before the
 * server's limit on the stored document (MAX_CODE_BYTES in types.ts).
 */
export const MAX_CODE_CHARS = 100000;
export const MAX_CODE_FILES = 20;
export const MAX_CODE_FILE_NAME = 60;

export function isCodeLanguage(value: unknown): value is CodeLanguage {
    return (CODE_LANGUAGES as readonly unknown[]).includes(value);
}

/** Java wants a file named after its class; the others conventionally use lower case. */
export function starterFileName(language: CodeLanguage): string {
    if (language === 'text') return 'pseudocode.txt';
    return `${language === 'java' ? 'Main' : 'main'}.${CODE_LANGUAGE_INFO[language].extension}`;
}
