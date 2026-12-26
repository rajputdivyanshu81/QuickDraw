import { defineConfig } from '@playwright/test';

const isCI = !!process.env.CI;

export default defineConfig({
    testDir: './tests',
    globalSetup: './stack/global-setup.ts',
    // Two or three browsers are open in most tests already
    workers: 1,
    // A test that only works the second time shows a real problem
    retries: 0,
    forbidOnly: isCI,
    timeout: 60_000,
    // Shorter than the 15 seconds after which a room asks the server again by itself. That would hide a lost message.
    expect: { timeout: 10_000 },
    reporter: isCI ? [['list'], ['html', { open: 'never' }], ['github']] : [['list']],
    use: {
        // Without a browser of its own Playwright takes the Chrome that is installed: E2E_BROWSER=chrome
        channel: process.env.E2E_BROWSER || undefined,
        viewport: { width: 1280, height: 800 },
        actionTimeout: 10_000,
        contextOptions: { reducedMotion: 'reduce' },
        launchOptions: {
            // Nothing outside this computer is reached, also not by mistake
            args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1']
        },
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure'
    }
});
