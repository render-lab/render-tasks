import { task } from "@renderinc/sdk/workflows";
import {
  DEFAULT_EMBED_MODEL,
  defaultEmbedDeps,
  type EmbedDeps,
} from "./embedding.js";
import { LLM_RETRY } from "./retry.js";
import type { EmbedInput, EmbedResult } from "./types.js";

/** Raw implementation of llm.embed — batch text embeddings. */
export async function embedImpl(
  input: EmbedInput,
  deps: EmbedDeps = defaultEmbedDeps,
): Promise<EmbedResult> {
  const model = input.model ?? process.env.LLM_EMBED_MODEL ?? DEFAULT_EMBED_MODEL;
  if (input.texts.length === 0) {
    return { embeddings: [], model };
  }
  const res = await deps.embed({ model, texts: input.texts });
  return { embeddings: res.embeddings, model: res.model };
}

/** Retry-tuned batch embeddings (one vector per input text, in input order). */
export const embed = task({ name: "llm.embed", retry: LLM_RETRY }, embedImpl);
