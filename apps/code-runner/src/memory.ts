import { readFileSync } from 'node:fs';

const numberOf = (text: string, name: string) => Number(new RegExp(`^${name}:?\\s+(\\d+)`, 'm').exec(text)?.[1] ?? 0);

/** Where the kernel counts memory: of this container in new and old systems, or else of the whole machine. */
const PLACES: { file: string; names: string[]; unit: number }[] = [
    { file: '/sys/fs/cgroup/memory.stat', names: ['anon', 'shmem', 'kernel'], unit: 1 },
    { file: '/sys/fs/cgroup/memory/memory.stat', names: ['total_rss', 'total_shmem'], unit: 1 },
    { file: '/proc/meminfo', names: ['AnonPages', 'Shmem', 'SUnreclaim', 'PageTables', 'KernelStack'], unit: 1024 }
];

let place: (typeof PLACES)[number] | undefined;

/** Bytes that are in use. Files that the kernel merely keeps for later are left out, because it gives those back. */
export function usedMemory(): number {
    place ??= PLACES.find(({ file, names }) => {
        try {
            return numberOf(readFileSync(file, 'utf8'), names[0]!) > 0;
        } catch {
            return false;
        }
    });
    if (!place) throw new Error('Cannot see how much memory is used');
    const text = readFileSync(place.file, 'utf8');
    return place.names.reduce((sum, name) => sum + numberOf(text, name), 0) * place.unit;
}
