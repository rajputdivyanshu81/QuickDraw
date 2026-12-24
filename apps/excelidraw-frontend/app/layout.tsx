import type { Metadata } from "next";
import { Archivo, Geist, Geist_Mono, Inter, Martian_Mono, Shantell_Sans } from "next/font/google";
import "./globals.css";
import { ClerkProvider } from '@clerk/nextjs'
import { ThemeProvider } from 'next-themes';
import { PageAnalytics } from '@/components/PageAnalytics';
import { WakeBackends } from '@/components/WakeBackends';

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

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

const martian = Martian_Mono({
  variable: "--font-martian",
  subsets: ["latin"],
});

/** Clerk's forms and menus in the colours of the theme. */
const CLERK_LOOK = {
  variables: {
    colorPrimary: "var(--vermilion)",
    colorPrimaryForeground: "var(--on-accent)",
    colorBackground: "var(--card)",
    colorForeground: "var(--paper)",
    colorMutedForeground: "var(--muted)",
    colorNeutral: "var(--paper)",
    colorInput: "var(--field)",
    colorInputForeground: "var(--paper)",
    colorRing: "var(--marigold)",
    colorDanger: "var(--warn)",
    borderRadius: "0",
    fontFamily: "var(--font-archivo), system-ui, sans-serif",
  },
  elements: {
    cardBox: { border: "1px solid var(--line)", boxShadow: "none" },
    footerActionLink: { color: "var(--ink-red)" },
  },
};

export const metadata: Metadata = {
  title: "QuickDraw: Draw anything. Defend everything.",
  description: "Sketch anything together on a free shared whiteboard with video calls, chat and notes. Practise HLD, LLD and DSA, run your code, or interview candidates live.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider appearance={CLERK_LOOK}>
      <html lang="en" suppressHydrationWarning>
        <body
          className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} ${shantell.variable} ${archivo.variable} ${martian.variable} antialiased`}
        >
          <ThemeProvider attribute="data-theme" defaultTheme="dark" enableSystem={false} enableColorScheme={false}>
            {children}
          </ThemeProvider>
          <WakeBackends />
          <PageAnalytics />
        </body>
      </html>
    </ClerkProvider>
  );
}
