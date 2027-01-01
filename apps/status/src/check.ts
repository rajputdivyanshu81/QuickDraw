import { addressesOf, PARTS, type Env, type PartId } from './parts.ts';

const TIMEOUT_MS = 10_000;

export type Results = Record<PartId, boolean>;

async function answers(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': 'QuickDraw-Status/1.0', 'cache-control': 'no-cache' },
    });
    // Not read, but closed: only a few connections may be open at once
    await res.body?.cancel();
    return res.ok;
  } catch {
    return false;
  }
}

export async function checkAll(env: Env): Promise<Results> {
  const urls = addressesOf(env);
  const found = await Promise.all(PARTS.map(async ({ id }) => [id, await answers(urls[id])] as const));
  return Object.fromEntries(found) as Results;
}
