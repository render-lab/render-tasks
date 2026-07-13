// JSON-serializable DTOs for the elevenlabs.* tasks (ADR-0003). No
// `@elevenlabs/elevenlabs-js` type appears in any signature here — binary media
// crosses the task boundary only through the shared bounded-media handoff
// (`@render-lab/media-contract`, ADR-0021), never as a Buffer, stream, Blob, or
// SDK response object.

import type {
  MediaDestination,
  MediaResult,
  MediaSource,
} from "@render-lab/media-contract";

export interface VoiceDTO {
  voiceId: string;
  name: string;
  category: string | null;
  description: string | null;
}

export type DubbingStatus = "queued" | "dubbing" | "dubbed" | "failed";

export interface DubbingDTO {
  dubbingId: string;
  name: string | null;
  status: DubbingStatus;
  targetLanguages: string[];
  error: string | null;
}

// Delivery controls shared by every generated-media task. Provide a signed PUT
// `destination` for large output, or cap the inline base64 result with
// `maxInlineBytes` (never above the 1 MiB inline hard limit).
export interface MediaDelivery {
  destination?: MediaDestination;
  maxInlineBytes?: number;
}

export interface ListVoicesInput {
  search?: string;
}
export interface ListVoicesResult {
  voices: VoiceDTO[];
}

export interface CloneVoiceInput {
  name: string;
  samples: MediaSource[];
  description?: string;
  maxSourceBytes?: number;
}
export interface CloneVoiceResult {
  voice: VoiceDTO;
}

export interface DeleteVoiceInput {
  voiceId: string;
}
export interface DeleteVoiceResult {
  voiceId: string;
  deleted: true;
}

export interface CreateSpeechInput extends MediaDelivery {
  text: string;
  voiceId: string;
  modelId?: string;
  outputFormat?: string;
}
export interface CreateSpeechResult {
  media: MediaResult;
}

export interface TransformVoiceInput extends MediaDelivery {
  source: MediaSource;
  voiceId: string;
  modelId?: string;
  outputFormat?: string;
  maxSourceBytes?: number;
}
export interface TransformVoiceResult {
  media: MediaResult;
}

export interface CreateSoundEffectInput extends MediaDelivery {
  text: string;
  durationSeconds?: number;
  promptInfluence?: number;
}
export interface CreateSoundEffectResult {
  media: MediaResult;
}

export interface IsolateAudioInput extends MediaDelivery {
  source: MediaSource;
  maxSourceBytes?: number;
}
export interface IsolateAudioResult {
  media: MediaResult;
}

export interface CreateDubbingInput {
  source: MediaSource;
  targetLanguage: string;
  sourceLanguage?: string;
  name?: string;
  maxSourceBytes?: number;
}
export interface CreateDubbingResult {
  dubbingId: string;
  status: DubbingStatus;
}

export interface GetDubbingInput {
  dubbingId: string;
}
export interface GetDubbingResult {
  dubbing: DubbingDTO;
}

export interface AwaitDubbingInput {
  dubbingId: string;
}
export interface AwaitDubbingResult {
  dubbing: DubbingDTO;
}

export interface ExportDubbingInput extends MediaDelivery {
  dubbingId: string;
  targetLanguage: string;
}
export interface ExportDubbingResult {
  media: MediaResult;
}

export interface DeleteDubbingInput {
  dubbingId: string;
}
export interface DeleteDubbingResult {
  dubbingId: string;
  deleted: true;
}
