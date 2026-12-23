import type { Metadata } from "next";
import { AIHelp } from "@/components/AIHelp";
import { Geist, Geist_Mono, Inter, Shantell_Sans } from "next/font/google";
import "./globals.css";
import { ClerkProvider } from '@clerk/nextjs'
import { PageAnalytics } from '@/components/PageAnalytics';

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const shantell = Shantell_Sans({
  variable: "--font-shantell",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "QuickDraw: a shared whiteboard, ready for system design interviews",
  description: "Sketch anything together on a free shared whiteboard with voice, chat and notes. Practise HLD and LLD, or interview candidates live.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
      <html lang="en" suppressHydrationWarning>
        <body
          className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} ${shantell.variable} antialiased`}
        >
          <AIHelp />
          {children}
          <PageAnalytics />
        </body>
      </html>
    </ClerkProvider>
  );
}
