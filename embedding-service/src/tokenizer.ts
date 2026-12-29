import type { PreTrainedTokenizer } from "@huggingface/transformers";

// The pinned E5 Unigram tokenizer keeps both a token map and a large character
// trie. Its only trie operation is enumerating matching prefixes shortest first.
// Reuse the map for that lookup without retaining a Map per character node.
export function compactTokenizer({ model }: PreTrainedTokenizer) {
  if (model.config.type !== "Unigram" || !("trie" in model)) {
    throw new Error("Expected the multilingual E5 Unigram tokenizer");
  }
  const vocab = model.tokens_to_ids;
  let maxLength = 0;
  for (const token of vocab.keys()) maxLength = Math.max(maxLength, token.length);

  model.trie = {
    *commonPrefixSearch(text: string) {
      let prefix = "";
      for (const char of text) {
        prefix += char;
        if (prefix.length > maxLength) break;
        if (vocab.has(prefix)) yield prefix;
      }
    },
  };
}
