import type { Reporter } from '@repo/monitoring/errors';

const PAGES = ['boards', 'canvas', 'interviews', 'invite', 'problems', 'settings', 'signin', 'signup'];
/** Never the address itself: it can hold the name of a board or an invitation. */
const pageOf = (path: string) => {
    const first = path.split('/')[1] ?? '';
    return first === '' ? 'home' : PAGES.includes(first) ? first : 'other';
};

/** A broken page fails again and again, and one person must not use up the reports of a month. */
const PER_HOUR = 5;

/** Reports errors that nothing caught. What does the work is only loaded when the first one happens. */
export function reportErrors(dsn: string): () => void {
    let loading: Promise<[Reporter | null, typeof import('@repo/common/clean')]> | undefined;
    const load = () => loading ??= Promise.all([
        import('@repo/monitoring/errors').then(({ createReporter }) => createReporter(dsn, {
            platform: 'javascript', perHour: PER_HOUR,
            environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
            release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA
        })),
        import('@repo/common/clean')
    ]);

    async function report(error: unknown) {
        // Without an error there is nothing to find it with. That is how the browser hides errors of other sites.
        if (!(error instanceof Error)) return;
        const page = pageOf(location.pathname);
        const [reporter, { cleanLog }] = await load();
        const log = cleanLog([error]);
        const { frames } = log.error!;
        // From an extension of the browser
        if (frames.length && frames.every(f => f.file === 'elsewhere')) return;
        reporter?.send(log, { service: 'quickdraw-site', page });
    }
    const later = (error: unknown) => void report(error).catch(() => { loading = undefined; });
    const onError = (e: ErrorEvent) => later(e.error);
    const onRejection = (e: PromiseRejectionEvent) => later(e.reason);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
        window.removeEventListener('error', onError);
        window.removeEventListener('unhandledrejection', onRejection);
    };
}
