import type { Metadata, Viewport } from "next";
import { Archivo, Martian_Mono, Shantell_Sans } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { SearchProvider } from "@/components/Search";
import { SITE_URL } from "@/lib/links";
import "./globals.css";
import "./site.css";

const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });
const martian = Martian_Mono({ variable: "--font-martian", subsets: ["latin"] });
const shantell = Shantell_Sans({ variable: "--font-shantell", subsets: ["latin"] });

const TITLE = "QuickDraw docs";
const DESCRIPTION = "How to use QuickDraw: the shared whiteboard, video calls, interviews and practice. How to run it yourself, with the API and the WebSocket events.";

export const metadata: Metadata = {
    metadataBase: new URL(SITE_URL),
    title: { default: TITLE, template: "%s | QuickDraw docs" },
    description: DESCRIPTION,
    openGraph: {
        type: "website", siteName: TITLE, title: TITLE, description: DESCRIPTION,
        images: [{ url: "/images/landing.png", width: 2160, height: 1215, alt: "The QuickDraw home page" }],
    },
    twitter: { card: "summary_large_image", creator: "@DivyanshuRaj81" },
};

export const viewport: Viewport = {
    themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#0e2a2f" }, { color: "#0e2a2f" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" suppressHydrationWarning>
            <body className={`${archivo.variable} ${martian.variable} ${shantell.variable} antialiased`}>
                {/* The same start as on the main site */}
                <ThemeProvider attribute="data-theme" defaultTheme="dark" enableSystem={false} enableColorScheme={false}>
                    <SearchProvider>{children}</SearchProvider>
                </ThemeProvider>
            </body>
        </html>
    );
}
