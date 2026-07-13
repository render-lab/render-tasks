// @render-lab/tasks-elevenlabs — durable ElevenLabs voice and audio tasks.
//
// Importing this module registers the elevenlabs.* tasks (listVoices,
// cloneVoice, deleteVoice, createSpeech, transformVoice, createSoundEffect,
// isolateAudio, createDubbing, getDubbing, awaitDubbing, exportDubbing,
// deleteDubbing) with the Workflows TaskRegistry as a side effect. Binary media
// never crosses a task boundary — only JSON DTOs and the shared bounded-media
// handoff (`@render-lab/media-contract`, ADR-0003/ADR-0021). The `./webhooks`
// subpath is registration-free and is NOT re-exported here (ADR-0017).

export * from "./types.js";
export {
  elevenLabsSdkPort,
  defaultDeps,
  normalizeDubbingStatus,
  toVoiceDTO,
  toDubbingDTO,
  type ElevenLabsPort,
  type ElevenLabsDeps,
  type ElevenLabsSdk,
  type ElevenLabsSdkFactory,
  type ElevenLabsSdkPortOptions,
} from "./client.js";
export {
  ELEVENLABS_READ_RETRY,
  ELEVENLABS_NO_RETRY,
  ELEVENLABS_AWAIT_DUBBING_RETRY,
} from "./retry.js";

export { listVoices, listVoicesImpl } from "./listVoices.js";
export { cloneVoice, cloneVoiceImpl } from "./cloneVoice.js";
export { deleteVoice, deleteVoiceImpl } from "./deleteVoice.js";
export { createSpeech, createSpeechImpl } from "./createSpeech.js";
export { transformVoice, transformVoiceImpl } from "./transformVoice.js";
export { createSoundEffect, createSoundEffectImpl } from "./createSoundEffect.js";
export { isolateAudio, isolateAudioImpl } from "./isolateAudio.js";
export { createDubbing, createDubbingImpl } from "./createDubbing.js";
export { getDubbing, getDubbingImpl } from "./getDubbing.js";
export { awaitDubbing, awaitDubbingImpl } from "./awaitDubbing.js";
export { exportDubbing, exportDubbingImpl } from "./exportDubbing.js";
export { deleteDubbing, deleteDubbingImpl } from "./deleteDubbing.js";
