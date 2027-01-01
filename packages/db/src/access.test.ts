import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { getRoomAccess, parseRoomKey } from './access';

function dbWith(room: unknown) {
    const findUnique = vi.fn().mockResolvedValue(room);
    return { db: { room: { findUnique } } as never, findUnique };
}
const room = (visibility: string, role?: string, shareKey: string | null = null) => ({
    id: 7, adminId: 'owner', visibility, shareKey, members: role ? [{ role }] : []
});

describe('getRoomAccess', () => {
    it.each([
        ['owner without a member row', 'owner', room('PRIVATE'), { status: 'ok', roomId: 7, role: 'OWNER', canEdit: true }],
        ['candidate', 'u', room('PRIVATE', 'CANDIDATE'), { status: 'ok', roomId: 7, role: 'CANDIDATE', canEdit: true }],
        ['interviewer', 'u', room('PRIVATE', 'INTERVIEWER'), { status: 'ok', roomId: 7, role: 'INTERVIEWER', canEdit: true }],
        ['stranger, secret link', 'u', room('LINK', undefined, 'k'), { status: 'denied' }],
        ['owner, secret link', 'owner', room('LINK', undefined, 'k'), { status: 'ok', roomId: 7, role: 'OWNER', canEdit: true }],
        ['editor', 'u', room('LINK', 'EDITOR', 'k'), { status: 'ok', roomId: 7, role: 'EDITOR', canEdit: true }],
        ['viewer', 'u', room('LINK', 'VIEWER', 'k'), { status: 'ok', roomId: 7, role: 'VIEWER', canEdit: false }],
        ['stranger, link room', 'u', room('LINK'), { status: 'ok', roomId: 7, role: 'GUEST', canEdit: true }],
        ['stranger, private room', 'u', room('PRIVATE'), { status: 'denied' }],
        ['no such room', 'u', null, { status: 'missing' }]
    ])('%s', async (_name, user, row, expected) => {
        expect(await getRoomAccess(dbWith(row).db, user, '7')).toEqual(expected);
    });

    it('only reads the membership of the user who is asking', async () => {
        const { db, findUnique } = dbWith(null);
        await getRoomAccess(db, 'u', 'my-room');
        expect(findUnique.mock.calls[0]![0].where).toEqual({ slug: 'my-room' });
        expect(findUnique.mock.calls[0]![0].select.members.where).toEqual({ userId: 'u' });
    });

    it('refuses an empty user', async () => {
        expect(await getRoomAccess(dbWith(room('LINK')).db, '', '7')).toEqual({ status: 'missing' });
    });
});

it('parses room keys', () => {
    expect(parseRoomKey('42')).toEqual({ id: 42 });
    expect(parseRoomKey('1e3')).toEqual({ slug: '1e3' });
    expect(parseRoomKey('99999999999')).toBeNull();
    expect(parseRoomKey('0')).toBeNull();
    expect(parseRoomKey('')).toBeNull();
});

it('reads any room key as one id, one name or nothing', () => {
    const digits = fc.stringMatching(/^\d{1,25}$/);
    fc.assert(fc.property(fc.oneof(fc.string({ unit: 'binary' }), digits, fc.nat().map(String)), key => {
        const read = parseRoomKey(key);
        if (!read) expect(key).toMatch(/^\d*$/);
        else if ('slug' in read) expect(read).toEqual({ slug: key });
        else {
            // The database takes nothing else, and another number would be somebody else's room
            expect(Number.isInteger(read.id) && read.id > 0 && read.id < 2 ** 31).toBe(true);
            expect(BigInt(key)).toBe(BigInt(read.id));
        }
    }), { numRuns: 2_000 });
});
