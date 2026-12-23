import { normalizeChoice } from "./choices.js";
import type { ChatResponse } from "./hms.js";
import { specialtySamples } from "./specialty-samples.js";

type Specialty = NonNullable<ChatResponse["specialties"]>[number];
type Encoder = (texts: string[]) => Promise<number[][]>;

// Ngưỡng thử nghiệm cho E5 q8. Cần đo lại khi thay model hoặc bộ mẫu.
const minSimilarity = 0.93;
const minGap = 0.008;

async function loadE5(): Promise<Encoder> {
  const { pipeline } = await import("@huggingface/transformers");
  const extractor = await pipeline("feature-extraction", "Xenova/multilingual-e5-small", {
    revision: "761b726dd34fb83930e26aab4e9ac3899aa1fa78",
    dtype: "q8",
    session_options: { intraOpNumThreads: 2 },
  });
  return async texts => {
    const result = await extractor(texts.map(text => "query: " + text), { pooling: "mean", normalize: true });
    return result.tolist();
  };
}

function catalogName(name: string) {
  return normalizeChoice(name).replace(/[^a-z0-9]+/g, " ").trim().replace(/^(?:chuyen )?khoa /, "");
}

async function buildIndex(encode: Encoder) {
  const groups = [];
  for (const { names, samples, context } of specialtySamples) {
    const vectors: number[][] = [];
    for (let start = 0; start < samples.length; start += 20) {
      vectors.push(...await encode(samples.slice(start, start + 20)));
    }
    groups.push({ names: names.map(catalogName), vectors, context });
  }
  return { encode, groups };
}

// E5 returns unit vectors, so their dot product is cosine similarity.
function cosine(sample: number[], query: number[]) {
  let score = 0;
  for (let i = 0; i < sample.length; i++) score += sample[i]! * query[i]!;
  return score;
}

export class SpecialtyMatcher {
  private index?: ReturnType<typeof buildIndex>;

  constructor(private readonly loadEncoder = loadE5) {}

  prepare() {
    this.index ??= this.loadEncoder().then(buildIndex).catch(error => {
      this.index = undefined;
      throw error;
    });
    return this.index;
  }

  async match(symptoms: string[], active: Specialty[]) {
    if (!symptoms.length || !active.length) return [];
    const { encode, groups } = await this.prepare();
    const texts = symptoms.map(text => text.normalize("NFC").trim().toLowerCase());
    const queries = await encode(texts);
    const selected = new Map<number, Specialty>();
    for (const [i, query] of queries.entries()) {
      const ranked = groups
        .filter(group => !group.context || group.context.some(pattern => pattern.test(texts[i]!)))
        .map(group => ({
          names: group.names,
          score: Math.max(...group.vectors.map(vector => cosine(vector, query))),
        }))
        .sort((a, b) => b.score - a.score);
      const [best, next] = ranked;
      if (!best || best.score < minSimilarity || (next && best.score - next.score < minGap)) continue;

      // Don't promote an unrelated runner-up when the best specialty is inactive.
      const matches = active.filter(item => best.names.includes(catalogName(item.specialtyName)));
      if (matches.length === 1) {
        const option = matches[0]!;
        selected.set(option.specialtyId, option);
      }
    }
    return [...selected.values()].slice(0, 3);
  }
}

export const specialtyMatcher = new SpecialtyMatcher();
