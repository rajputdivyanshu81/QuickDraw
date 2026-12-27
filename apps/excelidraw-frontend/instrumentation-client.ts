// Next runs this file in the browser before the page. Without the setting, the build leaves all of it out.
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
    void import('./lib/error-reports').then(({ reportErrors }) => reportErrors(dsn));
}
