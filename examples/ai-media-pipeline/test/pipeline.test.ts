import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { createPredictionImpl } from "@render-lab/tasks-replicate";
import { awaitPredictionImpl } from "@render-lab/tasks-replicate";
import { uploadAssetImpl } from "@render-lab/tasks-cloudinary";
import { createSpeechImpl } from "@render-lab/tasks-elevenlabs";
import type { PredictionDTO, ReplicatePort } from "@render-lab/tasks-replicate";
import type {
  CloudinaryAssetDTO,
  CloudinaryPort,
  CloudinaryResourceType,
} from "@render-lab/tasks-cloudinary";
import type { ElevenLabsPort } from "@render-lab/tasks-elevenlabs";

// --- Fake vendor ports ----------------------------------------------------
//
// Each pipeline stage is reached through a raw `*Impl` with an injected fake
// vendor port. The fakes below implement the full port so the deps object type
// checks; every method a stage does not use throws, so an accidental call is
// caught immediately (fakes live at the port boundary — no network, no
// secrets).

function stubReplicatePort(overrides: Partial<ReplicatePort> = {}): ReplicatePort {
  const unexpected =
    (name: string) =>
    async (): Promise<never> => {
      throw new Error(`unexpected ReplicatePort.${name} call`);
    };
  return {
    createPrediction: vi.fn(unexpected("createPrediction")),
    getPrediction: vi.fn(unexpected("getPrediction")),
    cancelPrediction: vi.fn(unexpected("cancelPrediction")),
    createTraining: vi.fn(unexpected("createTraining")),
    getTraining: vi.fn(unexpected("getTraining")),
    cancelTraining: vi.fn(unexpected("cancelTraining")),
    uploadFile: vi.fn(unexpected("uploadFile")),
    getFile: vi.fn(unexpected("getFile")),
    deleteFile: vi.fn(unexpected("deleteFile")),
    getModel: vi.fn(unexpected("getModel")),
    ...overrides,
  };
}

function stubCloudinaryPort(
  overrides: Partial<CloudinaryPort> = {},
): CloudinaryPort {
  const unexpected =
    (name: string) =>
    async (): Promise<never> => {
      throw new Error(`unexpected CloudinaryPort.${name} call`);
    };
  return {
    ensureUpload: vi.fn(unexpected("ensureUpload")),
    ensureLargeUpload: vi.fn(unexpected("ensureLargeUpload")),
    replaceAsset: vi.fn(unexpected("replaceAsset")),
    getAsset: vi.fn(unexpected("getAsset")),
    searchAssets: vi.fn(unexpected("searchAssets")),
    updateAsset: vi.fn(unexpected("updateAsset")),
    renameAsset: vi.fn(unexpected("renameAsset")),
    deleteAsset: vi.fn(unexpected("deleteAsset")),
    restoreAssets: vi.fn(unexpected("restoreAssets")),
    generateDerivatives: vi.fn(unexpected("generateDerivatives")),
    addTags: vi.fn(unexpected("addTags")),
    removeTags: vi.fn(unexpected("removeTags")),
    ...overrides,
  };
}

function stubElevenLabsPort(
  overrides: Partial<ElevenLabsPort> = {},
): ElevenLabsPort {
  const unexpected =
    (name: string) =>
    async (): Promise<never> => {
      throw new Error(`unexpected ElevenLabsPort.${name} call`);
    };
  return {
    listVoices: vi.fn(unexpected("listVoices")),
    cloneVoice: vi.fn(unexpected("cloneVoice")),
    deleteVoice: vi.fn(unexpected("deleteVoice")),
    createSpeech: vi.fn(unexpected("createSpeech")),
    transformVoice: vi.fn(unexpected("transformVoice")),
    createSoundEffect: vi.fn(unexpected("createSoundEffect")),
    isolateAudio: vi.fn(unexpected("isolateAudio")),
    createDubbing: vi.fn(unexpected("createDubbing")),
    getDubbing: vi.fn(unexpected("getDubbing")),
    exportDubbing: vi.fn(unexpected("exportDubbing")),
    deleteDubbing: vi.fn(unexpected("deleteDubbing")),
    ...overrides,
  };
}

function asset(
  publicId: string,
  resourceType: CloudinaryResourceType,
  secureUrl: string,
): CloudinaryAssetDTO {
  return {
    assetId: `asset_${publicId}`,
    publicId,
    version: 1,
    resourceType,
    deliveryType: "upload",
    format: resourceType === "image" ? "png" : "mp3",
    contentType: resourceType === "image" ? "image/png" : "video/mp3",
    byteCount: 1,
    width: resourceType === "image" ? 512 : null,
    height: resourceType === "image" ? 512 : null,
    secureUrl,
    tags: [],
    context: {},
    createdAt: "2026-07-13T00:00:00Z",
  };
}

function fakeReplicateCreating(predictionId: string): ReplicatePort {
  return stubReplicatePort({
    createPrediction: vi.fn(
      async (): Promise<PredictionDTO> => ({
        predictionId,
        status: "starting",
        output: null,
        outputMedia: [],
        error: null,
        logs: null,
        webUrl: null,
      }),
    ),
  });
}

function fakeReplicateSucceeded(url: string): ReplicatePort {
  return stubReplicatePort({
    getPrediction: vi.fn(
      async (): Promise<PredictionDTO> => ({
        predictionId: "pred_1",
        status: "succeeded",
        output: [url],
        outputMedia: [
          {
            kind: "url",
            url,
            metadata: {
              contentType: "image/png",
              byteCount: null,
              truncated: false,
            },
          },
        ],
        error: null,
        logs: null,
        webUrl: null,
      }),
    ),
  });
}

function fakeCloudinaryUpload(): CloudinaryPort {
  return stubCloudinaryPort({
    ensureUpload: vi.fn(async (input) =>
      asset(
        input.publicId,
        "image",
        `https://res.cloudinary.com/demo/image/upload/v1/${input.publicId}.png`,
      ),
    ),
  });
}

function fakeCloudinaryAudioUpload(): CloudinaryPort {
  return stubCloudinaryPort({
    ensureUpload: vi.fn(async (input) =>
      asset(
        input.publicId,
        "video",
        `https://res.cloudinary.com/demo/video/upload/v1/${input.publicId}.mp3`,
      ),
    ),
  });
}

function fakeElevenLabsSpeechBase64(
  contentType: string,
  base64: string,
): ElevenLabsPort {
  return stubElevenLabsPort({
    createSpeech: vi.fn(async () => ({
      kind: "base64" as const,
      base64,
      metadata: {
        contentType,
        byteCount: Buffer.from(base64, "base64").byteLength,
        truncated: false,
      },
    })),
  });
}

describe("ai-media-pipeline composition", () => {
  it("persists generated image and narration through Cloudinary", async () => {
    const prediction = await createPredictionImpl(
      fakeCtx(),
      { version: "owner/model:version", input: { prompt: "A lunar greenhouse" } },
      { replicate: fakeReplicateCreating("pred_1") },
    );
    const completed = await awaitPredictionImpl(
      fakeCtx(),
      { predictionId: prediction.prediction.predictionId },
      { replicate: fakeReplicateSucceeded("https://replicate.delivery/image.png") },
    );
    const imageUrl = completed.prediction.outputMedia[0]!.url;

    const uploaded = await uploadAssetImpl(
      fakeCtx(),
      {
        publicId: "wave-4/lunar-greenhouse",
        resourceType: "image",
        source: { kind: "url", url: imageUrl },
      },
      { cloudinary: fakeCloudinaryUpload() },
    );

    const narration = await createSpeechImpl(
      fakeCtx(),
      { text: "A greenhouse on the Moon.", voiceId: "voice_1" },
      { elevenlabs: fakeElevenLabsSpeechBase64("audio/mpeg", "bmFycmF0aW9u") },
    );
    if (narration.media.kind !== "base64") {
      throw new Error("Expected bounded base64 narration");
    }

    const narrationAsset = await uploadAssetImpl(
      fakeCtx(),
      {
        publicId: "wave-4/lunar-greenhouse-narration",
        resourceType: "video",
        source: {
          kind: "dataUri",
          dataUri: `data:${narration.media.metadata.contentType};base64,${narration.media.base64}`,
          contentType: narration.media.metadata.contentType,
          byteCount: narration.media.metadata.byteCount!,
        },
      },
      { cloudinary: fakeCloudinaryAudioUpload() },
    );

    expect(uploaded.asset.secureUrl).toContain("cloudinary.com");
    expect(narrationAsset.asset.secureUrl).toContain("cloudinary.com");
  });
});
