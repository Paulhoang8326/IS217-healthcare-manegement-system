import { readFile } from "node:fs/promises";
import { z } from "zod";
import { createApp } from "./app.js";
import { SpecialtyMatcher } from "./specialty-matcher.js";

const config = z.object({
  EMBEDDING_API_KEY: z.string().trim().min(32),
  PORT: z.coerce.number().int().min(1).max(65535).default(3002),
}).parse(process.env);

const vectors = process.env.SAMPLE_INDEX ? JSON.parse(await readFile(process.env.SAMPLE_INDEX, "utf8")) : undefined;
const matcher = new SpecialtyMatcher(undefined, vectors);
await matcher.prepare();
// Release temporary index allocations before accepting requests.
global.gc?.();
const app = createApp(config.EMBEDDING_API_KEY, matcher);
await app.listen({ host: "0.0.0.0", port: config.PORT });
const { heapUsed, rss } = process.memoryUsage();
console.log("Embedding service ready on port", config.PORT, {
  heapMiB: Math.ceil(heapUsed / 1048576), rssMiB: Math.ceil(rss / 1048576),
});
