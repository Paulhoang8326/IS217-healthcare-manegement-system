import assert from "node:assert/strict";

const base = "http://127.0.0.1:19352";
const key = process.env.EMBEDDING_API_KEY;
assert.ok(key);
const active = ["Tai mũi họng", "Răng hàm mặt", "Da liễu", "Mắt", "Nhi khoa", "Sản phụ khoa", "Nội tổng quát", "Tim mạch"]
  .map((specialtyName, i) => ({ specialtyId: i + 1, specialtyName }));

async function match(symptoms, token = key) {
  const response = await fetch(base + "/match", {
    method: "POST",
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify({ symptoms, active }),
    signal: AbortSignal.timeout(15000),
  });
  if (token !== key) return assert.equal(response.status, 401);
  assert.equal(response.status, 200);
  return (await response.json()).ids;
}

assert.equal((await fetch(base + "/health")).status, 200);
await match(["ho"], "wrong");
assert.deepEqual(await match(["ho, sổ mũi"]), [1]);
assert.deepEqual(await match(["mỏi mắt"]), [4]);
console.time("40 requests (4 concurrent)");
for (let i = 0; i < 10; i++) {
  const results = await Promise.all(Array.from({ length: 4 }, () => match(["ho, sổ mũi", "mỏi mắt"])));
  for (const ids of results) assert.deepEqual(ids, [1, 4]);
}
console.timeEnd("40 requests (4 concurrent)");
console.time("3 x 300 characters");
await match(["a ".repeat(149) + "ab", "b ".repeat(149) + "cd", "c ".repeat(149) + "ef"]);
console.timeEnd("3 x 300 characters");
