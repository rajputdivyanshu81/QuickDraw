/** Unsaved work kept in this browser until the server has it. */
export interface Draft<T> {
    read(): T | null;
    write(value: T): void;
    clear(): void;
}

/** Storage can be full or blocked. The page must keep working, so failures count as "no draft". */
export function createDraft<T>(
    getStorage: () => Pick<Storage, "getItem" | "setItem" | "removeItem">,
    key: string,
    isValid: (value: unknown) => value is T
): Draft<T> {
    return {
        read() {
            try {
                const value: unknown = JSON.parse(getStorage().getItem(key) ?? "null");
                return isValid(value) ? value : null;
            } catch {
                return null;
            }
        },
        write(value) {
            try { getStorage().setItem(key, JSON.stringify(value)); } catch { /* see above */ }
        },
        clear() {
            try { getStorage().removeItem(key); } catch { /* see above */ }
        },
    };
}
