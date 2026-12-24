export function LogoMark({ size = 28 }: { size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 26 26" fill="none" aria-hidden="true">
            <path d="M7 18 Q13 6 19 13 Q13 19 7 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <circle cx="19" cy="9" r="2.5" fill="var(--vermilion)" />
        </svg>
    );
}

export function Logo() {
    return <><LogoMark /> QuickDraw <span>docs</span></>;
}
