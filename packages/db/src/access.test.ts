import { describe, expect, it, vi } from 'vitest';
import { getRoomAccess, parseRoomKey } from './access';

function dbWith(room: unknown) {
    const findUnique = vi.fn().mockResolvedValue(room);
    return { db: { room: { findUnique } } as never, findUnique };
}
const room = (visibility: string, role?: string) => ({
    id: 7, adminId: 'owner', visibility, members: role ? [{ role }] : []
});

describe('getRoomAccess', () => {
    it.each([
        ['owner without a member row', 'owner', room('PRIVATE'), { status: 'ok', roomId: 7, role: 'OWNER' }],
        ['candidate', 'u', room('PRIVATE', 'CANDIDATE'), { status: 'ok', roomId: 7, role: 'CANDIDATE' }],
        ['interviewer', 'u', room('PRIVATE', 'INTERVIEWER'), { status: 'ok', roomId: 7, role: 'INTERVIEWER' }],
        ['stranger, link room', 'u', room('LINK'), { status: 'ok', roomId: 7, role: 'GUEST' }],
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
