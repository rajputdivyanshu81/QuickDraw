import { SignIn, SignUp } from "@clerk/nextjs";
import "@/app/landing.css";
import { InterviewsHeader } from "./interview/InterviewsHeader";

export function AuthPage({ isSignin }: { isSignin: boolean }) {
    return (
        <div className="qd flex flex-col">
            <InterviewsHeader />
            <main className="flex flex-1 items-center justify-center px-4 py-10">
                {isSignin
                    ? <SignIn routing="path" path="/signin" fallbackRedirectUrl="/" />
                    : <SignUp routing="path" path="/signup" fallbackRedirectUrl="/" />}
            </main>
        </div>
    );
}
