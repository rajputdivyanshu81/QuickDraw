"use client";

// Stands in for @clerk/nextjs in the copy of the site that the tests build. See ../README.md
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { COOKIE, idFromCookies, isPerson, personOf, tokenOf } from "./person.mjs";

const read = () => idFromCookies(document.cookie);
const nothingChanges = () => () => {};
/** undefined on the server and for the first picture of the page, as with the real one. */
const useId = () => useSyncExternalStore<string | null | undefined>(nothingChanges, read, () => undefined);

/** Always the same function: the room connects again when it changes. */
const getToken = async () => {
    const id = read();
    return id && tokenOf(id);
};

const users = new Map<string, object>();
function userOf(id: string) {
    if (!users.has(id)) {
        const { email, ...names } = personOf(id);
        users.set(id, { ...names, username: null, primaryEmailAddress: { emailAddress: email } });
    }
    return users.get(id);
}

export function useAuth() {
    const id = useId();
    return { isLoaded: id !== undefined, isSignedIn: id === undefined ? undefined : !!id, userId: id, getToken };
}

export function useUser() {
    const id = useId();
    return { isLoaded: id !== undefined, isSignedIn: !!id, user: id ? userOf(id) : id };
}

const signOut = async ({ redirectUrl = "/" } = {}) => {
    document.cookie = `${COOKIE}=; path=/; max-age=0`;
    window.location.assign(redirectUrl);
};
export const useClerk = () => ({ signOut });

export const ClerkProvider = ({ children }: { children: ReactNode }) => children;
export const SignedIn = ({ children }: { children: ReactNode }) => (useId() ? children : null);
export const SignedOut = ({ children }: { children: ReactNode }) => (useId() === null ? children : null);
export const UserButton = () => null;

/** Where Clerk shows its form. Afterwards it goes to the page in the address, as Clerk does. */
export function SignIn({ fallbackRedirectUrl = "/" }: { fallbackRedirectUrl?: string }) {
    const [id, setId] = useState("");
    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                if (!isPerson(id)) return;
                document.cookie = `${COOKIE}=${id}; path=/`;
                const next = new URL(new URLSearchParams(window.location.search).get("redirect_url") ?? fallbackRedirectUrl, window.location.origin);
                if (next.origin === window.location.origin) window.location.assign(next);
            }}
        >
            <label>Person of the tests <input value={id} onChange={(e) => setId(e.target.value)} /></label>
            <button type="submit">Continue</button>
        </form>
    );
}
export const SignUp = SignIn;
