import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';
import { AcceptInviteSchema, SendInvitationSchema } from '@repo/common/interview';
import { teamInvitation } from '@repo/common/invitation';
import { TEAM_INVITE_HOURS, TeamNameSchema, TeamRoleSchema, type Team, type TeamPage, type TeamRole } from '@repo/common/team';
import { prismaClient } from '@repo/db/client';
import { TeamError, changeTeamRole, lockTeam, lockTeamAsAdmin, teamRole } from '@repo/db/team-access';
import { NO_NAME, holdAccount } from '@repo/db/user-sync';
import { removeFromCall } from './calls.js';
import { createCandidatesRouter } from './candidates.js';
import { DAILY_EMAILS, EmailError, countDailyEmail, isEmailReady, returnDailyEmail, sendEmail, siteUrl } from './email.js';
import { queueEmail, stopOlderInvites } from './email-tasks.js';
import { HttpError, handle, parse, rowId, userIdOf } from './http.js';
import { takeOutOfTeam } from './leave-team.js';
import { middleware } from './middleware.js';
import { syncRemindersLater } from './reminders.js';
import { usersWithEmail } from './verified-emails.js';
import { limitOf } from './shared.js';

const MAX_TEAMS = 20;
const MAX_MEMBERS = 200;
const MAX_OPEN_INVITES = 50;
/** Between two emails of one team to the same address, against double clicks */
const INVITE_AGAIN_MS = 10 * 60_000;
const NOT_FOUND = 'Team not found';
const ONLY_ADMIN = 'Only an admin of the team can do this';
const REFUSED: Record<TeamError['reason'], [status: number, message: string]> = {
    'not-admin': [403, ONLY_ADMIN],
    'last-admin': [409, 'A team needs an admin. Make someone else an admin first.'],
    'alone': [409, 'Nobody else is in this team any more, so leaving would delete it. Press Leave again if you want that.'],
    'not-alone': [409, 'Someone joined the team meanwhile, so it was not deleted.'],
    'no-heir': [409, 'Somebody has to take over the rounds of this person. Add another person to the team first.']
};
const refused = (e: unknown): never => {
    if (e instanceof TeamError) throw new HttpError(...REFUSED[e.reason]);
    throw e;
};
const EmailInviteSchema = z.object({
    ...TeamRoleSchema.shape, ...SendInvitationSchema.shape, email: z.string().trim().toLowerCase().email().max(254)
});
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export interface InTeam { userId: string; teamId: number; role: TeamRole }

/** Everyone else gets the same answer as for a team that does not exist. */
export async function enterTeam(req: Request, needsAdmin = false): Promise<InTeam> {
    const userId = userIdOf(req);
    const teamId = rowId(req.params.teamId as string, NOT_FOUND);
    const role = await teamRole(prismaClient, userId, teamId);
    if (!role) throw new HttpError(404, NOT_FOUND);
    if (needsAdmin && role !== 'ADMIN') throw new HttpError(403, ONLY_ADMIN);
    return { userId, teamId, role };
}

const teamFields = { id: true, name: true, _count: { select: { members: true } } } as const;
const view = (team: { id: number; name: string; _count: { members: number } }, role: TeamRole): Team =>
    ({ id: team.id, name: team.name, role, memberCount: team._count.members });

async function loadTeam({ teamId, role }: InTeam): Promise<TeamPage> {
    const team = await prismaClient.team.findUnique({
        where: { id: teamId },
        select: {
            ...teamFields,
            members: { orderBy: { createdAt: 'asc' }, select: { userId: true, role: true, user: { select: { name: true } } } },
            invites: { where: { expiresAt: { gt: new Date() }, usedAt: null }, orderBy: { createdAt: 'desc' }, select: { id: true, role: true, expiresAt: true, usedAt: true, email: true } }
        }
    });
    if (!team) throw new HttpError(404, NOT_FOUND);
    return {
        team: view(team, role),
        members: team.members.map(m => ({ userId: m.userId, name: m.user.name, role: m.role })),
        ...(role === 'ADMIN' && {
            invites: team.invites.map(i => ({ id: i.id, role: i.role, expiresAt: i.expiresAt.toISOString(), usedAt: null, email: i.email })),
            canEmail: isEmailReady()
        })
    };
}

/** After `holdAccount(…, true)`, so that two requests at once do not both find room for one more. */
async function checkTeamCount(tx: Pick<typeof prismaClient, 'teamMember'>, userId: string) {
    if (await tx.teamMember.count({ where: { userId } }) >= MAX_TEAMS) throw new HttpError(409, `You can be in ${MAX_TEAMS} teams. Leave one first.`);
}

/** Nobody can use these any more, so there is no reason to remember whom they were for. */
const old = () => ({ usedAt: null, expiresAt: { lte: new Date() } });
/** The daily job calls this, for teams that invite nobody else. */
export async function forgetOldTeamInvites(): Promise<void> {
    await prismaClient.teamInvite.deleteMany({ where: old() });
}

async function acceptInvite(userId: string, token: string): Promise<{ teamId: number; joined: boolean }> {
    // Unknown, taken back, expired and used links all look the same from outside
    const invalid = new HttpError(410, 'This invite link is not valid. It may have expired or been used.');
    const invite = await prismaClient.teamInvite.findUnique({ where: { tokenHash: hashToken(token) }, select: { id: true, teamId: true, role: true } });
    if (!invite) throw invalid;
    const { id, teamId, role } = invite;
    return prismaClient.$transaction(async tx => {
        await holdAccount(tx, userId, true);
        await lockTeam(tx, teamId);
        // Whoever is inside keeps their role, and the link stays good for someone else
        if (await teamRole(tx, userId, teamId)) return { teamId, joined: false };
        await checkTeamCount(tx, userId);
        if (await tx.teamMember.count({ where: { teamId } }) >= MAX_MEMBERS) throw new HttpError(409, `A team can have ${MAX_MEMBERS} people`);
        const { count } = await tx.teamInvite.updateMany({ where: { id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date(), email: null } });
        if (count !== 1) throw invalid;
        await tx.teamMember.create({ data: { teamId, userId, role } });
        return { teamId, joined: true };
    });
}

/** The token is in the answer only. The database keeps a hash. */
async function createInvite({ teamId, userId }: InTeam, role: TeamRole, to: { email: string; userIds: string[] } | null) {
    const email = to?.email ?? null;
    const token = randomBytes(32).toString('base64url');
    const invite = await prismaClient.$transaction(async tx => {
        // Whoever is taken out of the team at this moment must not keep a new link
        await lockTeamAsAdmin(tx, teamId, userId);
        await tx.teamInvite.deleteMany({ where: { teamId, ...old() } });
        if (to) {
            if (to.userIds.length && await tx.teamMember.count({ where: { teamId, userId: { in: to.userIds } } })) {
                throw new HttpError(409, 'Someone with this email address is in the team already');
            }
            if (await tx.teamInvite.count({ where: { teamId, email, usedAt: null, createdAt: { gt: new Date(Date.now() - INVITE_AGAIN_MS) } } })) {
                throw new HttpError(409, 'This address got an invitation a few minutes ago. Wait 10 minutes before you send it again.');
            }
        }
        // One to the same address takes the place of the old one. In SQL, "not this address" would leave out links without one.
        const others = email ? { OR: [{ email: null }, { email: { not: email } }] } : {};
        if (await tx.teamInvite.count({ where: { teamId, usedAt: null, expiresAt: { gt: new Date() }, ...others } }) >= MAX_OPEN_INVITES) {
            throw new HttpError(409, `There are ${MAX_OPEN_INVITES} invitations that nobody used yet. Take some back first.`);
        }
        return tx.teamInvite.create({
            data: { teamId, role, email, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + TEAM_INVITE_HOURS * 3_600_000), createdById: userId },
            select: { id: true, role: true, expiresAt: true }
        });
    }).catch(refused);
    return { ...invite, token };
}

/** Emails a new link in our own words. Its token goes to that person only, so not into the answer. */
async function emailInvite(inside: InTeam, body: unknown): Promise<TeamPage> {
    const { teamId, userId } = inside;
    const { email, role, timeZone } = parse(EmailInviteSchema, body);
    if (!isEmailReady()) throw new HttpError(501, 'This server cannot send email. Make a link and send it yourself.');
    // Our own copy of an address can be made up. Without an answer they may get an email they do not need, and nothing worse.
    const userIds = await usersWithEmail(email) ?? [];
    // Counted first, so that many requests at once cannot get past the limit
    if (!await countDailyEmail(userId)) {
        throw new HttpError(429, `You have sent ${DAILY_EMAILS} emails today, which is the limit. Make a link and send it yourself, or try again tomorrow.`);
    }
    let inviteId: string | undefined;
    let isQueued = false;
    try {
        const invite = await createInvite(inside, role, { email, userIds });
        inviteId = invite.id;
        const [team, sender] = await Promise.all([
            prismaClient.team.findUnique({ where: { id: teamId }, select: { name: true } }),
            prismaClient.user.findUnique({ where: { id: userId }, select: { name: true } })
        ]);
        if (!team) throw new HttpError(404, NOT_FOUND);
        const content = teamInvitation({
            url: `${siteUrl()}/invite/team#${invite.token}`, team: team.name, from: sender && sender.name !== NO_NAME ? sender.name : null,
            isAdmin: role === 'ADMIN', expiresAt: invite.expiresAt.toISOString(), timeZone
        });
        isQueued = await queueEmail({ kind: 'team', to: email, teamId, inviteId, userId, ...content });
        if (!isQueued) await sendEmail({ to: email, ...content });
    } catch (e) {
        if (e instanceof EmailError) console.error('Could not send a team invitation:', e.message);
        // It may have arrived, so its link stays good
        if (e instanceof EmailError && e.maybeSent) throw new HttpError(502, 'The email service did not answer, so the invitation may not have been sent. Ask them, or make a link and send it yourself.');
        await Promise.all([returnDailyEmail(userId), inviteId && prismaClient.teamInvite.deleteMany({ where: { id: inviteId, usedAt: null } })]);
        if (e instanceof EmailError && e.never === 'blocked') throw new HttpError(409, 'This address does not take our emails. Check it, or make a link and send it yourself.');
        if (e instanceof EmailError) throw new HttpError(502, 'The invitation could not be sent. Try again later, or make a link and send it yourself.');
        throw e;
    }
    // Only now, so that a failed email does not leave them without a link
    if (!isQueued) await stopOlderInvites(prismaClient, { teamId, inviteId, to: email });
    return loadTeam(inside);
}

/** People of one company who interview together. What they may see of a round is in team-access.ts and candidates.ts. */
export function createTeamsRouter(): Router {
    const router = Router();
    router.use(middleware);
    const limit = (name: string, max: number) => limitOf(`team-${name}`, {
        windowMs: 60_000,
        limit: max,
        keyGenerator: userIdOf,
        message: { message: 'Too many attempts, please try again in a minute' }
    });

    router.get('/', handle(async (req): Promise<{ teams: Team[] }> => {
        const rows = await prismaClient.teamMember.findMany({
            where: { userId: userIdOf(req) }, orderBy: { createdAt: 'asc' }, select: { role: true, team: { select: teamFields } }
        });
        return { teams: rows.map(row => view(row.team, row.role)) };
    }));

    router.post('/', limit('new', 10), handle(async (req, res) => {
        const userId = userIdOf(req);
        const { name } = parse(TeamNameSchema, req.body);
        const team = await prismaClient.$transaction(async tx => {
            await holdAccount(tx, userId, true);
            await checkTeamCount(tx, userId);
            return tx.team.create({ data: { name, members: { create: { userId, role: 'ADMIN' } } }, select: teamFields });
        });
        res.status(201);
        return { team: view(team, 'ADMIN') };
    }));

    // Before /:teamId. The token travels in the body so it stays out of request logs.
    router.post('/invites/accept', limit('accept', 10), handle(async req => acceptInvite(userIdOf(req), parse(AcceptInviteSchema, req.body).token)));

    router.get('/:teamId', handle(async req => loadTeam(await enterTeam(req))));

    router.patch('/:teamId', handle(async req => {
        const inside = await enterTeam(req, true);
        const data = parse(TeamNameSchema, req.body);
        await prismaClient.$transaction(async tx => {
            await lockTeamAsAdmin(tx, inside.teamId, inside.userId);
            await tx.team.updateMany({ where: { id: inside.teamId }, data });
        }).catch(refused);
        return loadTeam(inside);
    }));

    router.post('/:teamId/invites', limit('link', 20), handle(async (req, res) => {
        const inside = await enterTeam(req, true);
        const invite = await createInvite(inside, parse(TeamRoleSchema, req.body).role, null);
        res.status(201);
        return invite;
    }));

    router.post('/:teamId/invites/email', limit('email', 20), handle(async (req, res) => {
        const page = await emailInvite(await enterTeam(req, true), req.body);
        res.status(201);
        return page;
    }));

    router.delete('/:teamId/invites/:inviteId', handle(async req => {
        const { teamId, userId } = await enterTeam(req, true);
        const { count } = await prismaClient.$transaction(async tx => {
            await lockTeamAsAdmin(tx, teamId, userId);
            return tx.teamInvite.deleteMany({ where: { id: req.params.inviteId as string, teamId, usedAt: null } });
        }).catch(refused);
        if (count === 0) throw new HttpError(404, 'No unused invite with this id');
        return { success: true };
    }));

    router.put('/:teamId/members/:userId', handle(async req => {
        const inside = await enterTeam(req, true);
        const { role } = parse(TeamRoleSchema, req.body);
        const found = await prismaClient.$transaction(tx => changeTeamRole(tx, inside.teamId, req.params.userId as string, role, inside.userId)).catch(refused);
        if (!found) throw new HttpError(404, 'This person is not in the team any more');
        return loadTeam({ ...inside, role: (await teamRole(prismaClient, inside.userId, inside.teamId)) ?? 'MEMBER' });
    }));

    /** Everyone may leave. Only an admin may take out somebody else. `deleteTeam=true` when they are alone and know what that means. */
    router.delete('/:teamId/members/:userId', handle(async req => {
        const who = req.params.userId as string;
        const { teamId, userId } = await enterTeam(req, who !== userIdOf(req));
        const left = await takeOutOfTeam(teamId, who, { by: userId, deleteTeam: req.query.deleteTeam === 'true' }).catch(refused);
        if (!left) throw new HttpError(404, 'This person is not in the team any more');
        // Open boards close by themselves: after something happens there, the drawing server looks within a minute who may stay
        for (const roomId of left.roomIds) void removeFromCall(roomId, who);
        for (const id of left.reminderIds) syncRemindersLater(id);
        return { teamDeleted: left.teamDeleted };
    }));

    router.use('/:teamId/candidates', createCandidatesRouter());

    return router;
}
