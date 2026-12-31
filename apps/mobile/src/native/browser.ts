import { isNative } from "./platform";
import { native } from "./plugin";

/** Open a page in the browser of the user, where the extension shows the note */
export function openAddress(address: string): void {
  // The addresses come from the notes: only pages, emails and phone numbers may leave the app
  if (!/^(https?:\/\/|mailto:|tel:)/i.test(address)) return;
  if (isNative) void native.openAddress({ url: address });
  else window.open(address, "_blank", "noopener");
}
