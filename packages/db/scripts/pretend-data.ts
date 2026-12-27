/** Made-up people and their work, for tests and for a practice run. Something is in every table. */
import type { PrismaClient } from '@prisma/client';
import type { People } from '#move-user-ids';

const id = (name: string, instance: 'Dev' | 'Prod') => `user_${instance}${name}${'x'.repeat(24 - instance.length - name.length)}`;
export const old = (name: string) => id(name, 'Dev');
export const now = (name: string) => id(name, 'Prod');

const many = Array.from({ length: 40 }, (_, i) => `Many${i}`);

/**
 * Asha has a lot, and one account. Ben has two, and both did the same things. Cleo is not in production. Dev asked to
 * delete the account, and the login is still there. Eve deleted hers. Finn's second account was deleted. Gus signed up
 * in production only.
 */
export const people: People = {
    people: ['Asha', 'Ben', 'Dev', 'Finn', 'Never', ...many].map(name => ({ old: old(name), new: now(name) })),
    onlyOld: [old('Cleo')],
    onlyNew: [now('Gus')]
};

export async function clear(db: PrismaClient): Promise<void> {
    const tables = await db.$queryRawUnsafe<{ name: string }[]>(`SELECT quote_ident(tablename)::text AS "name" FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`);
    await db.$executeRawUnsafe(`TRUNCATE ${tables.map(t => t.name).join(', ')} RESTART IDENTITY CASCADE`);
}

/** Emails on their way are the one thing that stops both moves, so they are not in the rest. */
export const WAITING_EMAIL = `INSERT INTO "EmailTask" ("id", "body") VALUES ('e1', 'encrypted')`;

export async function fill(db: PrismaClient): Promise<void> {
    const [asha, ben, ben2, cleo, dev, eve, finn, finn2, gus] = [old('Asha'), old('Ben'), now('Ben'), old('Cleo'), old('Dev'), old('Eve'), old('Finn'), now('Finn'), now('Gus')];
    const user = (key: string, email: string, name = 'User', password = '') => `('${key}', '${email}', '${password}', '${name}')`;
    const statements = [
        `INSERT INTO "User" ("id", "email", "password", "name") VALUES ${[
            user(asha!, `${asha}@clerk.com`, 'Asha'), user(ben!, 'ben@example.com', 'Ben'), user(ben2!, `${ben2}@clerk.com`, 'Ben B.'),
            user(cleo!, `${cleo}@clerk.com`), user(dev!, 'pending-1@deleted.invalid', 'Deleted account', 'deleted-account'),
            user(eve!, '2@deleted.invalid', 'Deleted account', 'deleted-account'), user(finn!, `${finn}@clerk.com`, 'Finn'),
            user(finn2!, '3@deleted.invalid', 'Deleted account', 'deleted-account'), user(gus!, `${gus}@clerk.com`, 'Gus'),
            // From before there was Clerk
            user('5b1c7a4e-1111-4222-8333-444455556666', 'first@example.com', 'First', 'secret'),
            ...many.map(name => user(old(name), `${old(name)}@clerk.com`, name))
        ].join(', ')}`,
        `INSERT INTO "Payment" ("txnId", "amount", "status", "userId", "updatedAt") VALUES ('t1', 99.5, 'SUCCESS', '${asha}', now()), ('t2', 1, 'FAILURE', '${ben2}', now())`,
        // 1 board, 2 board of Ben, 3 interview, 4 and 5 practice of both Bens, 6 team round
        `INSERT INTO "Room" ("slug", "adminId", "document", "shareKey", "title", "visibility") VALUES
            ('first board', '${asha}', '<p>Notes “with” ünicode</p>', 'k1', NULL, 'LINK'), ('b2', '${ben}', '', NULL, 'Ben''s', 'LINK'), ('lld-1', '${asha}', NULL, NULL, NULL, 'PRIVATE'),
            ('practice-1', '${ben}', '', NULL, NULL, 'PRIVATE'), ('practice-2', '${ben2}', '', NULL, NULL, 'PRIVATE'), ('lld-2', '${ben2}', '', NULL, NULL, 'PRIVATE')`,
        `INSERT INTO "RoomMember" ("roomId", "userId", "role") VALUES (3, '${asha}', 'OWNER'), (3, '${ben}', 'INTERVIEWER'), (3, '${ben2}', 'CANDIDATE'),
            (2, '${ben2}', 'EDITOR'), (1, '${ben}', 'VIEWER'), (1, '${ben2}', 'EDITOR'), (1, '${dev}', 'CANDIDATE'), (6, '${ben2}', 'OWNER')`,
        `INSERT INTO "RoomInvite" ("id", "roomId", "role", "tokenHash", "expiresAt", "createdById") VALUES ('i1', 3, 'CANDIDATE', 'h1', now(), '${asha}'), ('i2', 6, 'CANDIDATE', 'h2', now(), '${ben2}')`,
        `INSERT INTO "Team" ("name") VALUES ('Red'), ('Blue')`,
        `INSERT INTO "TeamMember" ("teamId", "userId", "role") VALUES (1, '${asha}', 'ADMIN'), (1, '${ben}', 'MEMBER'), (1, '${ben2}', 'ADMIN'), (2, '${ben2}', 'ADMIN')`,
        `INSERT INTO "TeamInvite" ("id", "teamId", "role", "tokenHash", "email", "expiresAt", "createdById") VALUES ('t1', 1, 'MEMBER', 'h3', 'new@example.com', now(), '${ben2}')`,
        `INSERT INTO "Candidate" ("teamId", "name", "email", "notes", "decidedById", "decidedAt") VALUES (1, 'Kim', 'kim@example.com', 'good', '${ben2}', now()), (1, 'Lee', NULL, '', NULL, NULL)`,
        `INSERT INTO "Interview" ("roomId", "setup", "cluesUsed", "title", "candidateEmail", "oldReminders", "teamId", "candidateId") VALUES
            (3, '{"roundMinutes": 60, "question": {"title": "Lift", "notes": "ask ${asha}"}}', '{"CLARIFY": 1}', 'A talk', 'ben@example.com', ARRAY['b1', 'b2'], NULL, NULL), (6, NULL, NULL, NULL, NULL, '{}', 1, 1)`,
        `INSERT INTO "InterviewNote" ("interviewId", "authorId", "body", "updatedAt") VALUES (1, '${asha}', 'mine', now()), (1, '${ben}', 'later', '2027-01-02'), (1, '${ben2}', 'earlier', '2027-01-01'), (2, '${ben2}', 'only here', now())`,
        `INSERT INTO "InterviewReview" ("interviewId", "author", "authorId", "scores", "summary") VALUES (1, 'HUMAN', '${ben}', '{"requirements": 3}', 'first'), (1, 'HUMAN', '${ben2}', '{"requirements": 4}', 'second'), (1, 'AI', NULL, '{}', 'ai')`,
        `INSERT INTO "EmailUse" VALUES ('${ben}', '2027-01-01', 2), ('${ben2}', '2027-01-01', 3), ('${ben2}', '2027-01-02', 1)`,
        `INSERT INTO "BlockedEmail" ("hash", "reason") VALUES ('0a', 'bounce')`,
        `INSERT INTO "InterviewQuestion" ("ownerId", "content", "updatedAt", "teamId") VALUES ('${asha}', '{"title": "Own"}', now(), NULL), ('${ben2}', '{"title": "Shared"}', now(), 1)`,
        `INSERT INTO "CodeDocument" ("roomId", "state", "updatedAt") VALUES (3, '\\x0001ff00'::bytea, now()), (4, '\\x01'::bytea, '2027-01-01'), (5, '\\x02'::bytea, '2027-01-03')`,
        `INSERT INTO "DsaProgress" VALUES ('${asha}', 'two-sum', now(), now(), 'python', NULL), ('${ben}', 'two-sum', '2027-01-01', '2027-01-01', 'java', 4), ('${ben2}', 'two-sum', '2027-01-03', '2027-01-02', 'cpp', 5), ('${ben2}', 'lru-cache', NULL, NULL, NULL, NULL)`,
        `INSERT INTO "DsaSubmission" ("id", "userId", "problemId", "language", "code", "passed", "total", "accepted") VALUES ('s1', '${ben}', 'two-sum', 'java', 'x', 1, 1, true), ('s1', '${ben2}', 'two-sum', 'java', 'x', 1, 1, true), ('s2', '${ben2}', 'two-sum', 'cpp', 'const user_id = 1', 0, 1, false)`,
        `INSERT INTO "DsaDay" VALUES ('${ben}', '2027-01-01'), ('${ben2}', '2027-01-01'), ('${ben2}', '2027-01-03')`,
        `INSERT INTO "Chat" ("roomId", "message", "userId", "shapeId") VALUES (1, '{"shape":{"id":"a","type":"text","text":"${asha}"}}', '${asha}', 'a'), (1, '{"shape":{"id":"b"}}', '${ben2}', NULL), (1, '{"shape":{"id":"c"}}', '${eve}', 'c'), (2, '{"shape":{"id":"d"}}', '${gus}', 'd')`,
        `INSERT INTO "Chat" ("roomId", "message", "userId", "shapeId") SELECT 1, '{"shape":{"id":"m' || n || '","src":"' || repeat(md5(n::text), 200) || '"}}', (SELECT "id" FROM "User" ORDER BY md5("id" || n) LIMIT 1), 'm' || n FROM generate_series(1, 500) AS n`,
        `INSERT INTO "RoomMessage" ("roomId", "message", "userId") VALUES (1, 'hello', '${asha}'), (1, 'hi', '${ben2}'), (1, 'bye', '${cleo}')`,
        `INSERT INTO "RoomCall" ("id", "roomId", "recordingsStarted") VALUES ('c1', 3, 1)`,
        `INSERT INTO "CallRecording" ("callId", "sessionId", "filename", "startedAt", "endedAt") VALUES ('c1', 's', 'f.mp4', now(), now())`
    ];
    for (const sql of statements) await db.$executeRawUnsafe(sql);
}
