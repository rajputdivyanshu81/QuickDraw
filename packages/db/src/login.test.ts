import { expect, it } from 'vitest';
import { loginLeewayMs, loginSites } from './login';

it.each([
    ['development', 10],
    ['production', 2],
    ['test', 2],
    ['Development', 2],
    ['', 2],
])('NODE_ENV "%s": %i minutes', (nodeEnv, minutes) => {
    expect(loginLeewayMs(nodeEnv)).toBe(minutes * 60_000);
});

it('is short when nobody set NODE_ENV', () => {
    const before = process.env.NODE_ENV;
    delete process.env.NODE_ENV;
    try {
        expect(loginLeewayMs()).toBe(120_000);
    } finally {
        process.env.NODE_ENV = before;
    }
});

it('takes logins from every site until some are named', () => {
    expect(loginSites(undefined)).toBeUndefined();
    expect(loginSites(' , ')).toBeUndefined();
    expect(loginSites(' https://a.example/, https://b.example ')).toEqual(['https://a.example', 'https://b.example']);
});
