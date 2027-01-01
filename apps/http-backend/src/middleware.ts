import { NextFunction, Request, Response } from 'express';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { prismaClient } from '@repo/db/client';
import { loginLeewayMs, loginSites } from '@repo/db/login';
import { AccountDeletedError, syncUser } from '@repo/db/user-sync';
import { userIdOf } from './http.js';
import { limitOf } from './shared.js';

interface CustomRequest extends Request {
    userId?: string;
}

const nameOf = (id: string) => createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY }).users.getUser(id);

let perPerson: ReturnType<typeof limitOf> | undefined;
/**
 * Counts every request of a person, whatever the route (ADR 055). Routes that cost more have a smaller limit of their own.
 * Made with the first request, because the address of Redis is not read yet while the files load.
 */
async function isTooMuch(req: Request, res: Response): Promise<boolean> {
    perPerson ??= limitOf('person', {
        windowMs: 60_000,
        limit: 1_000,
        keyGenerator: userIdOf,
        standardHeaders: false,
        validate: { creationStack: false },
        message: { message: 'Too many requests. Wait a minute and try again.' }
    });
    let goesOn = false;
    await perPerson(req, res, () => { goesOn = true; });
    return !goesOn;
}

async function checkLogin(req: CustomRequest, res: Response, next: NextFunction, deletedToo: boolean) {
    const token = req.headers["authorization"] ?? "";
    let jwt: string = "";

    if (!process.env.CLERK_SECRET_KEY) {
        console.error("CRITICAL ERROR: CLERK_SECRET_KEY is missing in http-backend environment variables!");
        res.status(500).json({ message: "Internal Server Error: Missing Auth Config" });
        return;
    }

    let user: { id: string; email: string; name: string | null };
    try {

        // Remove 'Bearer ' prefix if present
        jwt = token.startsWith("Bearer ") ? token.split(" ")[1] ?? token : token;

        const decoded = await verifyToken(jwt, {
            secretKey: process.env.CLERK_SECRET_KEY,
            clockSkewInMs: loginLeewayMs(),
            authorizedParties: loginSites(),
        });

        if (!decoded || !decoded.sub) {
            console.error("Auth failed: the login has no user id"); // not the login itself, which has their name and email
            res.status(403).json({
                message: "Unauthorized"
            });
            return;
        }

        const email = (decoded as any).email || (decoded as any).email_address || `${decoded.sub}@clerk.com`;
        const name = (decoded as any).name || (decoded as any).first_name || null;

        user = { id: decoded.sub, email, name };
    } catch (err: any) {
        // Why, and not the message: whoever checks a login may repeat it there
        console.error("Auth error details:", err?.reason ?? err?.name);
        res.status(403).json({
            message: "Unauthorized"
        });
        return;
    }

    // After the check, so that nobody can use up the requests of somebody else, and before the database
    req.userId = user.id;
    if (await isTooMuch(req, res)) return;

    // Kept apart from the login check: a database that is slow to wake is not a bad login.
    try {
        await syncUser(prismaClient, user, nameOf);
    } catch (e) {
        if (e instanceof AccountDeletedError) {
            if (!deletedToo) {
                res.status(410).json({ message: "This account was deleted. If you can still sign in, open Settings to finish the deletion." });
                return;
            }
            next();
            return;
        }
        console.error("Could not save the signed-in user:", e);
        res.status(503).json({ message: "QuickDraw is starting up. Try again in a moment." });
        return;
    }
    next();
}

export const middleware = (req: CustomRequest, res: Response, next: NextFunction) => checkLogin(req, res, next, false);
/** Lets someone in whose data is deleted, but whose login is not yet, so that they can finish it. */
export const middlewareForDeletion = (req: CustomRequest, res: Response, next: NextFunction) => checkLogin(req, res, next, true);
