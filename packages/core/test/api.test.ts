import { expect, it } from "vitest";
import { API_CODE, API_MAX_DATA_SIZE, createApi, parseSnapshotDate, serverDateToLocal, type HttpRequest } from "../src";

it("sends the body as JSON and reads the envelope also on a conflict", async () => {
  const sent: HttpRequest[] = [];
  const api = createApi(async (request) => {
    sent.push(request);
    return { status: 409, text: JSON.stringify({ status: "Error", code: 409, data: { revision: 47 } }) };
  });
  const answer = await api.call("/data/insert", { data: "{}" });
  expect(sent[0].url).toBe("https://www.notefox.eu/api/v2/data/insert/");
  expect(JSON.parse(sent[0].body!)).toEqual({ data: "{}" });
  expect([answer.ok, answer.code, answer.data.revision]).toEqual([false, API_CODE.conflict, 47]);
});

it("reports the network and the invalid answers without throwing", async () => {
  const offline = createApi(async () => { throw new Error("offline"); });
  expect((await offline.call("status")).code).toBe(API_CODE.networkError);
  const broken = createApi(async () => ({ status: 200, text: "<html>" }));
  expect((await broken.call("status")).ok).toBe(false);
});

it("stops what the server would refuse for its size", async () => {
  const api = createApi(async () => { throw new Error("must not be called"); });
  expect((await api.call("data/insert", { data: "è".repeat(API_MAX_DATA_SIZE / 2 + 1) })).code).toBe(API_CODE.payloadTooLarge);
});

it("reads the dates of the server in its time zone", () => {
  const time = (value: string, zone: string) => new Date(parseSnapshotDate(serverDateToLocal(value, zone))).toISOString();
  expect(time("2026-12-31 02:33:10", "UTC")).toBe("2026-12-31T02:33:10.000Z");
  expect(time("2026-12-31 02:33:10", "Europe/Rome")).toBe("2026-12-31T01:33:10.000Z");
  expect(time("2026-07-31 00:10:00", "Europe/Rome")).toBe("2026-07-30T22:10:00.000Z");
  expect(serverDateToLocal("2026-12-31 02:33:10", "Nowhere")).toBe("2026-12-31 02:33:10");
});
