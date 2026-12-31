import type { SharedState } from "./engine/service";
import { formatNoteDate } from "@notefox/ui";
import { t } from "./texts";

export type SyncAction = "retry" | "sign-in" | "versions" | null;
export interface SyncView { kind: "info" | "success" | "warning" | "danger"; icon: string; title: string; text: string; action: SyncAction; actionLabel: string }

export function timeAgo(date: string | null, now = Date.now()): string {
  if (!date) return t("sync.never");
  const minutes = Math.floor((now - new Date(date).getTime()) / 60_000);
  if (minutes < 1) return t("sync.justNow");
  return minutes < 60 ? t("sync.minutes", { count: minutes }) : formatNoteDate(date);
}

/** What the user has to know about the synchronisation, in the words of the shared list */
export function describeSync({ account, sync, conflicts, saveError }: SharedState, isOnline = navigator.onLine, now = Date.now()): SyncView {
  const view = (kind: SyncView["kind"], icon: string, title: string, text: string, action: SyncAction = null, actionLabel = ""): SyncView => ({ kind, icon, title, text, action, actionLabel });
  const count = sync.pending;
  if (saveError) return view("danger", "warning", t("sync.saveError"), t("sync.saveErrorText"));
  if (!account) return view("info", "laptop", t("sync.local"), t("sync.localText"), "sign-in", t("sync.signIn"));
  switch (sync.status) {
    case "syncing": return view("info", "sync", t("sync.syncing"), count ? t("sync.syncingText", { count }) : t("sync.receiving"));
    case "needs-login": return view("danger", "login", t("sync.expired"), t("sync.expiredText"), "sign-in", t("sync.signIn"));
    case "offline": return isOnline
      ? view("warning", "sync-error", t("sync.unreachable"), t("sync.unreachableText"), "retry", t("sync.retry"))
      : view("info", "offline", t("sync.offline"), count ? t("sync.offlinePending", { count }) : t("sync.offlineText"));
    case "waiting": return view("warning", "sync-error", t("sync.waiting"), t("sync.waitingText"), "retry", t("sync.retry"));
    case "too-large": return view("danger", "sync-error", t("sync.tooLarge"), t("sync.tooLargeText"), "retry", t("sync.retry"));
    case "failed": return view("warning", "sync-error", t("sync.failed"), t("sync.failedText", { code: sync.code ?? "-" }), "retry", t("sync.retry"));
  }
  if (conflicts) return view("info", "info", t("sync.conflicts", { count: conflicts }), t("sync.conflictsText"), "versions", t("sync.see"));
  if (sync.status === "idle") return view("info", "sync", t("sync.never"), count ? t("sync.pending", { count }) : "", "retry", t("sync.now"));
  if (count) return view("info", "sync", t("sync.pending", { count }), t("sync.pendingText"));
  return view("success", "sync", t("sync.synced"), timeAgo(sync.lastSync, now));
}
