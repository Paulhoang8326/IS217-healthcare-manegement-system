import { z } from "zod";
import type { ChatResponse } from "./hms.js";

type Specialty = NonNullable<ChatResponse["specialties"]>[number];
const result = z.strictObject({ ids: z.array(z.int().positive()).max(3) });

export const specialtyMatcher = {
  async match(symptoms: string[], active: Specialty[], signal: AbortSignal) {
    if (!symptoms.length || !active.length) return [];
    const key = process.env.EMBEDDING_API_KEY?.trim();
    const base = process.env.EMBEDDING_BASE_URL;
    if (!base || !key) throw new Error("Embedding service not configured");
    const endpoint = new URL("/match", base);
    if (endpoint.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)) {
      throw new Error("Embedding service requires HTTPS");
    }
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ symptoms, active: active.map(({ specialtyId, specialtyName }) => ({ specialtyId, specialtyName })) }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      redirect: "error",
    });
    if (!response.ok) throw new Error("Embedding service unavailable");
    const { ids } = result.parse(await response.json());
    if (new Set(ids).size !== ids.length) throw new Error("Duplicate specialty");
    return ids.map(id => {
      const item = active.find(option => option.specialtyId === id);
      if (!item) throw new Error("Unknown specialty");
      return item;
    });
  },
};
