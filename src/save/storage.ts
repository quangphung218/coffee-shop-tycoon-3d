/** Subset of the Web Storage API used by saves and settings; injectable for tests. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  /** Number of keys, and the key at an index (Web Storage); the save list finds each line's key this way. */
  readonly length: number;
  key(index: number): string | null;
}

/** Stores whose data is gone once the tab closes (the in-memory fallback of a browser that blocks storage). */
const volatileStores = new WeakSet<StorageLike>();

/**
 * In-memory store. Tests use it as a stand-in for localStorage (persistent by
 * default); `persistent: false` marks it as the fallback of a browser that
 * blocks storage, so saves into it are not reported as kept.
 */
export function createMemoryStorage(options: { persistent?: boolean } = {}): StorageLike {
  const data = new Map<string, string>();
  const store: StorageLike = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, String(value));
    },
    removeItem: (key) => {
      data.delete(key);
    },
    get length() {
      return data.size;
    },
    key: (index) => [...data.keys()][index] ?? null,
  };
  if (options.persistent === false) volatileStores.add(store);
  return store;
}

let fallback: StorageLike | null = null;

/**
 * Browser localStorage, or an in-memory store when it is unavailable (storage
 * blocked, some private or embedded contexts); isPersistentStorage tells them apart.
 */
export function defaultStorage(): StorageLike {
  try {
    const ls = (globalThis as { localStorage?: StorageLike }).localStorage;
    if (ls) return ls;
  } catch {
    // Accessing localStorage can throw when storage is disabled.
  }
  fallback ??= createMemoryStorage({ persistent: false });
  return fallback;
}

/** Whether what is written to `storage` is still there after the tab closes (false for the in-memory fallback). */
export function isPersistentStorage(storage: StorageLike = defaultStorage()): boolean {
  return !volatileStores.has(storage);
}
