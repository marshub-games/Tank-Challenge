type Store = {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
};
const memory = new Map<string, string>();
let engineStorage: Store | undefined;
export function installStorage(store: Store): void { engineStorage = store; }
function api(): any { const g = globalThis as any; return g.TTMinis?.game ?? g.tt ?? g.wx; }
export const storage: Store = {
    getItem(key) { if (memory.has(key))
        return memory.get(key)!; try {
        const platform = api();
        const value = platform?.getStorageSync ? platform.getStorageSync(key) : engineStorage?.getItem(key);
        return value == null || value === '' ? null : String(value);
    }
    catch {
        return null;
    } },
    setItem(key, value) { memory.set(key, value); try {
        const platform = api();
        if (platform?.setStorageSync)
            platform.setStorageSync(key, value);
        else
            engineStorage?.setItem(key, value);
    }
    catch (error) {
        console.warn('Progress storage unavailable; retained in memory.', error);
    } }
};
