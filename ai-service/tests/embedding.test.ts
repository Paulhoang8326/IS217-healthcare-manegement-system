import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { specialtyMatcher, warmEmbedding } from "../src/specialty-matcher.js";

test("sends only match inputs and maps IDs back to the active catalog", async t => {
  const server = Fastify();
  const symptoms = ["ho"];
  const active = [{ specialtyId: 2, specialtyName: "Tai mũi họng" }];
  const key = "test".repeat(8);
  let ids = [2];
  server.post("/match", async request => {
    assert.equal(request.headers.authorization, "Bearer " + key);
    assert.deepEqual(request.body, { symptoms, active });
    return { ids };
  });
  const original = { ...process.env };
  t.after(async () => {
    process.env = original;
    await server.close();
  });
  process.env.EMBEDDING_BASE_URL = await server.listen({ host: "127.0.0.1", port: 0 });
  process.env.EMBEDDING_API_KEY = key;
  const signal = AbortSignal.timeout(3000);
  assert.deepEqual(await specialtyMatcher.match(symptoms, active, signal), active);
  ids = [999];
  await assert.rejects(specialtyMatcher.match(symptoms, active, signal), /Unknown specialty/);
  ids = [2, 2];
  await assert.rejects(specialtyMatcher.match(symptoms, active, signal), /Duplicate specialty/);
  await assert.rejects(specialtyMatcher.match(symptoms, active, AbortSignal.abort()), { name: "AbortError" });
  delete process.env.EMBEDDING_API_KEY;
  await assert.rejects(specialtyMatcher.match(symptoms, active, signal), /not configured/);
  assert.deepEqual(await specialtyMatcher.match([], active, signal), []);
});

test("warms a sleeping matcher once without credentials or patient data", async t => {
  const server = Fastify();
  const original = { ...process.env };
  t.after(async () => {
    process.env = original;
    await server.close();
  });
  let requests = 0;
  server.get("/health", request => {
    assert.equal(request.headers.authorization, undefined);
    assert.equal(request.body, undefined);
    assert.equal(request.url, "/health");
    requests++;
    return { status: "ok" };
  });
  process.env.EMBEDDING_BASE_URL = await server.listen({ host: "127.0.0.1", port: 0 });
  process.env.EMBEDDING_API_KEY = "test".repeat(8);
  await Promise.all([warmEmbedding(), warmEmbedding()]);
  assert.equal(requests, 1);
});
