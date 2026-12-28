import { timingSafeEqual } from "node:crypto";
import Fastify from "fastify";
import { z } from "zod";
import type { SpecialtyMatcher } from "./specialty-matcher.js";

const input = z.strictObject({
  symptoms: z.array(z.string().trim().min(1).max(300)).min(1).max(3),
  active: z.array(z.strictObject({
    specialtyId: z.int().positive(),
    specialtyName: z.string().trim().min(1).max(200),
  })).min(1),
});

export function createApp(key: string, matcher: Pick<SpecialtyMatcher, "match">) {
  const app = Fastify({ bodyLimit: 65536 });
  const expected = Buffer.from("Bearer " + key);
  let pending = 0;
  let queue = Promise.resolve();

  app.get("/health", async () => ({ status: "ok" }));
  app.post("/match", {
    onRequest: async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const token = Buffer.from(request.headers.authorization ?? "");
      if (token.length !== expected.length || !timingSafeEqual(token, expected)) {
        return reply.code(401).send({ error: "Unauthorized" });
      }
    },
  }, async (request, reply) => {
    const parsed = input.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid request" });
    if (pending >= 8) return reply.code(503).send({ error: "Busy" });

    // Only one ONNX inference at a time to bound native memory.
    const { symptoms, active } = parsed.data;
    pending++;
    const task = queue.then(() => matcher.match(symptoms, active));
    queue = task.then(() => {}, () => {});
    try {
      const matches = await task;
      return { ids: matches.map(item => item.specialtyId) };
    } catch {
      return reply.code(503).send({ error: "Unavailable" });
    } finally {
      pending--;
    }
  });
  return app;
}
