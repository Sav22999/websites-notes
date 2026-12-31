/** Client of the Notefox API v2 (notefox-eu/api/v2/API.md). */

export const API_URL = "https://www.notefox.eu/api/v2";
export const API_MAX_BODY_SIZE = 2 * 1024 * 1024;
export const API_MAX_DATA_SIZE = Math.floor(1.5 * 1024 * 1024);

export const API_CODE = {
  ok: 200, noData: 201, databaseUnreachable: 401, payloadTooLarge: 407, conflict: 409, rateLimited: 429, keyUnavailable: 430,
  networkError: 499, internalError: 500, unavailable: 503,
} as const;

export interface HttpRequest { url: string; method: "GET" | "POST"; headers: Record<string, string>; body?: string }
export interface HttpResponse { status: number; text: string }

/**
 * The API sends no CORS headers, so a web view cannot call it with fetch():
 * each app passes the native HTTP client of its platform.
 */
export type Transport = (request: HttpRequest) => Promise<HttpResponse>;

export interface ApiResult<T = any> { ok: boolean; code: number; httpStatus: number; data: T | null; description?: string }

function result(code: number, httpStatus: number, data: any = null, description?: string): ApiResult {
  return { ok: code === API_CODE.ok || code === API_CODE.noData, code, httpStatus, data: data ?? null, description };
}

export const isAuthError = (code: number): boolean => code >= 402 && code <= 405;

export function createApi(transport: Transport, baseUrl: string = API_URL) {
  async function call(path: string, body?: Record<string, unknown>, headers: Record<string, string> = {}): Promise<ApiResult> {
    const request: HttpRequest = {
      url: `${baseUrl}/${path.replace(/^\/+|\/+$/g, "")}/`,
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", ...headers },
    };
    if (body !== undefined) {
      request.body = JSON.stringify(body);
      const size = (text: string) => new TextEncoder().encode(text).length;
      if ((typeof body.data === "string" && size(body.data) > API_MAX_DATA_SIZE) || size(request.body) > API_MAX_BODY_SIZE) {
        return result(API_CODE.payloadTooLarge, 413, null, "Payload too large");
      }
    }
    let response: HttpResponse;
    try {
      response = await transport(request);
    } catch (error) {
      return result(API_CODE.networkError, 0, null, error instanceof Error ? error.message : String(error));
    }
    let answer: any;
    try {
      // The envelope matters also when the status is not 2xx: a 409 carries the data to merge
      answer = JSON.parse(response.text);
    } catch {
      answer = null;
    }
    if (!answer || answer.code === undefined) {
      // Not an answer of the API (a proxy, a maintenance page): its status must not be read as one of our codes
      return result(API_CODE.unavailable, response.status, null, `HTTP ${response.status}`);
    }
    return result(Number.parseInt(answer.code, 10), response.status, answer.data, answer.description);
  }
  return { call };
}

export type NotefoxApi = ReturnType<typeof createApi>;
