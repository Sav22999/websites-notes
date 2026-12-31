/** The other windows call the engine of the main one as if it were theirs. */
import type { Platform } from "../platform";
import type { Service, SharedState } from "./service";

/** The only methods another window can ask for: nothing about the account */
const METHODS = [
  "getState", "getNote", "createNote", "updateNote", "findNotesAt", "removeEmptyNote", "removeNotes", "setArchived", "changePlace", "getLabels", "getSharedSettings",
  "getRecentNotes", "getFreeSpace", "loadScreenshot", "attachImage", "detachScreenshot", "openNoteWindow", "showNote", "showMain", "getSticky", "openSticky", "updateSticky",
  "reduceSticky", "closeSticky", "changeSettings",
] as const satisfies readonly (keyof Service)[];
export type NotesService = Pick<Service, (typeof METHODS)[number]>;

interface Call { id: string; from: string; method: string; args: unknown[] }
interface Answer { id: string; result?: unknown; error?: string }

export async function serveWindows(platform: Platform, service: Service): Promise<void> {
  await platform.listen<Call>("engine-call", async ({ id, from, method, args }) => {
    const answer: Answer = { id };
    try {
      if (!(METHODS as readonly string[]).includes(method)) throw new Error(`Not allowed: ${method}`);
      answer.result = await (service[method as keyof Service] as (...args: unknown[]) => unknown).apply(service, args);
    } catch (error) {
      answer.error = error instanceof Error ? error.message : String(error);
    }
    await platform.emit(from, "engine-answer", answer);
  });
}

export async function connectToEngine(platform: Platform, onState: (state: Partial<SharedState>) => void): Promise<NotesService> {
  const waiting = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  let last = 0;
  await platform.listen<Answer>("engine-answer", ({ id, result, error }) => {
    const call = waiting.get(id);
    waiting.delete(id);
    if (error === undefined) call?.resolve(result);
    else call?.reject(new Error(error));
  });
  await platform.listen<Partial<SharedState>>("engine-state", onState);
  const call = (method: string, args: unknown[]) => new Promise((resolve, reject) => {
    // With the name of the window: the answer to another one can never be taken for its own
    const id = `${platform.label}:${++last}`;
    waiting.set(id, { resolve, reject });
    void platform.emit("main", "engine-call", { id, from: platform.label, method, args } satisfies Call);
  });
  return Object.fromEntries(METHODS.map((method) => [method, (...args: unknown[]) => call(method, args)])) as unknown as NotesService;
}
