import type { Metadata } from "next";
import { AuthPage } from "@/components/AuthPage";

export const metadata: Metadata = { title: "Sign up | QuickDraw" };

export default function Signup() {
  return <AuthPage isSignin={false} />;
}
