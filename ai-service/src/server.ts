import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";
import { createApp } from "./app.js";
import { specialtyMatcher } from "./specialty-matcher.js";

const config = z.object({
  HMS_BASE_URL: z.url(),
  LLM_BASE_URL: z.url(),
  LLM_API_KEY: z.string().min(1),
  LLM_MODEL: z.string().trim().min(1),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
}).parse(process.env);

const model = new ChatOpenAI({
  model: config.LLM_MODEL,
  apiKey: config.LLM_API_KEY,
  configuration: { baseURL: config.LLM_BASE_URL },
  useResponsesApi: false,
  maxRetries: 0,
  timeout: 20000,
});

const app = createApp(model, config.HMS_BASE_URL);
void specialtyMatcher.prepare().catch(() => {
  console.warn("Specialty embeddings unavailable. The next recommendation will retry loading them.");
});
const address = await app.listen({ host: "127.0.0.1", port: config.PORT });
console.log("Booking agent listening on", address);
