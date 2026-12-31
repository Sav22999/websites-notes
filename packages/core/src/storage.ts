/** Where a client keeps its data. Every platform passes its own implementation. */

export interface KeyValueStore {
  /** The keys that do not exist are missing from the answer */
  read(keys: string[]): Promise<Record<string, string>>;
  /** null removes the key. The changes of one call are all written, or none of them */
  write(changes: Record<string, string | null>): Promise<void>;
}

/** Keychain, Keystore or credential store of the system: never localStorage, never a plain file. */
export interface SecretStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** For the tests and the previews: nothing survives the end of the program */
export function createMemoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    async read(keys) {
      return Object.fromEntries(keys.filter((key) => data.has(key)).map((key) => [key, data.get(key)!]));
    },
    async write(changes) {
      for (const [key, value] of Object.entries(changes)) {
        if (value === null) data.delete(key);
        else data.set(key, value);
      }
    },
  };
}

export function createMemorySecrets(): SecretStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: async (key) => data.get(key) ?? null,
    set: async (key, value) => void data.set(key, value),
    remove: async (key) => void data.delete(key),
  };
}
