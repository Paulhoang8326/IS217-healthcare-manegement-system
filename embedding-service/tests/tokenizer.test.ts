import assert from "node:assert/strict";
import { test } from "node:test";
import { XLMRobertaTokenizer } from "@huggingface/transformers";
import { compactTokenizer } from "../src/tokenizer.js";

test("compact Unigram lookup preserves overlapping prefixes, Unicode and unknown tokens", () => {
  const tokenizer = new XLMRobertaTokenizer({
    normalizer: null, pre_tokenizer: null, post_processor: null, decoder: null, added_tokens: [],
    model: {
      type: "Unigram", unk_id: 0,
      vocab: [
        ["<unk>", 0], ["h", -5], ["o", -5], ["ho", -1], ["m", -1], ["mắt", -1],
        ["𠮷", -1], ["họ", -1], ["họng", -5], ["ng", -1],
      ],
    },
  }, { unk_token: "<unk>" });
  const inputs = ["ho mắt𠮷", "họng", "họ", "mỏi mắt", "𠮷ho", "h".repeat(300)];
  const encode = () => inputs.map(text => tokenizer.encode(text));
  const original = encode();
  assert.deepEqual(original[0], [3, 0, 5, 6]);
  assert.deepEqual(original[1], [7, 9]);
  compactTokenizer(tokenizer);
  assert.deepEqual(encode(), original);
});
