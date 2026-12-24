import { Footer } from "@/components/Footer";
import { InkOnView } from "@/components/InkOnView";
import { Navbar } from "@/components/Navbar";
import { Pages } from "@/components/Pages";
import { getMenu } from "@/lib/content";
import "./docs.css";

export default function DocsLayout({ children }: { children: React.ReactNode }) {
    const menu = getMenu();
    return (
        <div className="qd is-calm">
            <a href="#content" className="skip">Skip to the text</a>
            <Navbar menu={menu} />
            <div className="docs">
                <div className="docs-menu"><Pages menu={menu} /></div>
                {children}
            </div>
            <Footer />
            <InkOnView />
        </div>
    );
}
