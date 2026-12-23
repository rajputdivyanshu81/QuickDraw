import Link from "next/link";
import { SignIn, SignUp } from "@clerk/nextjs";
import "@/app/landing.css";
import { Logo } from "./landing/Logo";
import { ThemeToggle } from "./ThemeToggle";

/** Not inside .qd: the page styles there would also change Clerk's form. */
export function AuthPage({ isSignin }: { isSignin: boolean }) {
    // Holds the form's place, because Clerk loads it after the page
    const loading = (
        <p role="status" className="grid h-[480px] w-[400px] max-w-full place-items-center border border-line bg-[var(--card)] text-muted">
            Loading the form…
        </p>
    );
    return (
        <div className="relative grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-[1fr_1.1fr] lg:grid-rows-1">
            <div className="flex flex-col justify-between gap-10 border-line px-6 py-5 lg:border-r lg:p-10">
                <Link href="/" className="qd-logo w-fit"><Logo /></Link>
                <div className="hidden lg:block">
                    <p className="text-[clamp(44px,4.2vw,76px)] font-[680] leading-none tracking-[-.03em] [font-stretch:122%]">
                        Grab a pen. <span className="block text-balance">The board is yours.</span>
                    </p>
                    <div className="qd-ticks qd-ticks-up mt-10" />
                </div>
                <p className="hidden text-muted lg:block">Only the people you invite can open an interview.</p>
            </div>
            <ThemeToggle className="qd-icon-btn absolute right-3 top-3 lg:right-8 lg:top-8" />
            <main className="grid justify-center px-5 pb-10 pt-4 lg:place-items-center lg:py-14">
                {isSignin
                    ? <SignIn routing="path" path="/signin" fallbackRedirectUrl="/" fallback={loading} />
                    : <SignUp routing="path" path="/signup" fallbackRedirectUrl="/" fallback={loading} />}
            </main>
        </div>
    );
}
