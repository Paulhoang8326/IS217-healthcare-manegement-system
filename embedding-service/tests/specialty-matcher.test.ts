import assert from "node:assert/strict";
import { test } from "node:test";
import { SpecialtyMatcher } from "../src/specialty-matcher.js";
import { specialtySamples } from "../src/specialty-samples.js";

const ent = { specialtyId: 83, specialtyName: "Khoa Tai - Mũi - Họng" };
const eyes = { specialtyId: 12, specialtyName: "Nhãn khoa" };
const other = { specialtyId: 7, specialtyName: "Ngoại tổng quát" };

test("each configured phrase can reach its own specialty", () => {
  for (const { names, samples, context } of specialtySamples) {
    assert.ok(names.length && samples.length);
    assert.equal(new Set(samples).size, samples.length);
    for (const text of samples) {
      assert.ok(text.trim() && (!context || context.some(pattern => pattern.test(text))), text);
    }
  }
});

test("shares one sample index across requests and maps only current catalog IDs", async () => {
  let loads = 0;
  const encoded: string[] = [];
  const matcher = new SpecialtyMatcher(async () => {
    loads++;
    return async texts => {
      encoded.push(...texts);
      return texts.map(text => {
        if (["sổ mũi", "nước mũi chảy"].includes(text)) return [1, 0, 0, 0];
        if (["mỏi mắt", "mắt mỏi"].includes(text)) return [0, 1, 0, 0];
        return [0, 0, 1, 0];
      });
    };
  });

  const catalog = [other, ent, eyes];
  const [first, second] = await Promise.all([
    matcher.match(["mắt mỏi", "nước mũi chảy", "mắt mỏi"], catalog),
    matcher.match(["nước mũi chảy"], [eyes, other]),
  ]);
  assert.deepEqual(first, [eyes, ent]);
  assert.deepEqual(second, []);
  const renamed = { specialtyId: 92, specialtyName: "TMH" };
  assert.deepEqual(await matcher.match(["nước mũi chảy"], [renamed]), [renamed]);
  assert.deepEqual(await matcher.match(["nước mũi chảy"], [renamed, ent]), []);
  assert.equal(loads, 1);
  assert.equal(encoded.filter(text => text === "sổ mũi").length, 1);
});

test("declines weak scores and nearly tied specialties, including when the strongest one is absent", async () => {
  const matcher = new SpecialtyMatcher(async () => async texts => texts.map(text => {
    if (text === "sổ mũi") return [1, 0, 0, 0];
    if (text === "mỏi mắt") return [0.96, 0.28, 0, 0];
    if (text === "mơ hồ") return [0.8, 0, 0.6, 0];
    if (text === "hai khoa sát điểm") return [0.99, Math.sqrt(1 - 0.99 ** 2), 0, 0];
    return [0, 0, 0, 1];
  }));
  assert.deepEqual(await matcher.match(["mơ hồ"], [ent, eyes]), []);
  assert.deepEqual(await matcher.match(["hai khoa sát điểm"], [ent, eyes]), []);
  assert.deepEqual(await matcher.match(["sổ mũi"], [eyes]), []);
});

test("skips empty requests and retries initialization after a failed model load", async () => {
  let attempts = 0;
  const matcher = new SpecialtyMatcher(async () => {
    if (++attempts === 1) throw new Error("unavailable");
    return async texts => texts.map(text => text === "đau mắt" ? [1, 0] : [0, 1]);
  });
  assert.deepEqual(await matcher.match([], [eyes]), []);
  assert.deepEqual(await matcher.match(["đau mắt"], []), []);
  assert.equal(attempts, 0);
  await assert.rejects(matcher.match(["đau mắt"], [eyes]), /unavailable/);
  assert.deepEqual(await matcher.match(["đau mắt"], [eyes]), [eyes]);
  assert.equal(attempts, 2);
});

test("uses the built index for long symptoms without encoding samples again", async () => {
  const cached = specialtySamples.map(({ samples }) =>
    samples.map(text => text === "mỏi mắt" ? [1, 0] : [0, 1]));
  const calls: string[][] = [];
  const matcher = new SpecialtyMatcher(async () => async texts => {
    calls.push(texts);
    return texts.map(() => [1, 0]);
  }, cached);
  const long = "mỏi mắt ".repeat(20).trim();
  assert.deepEqual(await matcher.match([long, "mỏi mắt"], [eyes]), [eyes]);
  assert.deepEqual(calls, [[long], ["mỏi mắt"]]);
});
