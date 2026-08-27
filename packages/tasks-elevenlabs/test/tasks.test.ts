import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import type { MediaResult } from "@render-lab/media-contract";
import {
  elevenLabsSdkPort,
  toDubbingDTO,
  toVoiceDTO,
  normalizeDubbingStatus,
  type ElevenLabsDeps,
  type ElevenLabsPort,
  type ElevenLabsSdk,
  type ElevenLabsSdkFactory,
} from "../src/client.js";
import { listVoicesImpl } from "../src/listVoices.js";
import { cloneVoiceImpl } from "../src/cloneVoice.js";
import { deleteVoiceImpl } from "../src/deleteVoice.js";
import { createSpeechImpl } from "../src/createSpeech.js";
import { transformVoiceImpl } from "../src/transformVoice.js";
import { createSoundEffectImpl } from "../src/createSoundEffect.js";
import { isolateAudioImpl } from "../src/isolateAudio.js";
import { createDubbingImpl } from "../src/createDubbing.js";
import { getDubbingImpl } from "../src/getDubbing.js";
import { awaitDubbingImpl } from "../src/awaitDubbing.js";
import { exportDubbingImpl } from "../src/exportDubbing.js";
import { deleteDubbingImpl } from "../src/deleteDubbing.js";
import type { DubbingDTO } from "../src/types.js";

// --- Fakes at the port boundary (Tier 1: hermetic, no secrets, no network) ---

const base64Media: MediaResult = {
  kind: "base64",
  base64: "AA==",
  metadata: { contentType: "audio/mpeg", byteCount: 1, truncated: false },
};

const uploadedMedia: MediaResult = {
  kind: "uploaded",
  reference: "audio/out.mp3",
  metadata: { contentType: "audio/mpeg", byteCount: 4_000_000, truncated: false },
};

const dubbed: DubbingDTO = {
  dubbingId: "dub_1",
  name: null,
  status: "dubbed",
  targetLanguages: ["es"],
  error: null,
};

/** Full ElevenLabsPort of vi.fn stubs; override only the methods a test needs. */
function stubPort(overrides: Partial<ElevenLabsPort> = {}): ElevenLabsPort {
  return {
    listVoices: vi.fn(async () => []),
    cloneVoice: vi.fn(async (input) => ({
      voiceId: "voice_new",
      name: input.name,
      category: null,
      description: input.description ?? null,
    })),
    deleteVoice: vi.fn(async () => undefined),
    createSpeech: vi.fn(async () => base64Media),
    transformVoice: vi.fn(async () => base64Media),
    createSoundEffect: vi.fn(async () => base64Media),
    isolateAudio: vi.fn(async () => base64Media),
    createDubbing: vi.fn(async () => dubbed),
    getDubbing: vi.fn(async () => dubbed),
    exportDubbing: vi.fn(async () => base64Media),
    deleteDubbing: vi.fn(async () => undefined),
    ...overrides,
  };
}

function fakeDeps(overrides: Partial<ElevenLabsPort> = {}): ElevenLabsDeps {
  return { elevenlabs: stubPort(overrides) };
}

function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

// --- Synchronous voice + audio tasks (Task 3) --------------------------------

describe("elevenlabs.listVoices", () => {
  it("delegates search and wraps the voice list", async () => {
    const listVoices = vi.fn(async () => [
      { voiceId: "v1", name: "Rachel", category: "premade", description: null },
    ]);
    await expect(
      listVoicesImpl(fakeCtx(), { search: "rachel" }, fakeDeps({ listVoices })),
    ).resolves.toEqual({
      voices: [
        { voiceId: "v1", name: "Rachel", category: "premade", description: null },
      ],
    });
    expect(listVoices).toHaveBeenCalledWith({ search: "rachel" });
  });
});

describe("elevenlabs.cloneVoice", () => {
  it("delegates and wraps the cloned voice", async () => {
    const cloneVoice = vi.fn(async () => ({
      voiceId: "voice_2",
      name: "Clone",
      category: "cloned",
      description: null,
    }));
    const input = {
      name: "Clone",
      samples: [{ kind: "url" as const, url: "https://example.com/a.mp3" }],
    };
    await expect(cloneVoiceImpl(fakeCtx(), input, fakeDeps({ cloneVoice }))).resolves.toEqual({
      voice: {
        voiceId: "voice_2",
        name: "Clone",
        category: "cloned",
        description: null,
      },
    });
    expect(cloneVoice).toHaveBeenCalledWith(input);
  });

  it("rejects an empty sample list before any SDK call", async () => {
    const cloneVoice = vi.fn(async () => dubbed as never);
    await expect(
      cloneVoiceImpl(fakeCtx(), { name: "X", samples: [] }, fakeDeps({ cloneVoice })),
    ).rejects.toThrow(/at least one audio sample/);
    expect(cloneVoice).not.toHaveBeenCalled();
  });
});

describe("elevenlabs.deleteVoice", () => {
  it("returns a deleted marker after delegating", async () => {
    const deleteVoice = vi.fn(async () => undefined);
    await expect(
      deleteVoiceImpl(fakeCtx(), { voiceId: "v9" }, fakeDeps({ deleteVoice })),
    ).resolves.toEqual({ voiceId: "v9", deleted: true });
    expect(deleteVoice).toHaveBeenCalledWith("v9");
  });

  it("treats a repeated (already-missing) delete normalized by the port as success", async () => {
    // The port normalizes a 404 to a resolved void; a repeated delete converges.
    const deleteVoice = vi.fn(async () => undefined);
    await expect(
      deleteVoiceImpl(fakeCtx(), { voiceId: "v9" }, fakeDeps({ deleteVoice })),
    ).resolves.toEqual({ voiceId: "v9", deleted: true });
  });
});

describe("elevenlabs.createSpeech", () => {
  it("delegates delivery and returns bounded media", async () => {
    const createSpeech = vi.fn(async () => base64Media);
    await expect(
      createSpeechImpl(
        fakeCtx(),
        { text: "Hello", voiceId: "voice_1", maxInlineBytes: 1024 },
        fakeDeps({ createSpeech }),
      ),
    ).resolves.toEqual({ media: base64Media });
    expect(createSpeech).toHaveBeenCalledWith({
      text: "Hello",
      voiceId: "voice_1",
      maxInlineBytes: 1024,
    });
  });

  it("returns an uploaded result when a destination is supplied", async () => {
    const createSpeech = vi.fn(async () => uploadedMedia);
    await expect(
      createSpeechImpl(
        fakeCtx(),
        {
          text: "Hi",
          voiceId: "voice_1",
          destination: {
            kind: "signedPut",
            reference: "audio/out.mp3",
            url: "https://upload.example.com/x",
            maxBytes: 10_000_000,
          },
        },
        fakeDeps({ createSpeech }),
      ),
    ).resolves.toEqual({ media: uploadedMedia });
  });
});

describe("elevenlabs.transformVoice", () => {
  it("delegates and returns bounded media", async () => {
    const transformVoice = vi.fn(async () => base64Media);
    const input = {
      source: { kind: "url" as const, url: "https://example.com/in.mp3" },
      voiceId: "voice_1",
    };
    await expect(
      transformVoiceImpl(fakeCtx(), input, fakeDeps({ transformVoice })),
    ).resolves.toEqual({ media: base64Media });
    expect(transformVoice).toHaveBeenCalledWith(input);
  });

  it("returns an uploaded result via destination", async () => {
    const transformVoice = vi.fn(async () => uploadedMedia);
    const input = {
      source: { kind: "url" as const, url: "https://example.com/in.mp3" },
      voiceId: "voice_1",
      destination: {
        kind: "signedPut" as const,
        reference: "audio/t.mp3",
        url: "https://upload.example.com/x",
        maxBytes: 10_000_000,
      },
    };
    await expect(
      transformVoiceImpl(fakeCtx(), input, fakeDeps({ transformVoice })),
    ).resolves.toEqual({ media: uploadedMedia });
  });
});

describe("elevenlabs.createSoundEffect", () => {
  it("delegates and returns bounded media", async () => {
    const createSoundEffect = vi.fn(async () => base64Media);
    await expect(
      createSoundEffectImpl(
        fakeCtx(),
        { text: "rain", durationSeconds: 3 },
        fakeDeps({ createSoundEffect }),
      ),
    ).resolves.toEqual({ media: base64Media });
    expect(createSoundEffect).toHaveBeenCalledWith({ text: "rain", durationSeconds: 3 });
  });

  it("returns an uploaded result via destination", async () => {
    const createSoundEffect = vi.fn(async () => uploadedMedia);
    await expect(
      createSoundEffectImpl(
        fakeCtx(),
        {
          text: "thunder",
          destination: {
            kind: "signedPut",
            reference: "sfx/t.mp3",
            url: "https://upload.example.com/x",
            maxBytes: 10_000_000,
          },
        },
        fakeDeps({ createSoundEffect }),
      ),
    ).resolves.toEqual({ media: uploadedMedia });
  });
});

describe("elevenlabs.isolateAudio", () => {
  it("delegates and returns bounded media", async () => {
    const isolateAudio = vi.fn(async () => base64Media);
    const input = {
      source: { kind: "url" as const, url: "https://example.com/noisy.mp3" },
    };
    await expect(
      isolateAudioImpl(fakeCtx(), input, fakeDeps({ isolateAudio })),
    ).resolves.toEqual({ media: base64Media });
    expect(isolateAudio).toHaveBeenCalledWith(input);
  });

  it("returns an uploaded result via destination", async () => {
    const isolateAudio = vi.fn(async () => uploadedMedia);
    await expect(
      isolateAudioImpl(
        fakeCtx(),
        {
          source: { kind: "url", url: "https://example.com/noisy.mp3" },
          destination: {
            kind: "signedPut",
            reference: "clean/t.mp3",
            url: "https://upload.example.com/x",
            maxBytes: 10_000_000,
          },
        },
        fakeDeps({ isolateAudio }),
      ),
    ).resolves.toEqual({ media: uploadedMedia });
  });
});

// --- Dubbing lifecycle (Task 4) ----------------------------------------------

describe("elevenlabs.createDubbing", () => {
  it("returns the new ID and current status", async () => {
    const createDubbing = vi.fn(async () => ({
      dubbingId: "dub_9",
      name: "clip",
      status: "queued" as const,
      targetLanguages: ["es"],
      error: null,
    }));
    const input = {
      source: { kind: "url" as const, url: "https://example.com/v.mp4" },
      targetLanguage: "es",
      name: "clip",
    };
    await expect(
      createDubbingImpl(fakeCtx(), input, fakeDeps({ createDubbing })),
    ).resolves.toEqual({ dubbingId: "dub_9", status: "queued" });
    expect(createDubbing).toHaveBeenCalledWith(input);
  });
});

describe("elevenlabs.getDubbing", () => {
  it("returns mapped metadata", async () => {
    const getDubbing = vi.fn(async () => dubbed);
    await expect(
      getDubbingImpl(fakeCtx(), { dubbingId: "dub_1" }, fakeDeps({ getDubbing })),
    ).resolves.toEqual({ dubbing: dubbed });
    expect(getDubbing).toHaveBeenCalledWith("dub_1");
  });
});

describe("elevenlabs.awaitDubbing", () => {
  it("returns only for the dubbed terminal state", async () => {
    const getDubbing = vi.fn(async () => dubbed);
    await expect(
      awaitDubbingImpl(fakeCtx(), { dubbingId: "dub_1" }, fakeDeps({ getDubbing })),
    ).resolves.toEqual({ dubbing: dubbed });
  });

  it("re-polls a job that is still queued", async () => {
    const getDubbing = vi.fn(async () => ({ ...dubbed, status: "queued" as const }));
    await expect(
      awaitDubbingImpl(fakeCtx(), { dubbingId: "dub_1" }, fakeDeps({ getDubbing })),
    ).rejects.toThrow(/still queued/);
  });

  it("re-polls a dubbing job that is still running", async () => {
    const getDubbing = vi.fn(async () => ({ ...dubbed, status: "dubbing" as const }));
    await expect(
      awaitDubbingImpl(fakeCtx(), { dubbingId: "dub_1" }, fakeDeps({ getDubbing })),
    ).rejects.toThrow(/still dubbing/);
  });

  it("throws a terminal error for a failed job", async () => {
    const getDubbing = vi.fn(async () => ({
      ...dubbed,
      status: "failed" as const,
      error: "bad source",
    }));
    await expect(
      awaitDubbingImpl(fakeCtx(), { dubbingId: "dub_1" }, fakeDeps({ getDubbing })),
    ).rejects.toThrow(/failed: bad source/);
  });
});

describe("elevenlabs.exportDubbing", () => {
  it("returns bounded media", async () => {
    const exportDubbing = vi.fn(async () => base64Media);
    await expect(
      exportDubbingImpl(
        fakeCtx(),
        { dubbingId: "dub_1", targetLanguage: "es", maxInlineBytes: 1024 },
        fakeDeps({ exportDubbing }),
      ),
    ).resolves.toEqual({ media: base64Media });
    expect(exportDubbing).toHaveBeenCalledWith({
      dubbingId: "dub_1",
      targetLanguage: "es",
      maxInlineBytes: 1024,
    });
  });

  it("returns uploaded media via destination", async () => {
    const exportDubbing = vi.fn(async () => uploadedMedia);
    await expect(
      exportDubbingImpl(
        fakeCtx(),
        {
          dubbingId: "dub_1",
          targetLanguage: "es",
          destination: {
            kind: "signedPut",
            reference: "dub/es.mp3",
            url: "https://upload.example.com/x",
            maxBytes: 10_000_000,
          },
        },
        fakeDeps({ exportDubbing }),
      ),
    ).resolves.toEqual({ media: uploadedMedia });
  });
});

describe("elevenlabs.deleteDubbing", () => {
  it("treats missing or already-deleted jobs as success", async () => {
    const deleteDubbing = vi.fn(async () => undefined);
    await expect(
      deleteDubbingImpl(fakeCtx(), { dubbingId: "dub_1" }, fakeDeps({ deleteDubbing })),
    ).resolves.toEqual({ dubbingId: "dub_1", deleted: true });
    expect(deleteDubbing).toHaveBeenCalledWith("dub_1");
  });
});

// --- SDK-backed port (mapping, lazy key, bounded transfer) --------------------

describe("mapping helpers", () => {
  it("maps SDK voices and dubbing objects to plain DTOs", () => {
    expect(
      toVoiceDTO({ voiceId: "v1", name: "Rachel", category: "premade" }),
    ).toEqual({
      voiceId: "v1",
      name: "Rachel",
      category: "premade",
      description: null,
    });
    expect(
      toDubbingDTO({
        dubbingId: "d1",
        status: "dubbed",
        targetLanguages: ["es"],
      }),
    ).toEqual({
      dubbingId: "d1",
      name: null,
      status: "dubbed",
      targetLanguages: ["es"],
      error: null,
    });
  });

  it("folds unknown non-terminal states into queued", () => {
    expect(normalizeDubbingStatus("pending")).toBe("queued");
    expect(normalizeDubbingStatus("failed")).toBe("failed");
  });
});

describe("elevenLabsSdkPort", () => {
  it("constructs without a key and reports ELEVENLABS_API_KEY on first use", async () => {
    const port = elevenLabsSdkPort({ env: {} });
    await expect(port.listVoices({})).rejects.toThrow(/ELEVENLABS_API_KEY/);
  });

  it("rejects a source above maxSourceBytes before any SDK call", async () => {
    const convert = vi.fn();
    const sdkFactory: ElevenLabsSdkFactory = {
      create: () =>
        ({
          speechToSpeech: { convert },
        }) as unknown as ElevenLabsSdk,
    };
    const port = elevenLabsSdkPort({ apiKey: "k", sdkFactory });
    await expect(
      port.transformVoice({
        source: {
          kind: "dataUri",
          // 3 decoded bytes
          dataUri: "data:audio/wav;base64,AAAA",
          contentType: "audio/wav",
          byteCount: 3,
        },
        voiceId: "voice_1",
        maxSourceBytes: 1,
      }),
    ).rejects.toThrow(/maxSourceBytes limit of 1/);
    expect(convert).not.toHaveBeenCalled();
  });

  it("rejects inline output above maxInlineBytes without a destination", async () => {
    const sdkFactory: ElevenLabsSdkFactory = {
      create: () =>
        ({
          textToSpeech: {
            convert: async () => streamOf(new Uint8Array(10)),
          },
        }) as unknown as ElevenLabsSdk,
    };
    const port = elevenLabsSdkPort({ apiKey: "k", sdkFactory });
    await expect(
      port.createSpeech({ text: "Hi", voiceId: "voice_1", maxInlineBytes: 1 }),
    ).rejects.toThrow(/signed PUT destination/);
  });

  it("streams a bounded output to a signed destination and returns a reference", async () => {
    const put = vi.fn(async () => new Response(null, { status: 200 }));
    const sdkFactory: ElevenLabsSdkFactory = {
      create: () =>
        ({
          textToSpeech: {
            convert: async () => streamOf(new Uint8Array([1, 2, 3, 4])),
          },
        }) as unknown as ElevenLabsSdk,
    };
    const port = elevenLabsSdkPort({
      apiKey: "k",
      sdkFactory,
      fetchImpl: put as unknown as typeof fetch,
    });
    const result = await port.createSpeech({
      text: "Hi",
      voiceId: "voice_1",
      destination: {
        kind: "signedPut",
        reference: "audio/out.mp3",
        url: "https://upload.example.com/x",
        maxBytes: 1_000_000,
      },
    });
    expect(result).toEqual({
      kind: "uploaded",
      reference: "audio/out.mp3",
      metadata: { contentType: "audio/mpeg", byteCount: 4, truncated: false },
    });
    expect(put).toHaveBeenCalledOnce();
  });
});
