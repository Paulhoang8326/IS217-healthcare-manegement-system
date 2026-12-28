import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../src/app.js";

const key = "test".repeat(8);
const active = [{ specialtyId: 19, specialtyName: "Tai mũi họng" }];
const payload = { symptoms: ["ho"], active };
const request = { method: "POST", url: "/match", headers: { authorization: "Bearer " + key }, payload } as const;

test("health is public, matching accepts only authenticated bounded requests", async t => {
  let calls = 0;
  const app = createApp(key, { async match(symptoms, catalog) {
    calls++;
    assert.deepEqual(symptoms, payload.symptoms);
    assert.deepEqual(catalog, active);
    return catalog;
  } });
  t.after(() => app.close());
  assert.equal((await app.inject("/health")).statusCode, 200);
  for (const authorization of ["", "Bearer " + "x".repeat(32)]) {
    assert.equal((await app.inject({ ...request, headers: { authorization } })).statusCode, 401);
  }
  for (const invalid of [{ ...payload, history: [] }, { ...payload, symptoms: ["x".repeat(301)] },
    { ...payload, symptoms: ["a", "b", "c", "d"] }, { symptoms: ["a"], active: [] }]) {
    assert.equal((await app.inject({ ...request, payload: invalid })).statusCode, 400);
  }
  const response = await app.inject(request);
  assert.equal(response.headers["cache-control"], "no-store");
  assert.deepEqual(response.json(), { ids: [19] });
  assert.equal(calls, 1);
});

test("serializes inference, bounds backlog and recovers from a failed task", async t => {
  let running = 0, count = 0, peak = 0;
  const app = createApp(key, { async match() {
    peak = Math.max(peak, ++running);
    await new Promise(resolve => setImmediate(resolve));
    running--;
    if (!count++) throw new Error("test");
    return [];
  } });
  t.after(() => app.close());
  const responses = await Promise.all(Array.from({ length: 10 }, () => app.inject(request)));
  assert.equal(peak, 1);
  assert.equal(count, 8);
  assert.equal(responses.filter(r => r.statusCode === 503).length, 3);
  assert.deepEqual((await app.inject(request)).json(), { ids: [] });
});
