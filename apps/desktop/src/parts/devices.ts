import type { AccountSession } from "@notefox/core";
import { ref, shallowRef } from "vue";
import type { Service } from "../engine/service";
import { showApiError } from "../errors";

/** The sign-ins of the account, with the ones that can be taken away */
export function useDevices(engine: Service) {
  const list = shallowRef<AccountSession[]>([]);
  const failed = ref(false);
  const busy = ref<string>();
  const asking = ref<string | null>(null);

  async function load() {
    const sessions = await engine.account.listSessions();
    failed.value = sessions === null;
    if (sessions) list.value = sessions;
  }
  async function disconnect() {
    const target = asking.value;
    asking.value = null;
    if (!target) return;
    busy.value = target;
    const targets = target === "others" ? list.value.filter((session) => !session.current).map(({ id }) => id) : [target];
    for (const id of targets) {
      const answer = await engine.account.revokeSession(id);
      if (!answer.ok) {
        showApiError(answer.code);
        break;
      }
    }
    await load();
    busy.value = undefined;
  }
  return { list, failed, busy, asking, load, disconnect };
}
