import type { SignInResult } from "@notefox/core";

type Listener = (result: SignInResult) => void;
let listener: Listener | null = null;

/** The browser comes back to the app while the window of the sign-in is open. The session never leaves this window */
export function onSavAccountResult(handler: Listener): () => void {
  listener = handler;
  return () => { if (listener === handler) listener = null; };
}
export const reportSavAccountResult = (result: SignInResult) => listener?.(result);
