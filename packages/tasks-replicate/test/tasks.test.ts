import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { createPredictionImpl } from "../src/createPrediction.js";
import { getPredictionImpl } from "../src/getPrediction.js";
import { awaitPredictionImpl } from "../src/awaitPrediction.js";
import { cancelPredictionImpl } from "../src/cancelPrediction.js";
import { createTrainingImpl } from "../src/createTraining.js";
import { getTrainingImpl } from "../src/getTraining.js";
import { awaitTrainingImpl } from "../src/awaitTraining.js";
import { cancelTrainingImpl } from "../src/cancelTraining.js";
import { uploadFileImpl } from "../src/uploadFile.js";
import { getFileImpl } from "../src/getFile.js";
import { deleteFileImpl } from "../src/deleteFile.js";
import { getModelImpl } from "../src/getModel.js";
import { replicateSdkPort, type ReplicateDeps, type ReplicatePort } from "../src/client.js";
import type {
  FileDTO,
  ModelDTO,
  PredictionDTO,
  ReplicateStatus,
  TrainingDTO,
} from "../src/types.js";

// --- Fixtures -------------------------------------------------------------

const prediction = (status: ReplicateStatus = "succeeded"): PredictionDTO => ({
  predictionId: "pred_1",
  status,
  output: status === "succeeded" ? ["https://cdn.replicate.com/out.png"] : null,
  outputMedia:
    status === "succeeded"
      ? [
          {
            kind: "url" as const,
            url: "https://cdn.replicate.com/out.png",
            metadata: { contentType: "image/png", byteCount: null, truncated: false },
          },
        ]
      : [],
  error: status === "failed" ? "boom" : null,
  logs: null,
  webUrl: "https://replicate.com/p/pred_1",
});

const training = (status: ReplicateStatus = "succeeded"): TrainingDTO => ({
  trainingId: "train_1",
  status,
  output: status === "succeeded" ? { version: "owner/model:abc" } : null,
  outputMedia: [],
  error: status === "failed" ? "boom" : null,
});

const file: FileDTO = {
  fileId: "file_1",
  name: "in.png",
  contentType: "image/png",
  byteCount: 3,
  url: "https://api.replicate.com/v1/files/file_1/download",
  expiresAt: "2026-07-14T00:00:00Z",
};

const model: ModelDTO = {
  owner: "stability-ai",
  name: "sdxl",
  description: "text to image",
  visibility: "public",
  latestVersionId: "abc123",
};

/** Full ReplicatePort with vi.fn stubs; override only what a test needs. */
function stubPort(overrides: Partial<ReplicatePort> = {}): ReplicatePort {
  return {
    createPrediction: vi.fn(async () => prediction()),
    getPrediction: vi.fn(async () => prediction()),
    cancelPrediction: vi.fn(async () => prediction("canceled")),
    createTraining: vi.fn(async () => training()),
    getTraining: vi.fn(async () => training()),
    cancelTraining: vi.fn(async () => training("canceled")),
    uploadFile: vi.fn(async () => file),
    getFile: vi.fn(async () => file),
    deleteFile: vi.fn(async () => undefined),
    getModel: vi.fn(async () => model),
    ...overrides,
  };
}

function fakeDeps(overrides: Partial<ReplicatePort> = {}): ReplicateDeps {
  return { replicate: stubPort(overrides) };
}

// --- Prediction lifecycle -------------------------------------------------

describe("replicate prediction lifecycle", () => {
  it("createPrediction delegates the exact input and wraps the DTO", async () => {
    const createPrediction = vi.fn(async () => prediction("starting"));
    const input = {
      version: "owner/model:v1",
      input: { prompt: "a cat", image: { kind: "url" as const, url: "https://x/y.png" } },
      webhookUrl: "https://hook",
      webhookEvents: ["completed" as const],
    };
    await expect(
      createPredictionImpl(fakeCtx(), input, fakeDeps({ createPrediction })),
    ).resolves.toEqual({ prediction: prediction("starting") });
    expect(createPrediction).toHaveBeenCalledWith(input);
  });

  it("getPrediction reads by id", async () => {
    const getPrediction = vi.fn(async () => prediction("processing"));
    const result = await getPredictionImpl(fakeCtx(), { predictionId: "pred_1" }, fakeDeps({ getPrediction }));
    expect(result.prediction.status).toBe("processing");
    expect(getPrediction).toHaveBeenCalledWith("pred_1");
  });

  it("awaitPrediction returns only for succeeded", async () => {
    const result = await awaitPredictionImpl(
      fakeCtx(),
      { predictionId: "pred_1" },
      fakeDeps({ getPrediction: vi.fn(async () => prediction("succeeded")) }),
    );
    expect(result.prediction.status).toBe("succeeded");
  });

  it("awaitPrediction re-polls while running", async () => {
    await expect(
      awaitPredictionImpl(
        fakeCtx(),
        { predictionId: "pred_1" },
        fakeDeps({ getPrediction: vi.fn(async () => prediction("processing")) }),
      ),
    ).rejects.toThrow(/still running/);
    await expect(
      awaitPredictionImpl(
        fakeCtx(),
        { predictionId: "pred_1" },
        fakeDeps({ getPrediction: vi.fn(async () => prediction("starting")) }),
      ),
    ).rejects.toThrow(/still running/);
  });

  it("awaitPrediction throws a terminal error for failed and canceled", async () => {
    await expect(
      awaitPredictionImpl(
        fakeCtx(),
        { predictionId: "pred_1" },
        fakeDeps({ getPrediction: vi.fn(async () => prediction("failed")) }),
      ),
    ).rejects.toThrow(/failed: boom/);
    await expect(
      awaitPredictionImpl(
        fakeCtx(),
        { predictionId: "pred_1" },
        fakeDeps({ getPrediction: vi.fn(async () => prediction("canceled")) }),
      ),
    ).rejects.toThrow(/was canceled/);
  });

  it("cancelPrediction delegates and returns the terminal object", async () => {
    const cancelPrediction = vi.fn(async () => prediction("canceled"));
    const result = await cancelPredictionImpl(
      fakeCtx(),
      { predictionId: "pred_1" },
      fakeDeps({ cancelPrediction }),
    );
    expect(result.prediction.status).toBe("canceled");
    expect(cancelPrediction).toHaveBeenCalledWith("pred_1");
  });
});

// --- Training lifecycle ---------------------------------------------------

describe("replicate training lifecycle", () => {
  it("createTraining passes owner, model, version, destination, input, webhook unchanged", async () => {
    const createTraining = vi.fn(async () => training("starting"));
    const input = {
      owner: "acme",
      model: "flux-lora",
      versionId: "v1",
      destination: "acme/flux-lora-out",
      input: { data: { kind: "url" as const, url: "https://x/data.zip" } },
      webhookUrl: "https://hook",
    };
    await expect(
      createTrainingImpl(fakeCtx(), input, fakeDeps({ createTraining })),
    ).resolves.toEqual({ training: training("starting") });
    expect(createTraining).toHaveBeenCalledWith(input);
  });

  it("getTraining reads by id", async () => {
    const getTraining = vi.fn(async () => training("processing"));
    const result = await getTrainingImpl(fakeCtx(), { trainingId: "train_1" }, fakeDeps({ getTraining }));
    expect(result.training.status).toBe("processing");
    expect(getTraining).toHaveBeenCalledWith("train_1");
  });

  it("awaitTraining returns only for succeeded and re-polls / fails otherwise", async () => {
    await expect(
      awaitTrainingImpl(
        fakeCtx(),
        { trainingId: "train_1" },
        fakeDeps({ getTraining: vi.fn(async () => training("succeeded")) }),
      ),
    ).resolves.toEqual({ training: training("succeeded") });
    await expect(
      awaitTrainingImpl(
        fakeCtx(),
        { trainingId: "train_1" },
        fakeDeps({ getTraining: vi.fn(async () => training("processing")) }),
      ),
    ).rejects.toThrow(/still running/);
    await expect(
      awaitTrainingImpl(
        fakeCtx(),
        { trainingId: "train_1" },
        fakeDeps({ getTraining: vi.fn(async () => training("failed")) }),
      ),
    ).rejects.toThrow(/failed: boom/);
    await expect(
      awaitTrainingImpl(
        fakeCtx(),
        { trainingId: "train_1" },
        fakeDeps({ getTraining: vi.fn(async () => training("canceled")) }),
      ),
    ).rejects.toThrow(/was canceled/);
  });

  it("cancelTraining delegates and returns the terminal object", async () => {
    const cancelTraining = vi.fn(async () => training("canceled"));
    const result = await cancelTrainingImpl(
      fakeCtx(),
      { trainingId: "train_1" },
      fakeDeps({ cancelTraining }),
    );
    expect(result.training.status).toBe("canceled");
    expect(cancelTraining).toHaveBeenCalledWith("train_1");
  });
});

// --- Files and model ------------------------------------------------------

describe("replicate files and model", () => {
  it("uploadFile delegates the source and options", async () => {
    const uploadFile = vi.fn(async () => file);
    const input = {
      source: { kind: "url" as const, url: "https://x/in.png" },
      name: "in.png",
      maxSourceBytes: 1024,
    };
    await expect(uploadFileImpl(fakeCtx(), input, fakeDeps({ uploadFile }))).resolves.toEqual({ file });
    expect(uploadFile).toHaveBeenCalledWith(input);
  });

  it("getFile reads by id", async () => {
    const getFile = vi.fn(async () => file);
    await expect(getFileImpl(fakeCtx(), { fileId: "file_1" }, fakeDeps({ getFile }))).resolves.toEqual({
      file,
    });
    expect(getFile).toHaveBeenCalledWith("file_1");
  });

  it("deleteFile returns a normalized deleted marker and repeats idempotently", async () => {
    const deleteFile = vi.fn(async () => undefined);
    const deps = fakeDeps({ deleteFile });
    await expect(deleteFileImpl(fakeCtx(), { fileId: "file_1" }, deps)).resolves.toEqual({
      fileId: "file_1",
      deleted: true,
    });
    await expect(deleteFileImpl(fakeCtx(), { fileId: "file_1" }, deps)).resolves.toEqual({
      fileId: "file_1",
      deleted: true,
    });
    expect(deleteFile).toHaveBeenCalledTimes(2);
  });

  it("getModel reads by owner and name", async () => {
    const getModel = vi.fn(async () => model);
    await expect(getModelImpl(fakeCtx(), { owner: "stability-ai", name: "sdxl" }, fakeDeps({ getModel })))
      .resolves.toEqual({ model });
    expect(getModel).toHaveBeenCalledWith("stability-ai", "sdxl");
  });
});

// --- Default SDK-backed port ----------------------------------------------

describe("replicateSdkPort", () => {
  it("constructs without a token and does not throw at construction", () => {
    expect(() => replicateSdkPort({ env: {} })).not.toThrow();
  });

  it("reports the missing token on the first call, lazily", async () => {
    const port = replicateSdkPort({ env: {} });
    await expect(port.getModel("a", "b")).rejects.toThrow(/REPLICATE_API_TOKEN/);
  });

  it("converts MediaSource input to URLs and maps a prediction result", async () => {
    let sentBody: Record<string, unknown> | undefined;
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      const href = typeof url === "string" ? url : url.toString();
      if (href.endsWith("/v1/predictions") && init?.method === "POST") {
        sentBody = JSON.parse(init.body as string);
      }
      return new Response(
        JSON.stringify({
          id: "pred_1",
          status: "starting",
          output: null,
          urls: { web: "https://replicate.com/p/pred_1" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const port = replicateSdkPort({ token: "r8_x", fetchImpl });
    const dto = await port.createPrediction({
      version: "owner/model:v1",
      input: { prompt: "a cat", image: { kind: "url", url: "https://cdn/x.png" } },
    });
    expect(dto.predictionId).toBe("pred_1");
    expect(dto.status).toBe("starting");
    expect((sentBody?.input as Record<string, unknown>).image).toBe("https://cdn/x.png");
  });

  it("extracts every nested HTTPS URL into outputMedia", async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({
          id: "pred_2",
          status: "succeeded",
          output: {
            image: "https://cdn.replicate.com/a.png",
            frames: ["https://cdn.replicate.com/b.mp4", "not a url"],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;
    const port = replicateSdkPort({ token: "r8_x", fetchImpl });
    const dto = await port.getPrediction("pred_2");
    expect(dto.outputMedia.map((m) => m.url)).toEqual([
      "https://cdn.replicate.com/a.png",
      "https://cdn.replicate.com/b.mp4",
    ]);
    expect(dto.outputMedia[0].metadata.contentType).toBe("image/png");
  });

  it("rejects an upload source above maxSourceBytes before any SDK call", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response("{}", { status: 200 }),
    ) as unknown as typeof fetch;
    const port = replicateSdkPort({ token: "r8_x", fetchImpl });
    // A 3-byte data URI ("AAAA" base64 => 3 bytes) with a 1-byte cap.
    await expect(
      port.uploadFile({
        source: {
          kind: "dataUri",
          dataUri: "data:image/png;base64,AAAA",
          contentType: "image/png",
          byteCount: 3,
        },
        maxSourceBytes: 1,
      }),
    ).rejects.toThrow();
  });
});
