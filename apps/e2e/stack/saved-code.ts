import { createRequire } from 'node:module';
import path from 'node:path';
import { checkLocalDatabase } from './local-only.mjs';
import { ROOT } from './paths.mjs';

interface Row { state: Uint8Array }

/** Whether this text is in the saved code of a room, or null when nothing is saved. No page shows what is only in memory. */
export async function isCodeSaved(database: string, roomId: number, text: string): Promise<boolean | null> {
    const { PrismaClient } = createRequire(path.join(ROOT, 'packages/db/package.json'))('@prisma/client');
    const db = new PrismaClient({ datasourceUrl: checkLocalDatabase(database) });
    try {
        const row: Row | null = await db.codeDocument.findUnique({ where: { roomId } });
        // The format of Yjs, where text that was put in at once stays together
        return row && Buffer.from(row.state).includes(text);
    } finally {
        await db.$disconnect();
    }
}
