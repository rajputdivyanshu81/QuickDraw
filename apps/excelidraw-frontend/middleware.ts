import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// /invite is public so the page can save the token from the link before sign-in.
// It shows nothing about the interview, and accepting still needs a login.
// A board is public for the same reason: RoomCanvas saves the key and sends whoever is not logged in to sign-in.
const isPublicRoute = createRouteMatcher(['/signin(.*)', '/signup(.*)', '/', '/invite', '/invite/team', '/canvas/(.*)']);

export default clerkMiddleware(async (auth, request) => {
    if (!isPublicRoute(request)) {
        await auth.protect();
    }
});

export const config = {
    matcher: [
        // Skip Next.js internals and all static files, unless found in search params
        '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|mp3|ttf|woff2?|ico|csv|docx?|xlsx?|zip|muslp))[^?].*)',
        // Always run for API routes
        '/(api|trpc)(.*)',
    ],
};
