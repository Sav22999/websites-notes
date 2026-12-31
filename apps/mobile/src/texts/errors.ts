import { text } from ".";

/** What to say about an answer of the API: title and what the user can do */
export function describeError(code: number): { title: string; help?: string } {
  switch (code) {
    case 401: case 499: case 503: return { title: text("error.network"), help: text("error.networkText") };
    case 400: return { title: text("error.data") };
    case 403: case 410: return { title: text("error.credentials") };
    case 411: return { title: text("error.notVerified"), help: text("error.notVerifiedText") };
    case 412: case 415: return { title: text("error.codeExpired"), help: text("error.codeExpiredText") };
    case 413: return { title: text("error.code") };
    case 414: return { title: text("error.exists") };
    case 420: case 429: return { title: text("error.tooMany"), help: text("error.tooManyText") };
    case 440: return { title: text("error.savaccountOff") };
    case 441: case 442: return { title: text("error.savaccount"), help: text("error.savaccountText") };
    case 443: return { title: text("error.savaccountLinked") };
    case 452: return { title: text("error.alreadyAsked"), help: text("error.alreadyAskedText") };
    default: return { title: text("error.other", { code }) };
  }
}
