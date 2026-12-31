import { notify } from "./notify";
import { t } from "./texts";

/** Words for the codes of the API: see API.md, "Error codes". 0 means that no answer arrived */
export function describeError(code: number): { title: string; text: string } {
  switch (code) {
    case 0: case 401: return { title: t("error.network"), text: t("error.networkText") };
    case 402: case 404: case 405: return { title: t("sync.expired"), text: t("sync.expiredText") };
    case 403: case 410: case 411: return { title: t("error.credentials"), text: "" };
    case 412: case 413: case 415: return { title: t("error.code"), text: t("error.codeText") };
    case 420: case 429: case 452: return { title: t("error.tooMany"), text: t("error.tooManyText") };
    case 414: case 443: return { title: t("error.exists"), text: "" };
    case 440: case 441: case 442: case 445: return { title: t("error.savaccount"), text: t("error.savaccountText") };
    default: return { title: t("error.generic"), text: t("error.genericText", { code }) };
  }
}

export function showApiError(code: number): void {
  const { title, text } = describeError(code);
  notify(title, text, "danger");
}
