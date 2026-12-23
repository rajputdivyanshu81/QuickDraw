import type { Metadata } from "next";
import { Archivo, Geist, Geist_Mono, Inter, Martian_Mono, Shantell_Sans } from "next/font/google";
import "./globals.css";
import { ClerkProvider } from '@clerk/nextjs'
import { ThemeProvider } from 'next-themes';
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
    colorBackground: "var(--board)",
    colorForeground: "var(--paper)",
    colorMuted: "var(--board-raised)",
    colorMutedForeground: "var(--muted)",
    colorNeutral: "var(--paper)",
    colorInput: "var(--board-raised)",
    colorInputForeground: "var(--paper)",
    colorBorder: "var(--line)",
    colorRing: "var(--marigold)",
    colorDanger: "var(--warn)",
    borderRadius: "0",
    fontFamily: "var(--font-archivo), system-ui, sans-serif",
  },
};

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
    <ClerkProvider appearance={CLERK_LOOK}>
      <html lang="en" suppressHydrationWarning>
        <body
          className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} ${shantell.variable} ${archivo.variable} ${martian.variable} antialiased`}
        >
          <ThemeProvider attribute="data-theme" defaultTheme="dark" enableSystem={false} enableColorScheme={false}>
            {children}
          </ThemeProvider>
          <PageAnalytics />
        </body>
      </html>
    </ClerkProvider>
  );
}
