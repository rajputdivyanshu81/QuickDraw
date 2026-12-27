// Stands in for @clerk/nextjs/server in the copy of the site that the tests build. See ../README.md
import { idFromCookies } from "./person.mjs";

type Handler = (auth: { protect(): Promise<void> }, request: Request) => Promise<unknown>;

class NotLoggedIn extends Error {}

export const createRouteMatcher = (routes: string[]) => {
    const all = routes.map((route) => new RegExp(`^${route}$`));
    return (request: Request) => all.some((route) => route.test(new URL(request.url).pathname));
};

export const clerkMiddleware = (handler: Handler) => async (request: Request) => {
    const protect = async () => {
        if (!idFromCookies(request.headers.get("cookie"))) throw new NotLoggedIn();
    };
    try {
        await handler({ protect }, request);
    } catch (e) {
        if (!(e instanceof NotLoggedIn)) throw e;
        const signIn = new URL("/signin", request.url);
        signIn.searchParams.set("redirect_url", request.url);
        return new Response(null, { status: 307, headers: { location: signIn.href } });
    }
};
