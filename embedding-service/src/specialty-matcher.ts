import { specialtySamples } from "./specialty-samples.js";
import { compactTokenizer } from "./tokenizer.js";

type Specialty = { specialtyId: number; specialtyName: string };
type Encoder = (texts: string[]) => Promise<number[][]>;

// Ngưỡng thử nghiệm cho E5 q8. Cần đo lại khi thay model hoặc bộ mẫu.
const minSimilarity = 0.93;
const minGap = 0.008;

async function loadE5(): Promise<Encoder> {
  const { AutoTokenizer, AutoModel, FeatureExtractionPipeline } = await import("@huggingface/transformers");
  const source = process.env.MODEL_DIR ?? "Xenova/multilingual-e5-small";
  const options = {
    local_files_only: Boolean(process.env.MODEL_DIR),
    revision: "761b726dd34fb83930e26aab4e9ac3899aa1fa78",
  };
  const tokenizer = await AutoTokenizer.from_pretrained(source, options);
  compactTokenizer(tokenizer);
  // Reclaim the trie's pages before ONNX loads. A regular collection can
  // leave them resident until idle GC, overlapping with model allocation.
  global.gc?.({ type: "major", execution: "sync", flavor: "last-resort" });
  const model = await AutoModel.from_pretrained(source, {
    ...options,
    dtype: "q8",
    session_options: { intraOpNumThreads: 1, enableCpuMemArena: false, enableMemPattern: false },
  });
  const extractor = new FeatureExtractionPipeline({ task: "feature-extraction", tokenizer, model });
  return async texts => {
    const result = await extractor(texts.map(text => "query: " + text), { pooling: "mean", normalize: true });
    return result.tolist();
  };
}

function normalizeChoice(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d")
    .replace(/\s+/g, " ").replace(/[.!]+$/, "").trim();
}

function catalogName(name: string) {
  return normalizeChoice(name).replace(/[^a-z0-9]+/g, " ").trim().replace(/^(?:chuyen )?khoa /, "");
}

async function buildIndex(encode: Encoder, cached?: number[][][]) {
  const groups = [];
  for (const { names, samples, context } of specialtySamples) {
    const vectors: number[][] = cached?.[groups.length] ?? [];
    if (cached && vectors.length !== samples.length) throw new Error("Invalid sample index");
    for (let start = 0; !cached && start < samples.length; start += 20) {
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

  constructor(private readonly loadEncoder = loadE5, private readonly cached?: number[][][]) {}

  prepare() {
    this.index ??= this.loadEncoder().then(encode => buildIndex(encode, this.cached)).catch(error => {
      this.index = undefined;
      throw error;
    });
    return this.index;
  }

  async match(symptoms: string[], active: Specialty[]) {
    if (!symptoms.length || !active.length) return [];
    const { encode, groups } = await this.prepare();
    const texts = symptoms.map(text => text.normalize("NFC").trim().toLowerCase());
    // A long string pads the entire batch and increases attention memory quadratically.
    const queries: number[][] = [];
    if (texts.some(text => text.length > 100)) {
      for (const text of texts) queries.push(...await encode([text]));
    } else {
      queries.push(...await encode(texts));
    }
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
