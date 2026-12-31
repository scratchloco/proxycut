/** A deck in the list of recent decks. */
export interface DeckSummary {
  id: string;
  name: string;
  /** Copies to print. Null if the deck cannot be read. */
  copies: number | null;
  updatedAt: string;
  isList: boolean;
}

/** Another device changed a deck between reading it and saving it. */
export class ChangedElsewhereError extends Error {
  override name = "ChangedElsewhereError";
}

/** Where saved things live. Kept this small so that an online store could take its place. */
export interface Tables {
  /** Decks are in an account, which can be out of reach and can change on another device. */
  online: boolean;
  /** Lists the decks without reading each one, where that is possible. */
  list?(): Promise<DeckSummary[]>;
  get(table: TableName, key: string): Promise<unknown>;
  all(table: TableName): Promise<unknown[]>;
  keys(table: TableName): Promise<string[]>;
  put(table: TableName, key: string, value: unknown): Promise<void>;
  remove(table: TableName, key: string): Promise<void>;
  /** Runs one job at a time, across every tab, so that two tabs cannot undo each other's work. */
  alone<T>(job: () => Promise<T>): Promise<T>;
}

export type TableName = "decks" | "pictures" | "settings" | "upscaled";

const TABLES: readonly TableName[] = ["decks", "pictures", "settings", "upscaled"];
/** The app's first name. It stays, because a new name would hide every deck already saved in a browser. */
const DATABASE = "proxymoxy";

/** The browser's own storage. */
export function browserTables(): Tables {
  let asked = false;
  let opening: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    opening ??= openDatabase(() => (opening = null)).catch((problem: unknown) => {
      // A later try may work, so a failure is not remembered.
      opening = null;
      throw problem;
    });
    return opening;
  };

  async function run<T>(table: TableName, mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const transaction = (await open()).transaction(table, mode);
    const request = act(transaction.objectStore(table));
    return new Promise((resolve, reject) => {
      // Waiting for the whole transaction means a full disk is reported and never missed.
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error("The browser stopped saving"));
    });
  }

  return {
    online: false,
    get: (table, key) => run<unknown>(table, "readonly", (store) => store.get(key)),
    all: (table) => run<unknown[]>(table, "readonly", (store) => store.getAll()),
    keys: async (table) => (await run(table, "readonly", (store) => store.getAllKeys())).map(String),
    put: async (table, key, value) => {
      if (!asked) {
        asked = true;
        // Some browsers then never clear this site on their own. Saving works either way.
        navigator.storage.persist().catch(console.error);
      }
      await run(table, "readwrite", (store) => store.put(value, key));
    },
    remove: (table, key) => run(table, "readwrite", (store) => store.delete(key)),
    alone: (job) => navigator.locks.request("proxymoxy-save", job),
  };
}

function openDatabase(onClosed: () => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 2);
    request.onupgradeneeded = () => {
      // Someone who used an earlier version already has some of the tables.
      const { result } = request;
      for (const table of TABLES) if (!result.objectStoreNames.contains(table)) result.createObjectStore(table);
    };
    request.onerror = () => reject(request.error ?? new Error("The browser's storage did not open"));
    request.onsuccess = () => {
      const database = request.result;
      database.onclose = onClosed;
      database.onversionchange = () => {
        database.close();
        onClosed();
      };
      resolve(database);
    };
  });
}
