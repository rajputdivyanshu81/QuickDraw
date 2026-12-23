import type { Metadata } from "next";
import { AuthPage } from "@/components/AuthPage";

export const metadata: Metadata = { title: "Log in | QuickDraw" };

export default function Signin() {
  return <AuthPage isSignin={true} />;
}
