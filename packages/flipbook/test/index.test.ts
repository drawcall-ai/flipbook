import {
  createDefaultContainer,
  VK_FORMAT_R8G8B8A8_SRGB,
  VK_FORMAT_UNDEFINED,
  write
} from "ktx-parse";
import { describe, expect, it, vi } from "vitest";
import { Flipbook, FlipbookMesh } from "../src/index.js";

describe("Flipbook", () => {
  it("reads metadata from KTX2 key/value pairs", () => {
    const data = makeKtx2();
    const flipbook = new Flipbook({ autoBillboard: false }).setData(data);

    expect(flipbook.metadata).toEqual({
      aspectRatio: 2,
      billboard: "cylindrical",
      columns: 2,
      duration: 1,
      rows: 1,
      frames: 2,
      playbackRate: 1
    });
    expect(flipbook.texture?.repeat.x).toBe(0.5);
    expect(flipbook.texture?.repeat.y).toBe(1);
  });

  it("moves texture offsets instead of rebuilding geometry", () => {
    const mesh = new Flipbook({ autoBillboard: false }).setData(makeKtx2());

    mesh.setFrame(1);

    expect(mesh.texture?.offset.x).toBe(0.5);
    expect(mesh.texture?.offset.y).toBe(0);
    expect(mesh.geometry.parameters.width).toBe(2);
  });

  it("uses KTX2 playbackRate by default and allows an option override", () => {
    expect(new Flipbook({ autoBillboard: false }).setData(makeKtx2()).playbackRate).toBe(1);
    expect(new Flipbook({ autoBillboard: false, playbackRate: 0.5 }).setData(makeKtx2()).playbackRate).toBe(0.5);
  });

  it("uses KTX2 billboard mode by default and allows option aliases", () => {
    expect(new Flipbook().setData(makeKtx2()).billboard).toBe("cylindrical");
    expect(new Flipbook({ billboard: "spherical" }).setData(makeKtx2()).billboard).toBe("spherical");
    expect(new Flipbook({ billboard: "y" }).billboard).toBe("cylindrical");
    expect(new Flipbook({ billboard: false }).billboard).toBe("none");
    expect(new Flipbook({ autoBillboard: false }).billboard).toBe("none");
  });

  it("keeps texture alpha transparent and multiplies it with material opacity", () => {
    const mesh = new Flipbook({
      autoBillboard: false,
      opacity: 0.4
    }).setData(makeKtx2());

    expect(mesh.material.transparent).toBe(true);
    expect(mesh.material.opacity).toBe(0.4);
  });

  it("supports a bottom-center origin", () => {
    const mesh = new Flipbook({
      autoBillboard: false,
      origin: "bottom-center"
    }).setData(makeKtx2());

    mesh.geometry.computeBoundingBox();

    expect(mesh.geometry.boundingBox?.min.x).toBe(-1);
    expect(mesh.geometry.boundingBox?.max.x).toBe(1);
    expect(mesh.geometry.boundingBox?.min.y).toBe(0);
    expect(mesh.geometry.boundingBox?.max.y).toBe(1);
  });

  it("restarts playback from the first frame", () => {
    const mesh = new Flipbook({ autoBillboard: false, loop: false }).setData(makeKtx2());

    mesh.update(1);
    mesh.restart();

    expect(mesh.frame).toBe(0);
    expect(mesh.playing).toBe(true);
  });

  it("treats playbackRate as a multiplier over duration", () => {
    const normal = new Flipbook({ autoBillboard: false, loop: false }).setData(makeKtx2());
    const halfSpeed = new Flipbook({
      autoBillboard: false,
      loop: false,
      playbackRate: 0.5
    }).setData(makeKtx2());

    normal.update(0.5);
    halfSpeed.update(0.5);

    expect(normal.frame).toBe(1);
    expect(halfSpeed.frame).toBe(0);

    halfSpeed.update(0.5);

    expect(halfSpeed.frame).toBe(1);
  });

  it("randomizes the start time for autoplaying looped flipbooks", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.75);

    try {
      const mesh = new Flipbook({ autoBillboard: false }).setData(makeKtx2());

      expect(mesh.frame).toBe(1);
    } finally {
      random.mockRestore();
    }
  });

  it("allows random start to be disabled", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.75);

    try {
      const mesh = new Flipbook({
        autoBillboard: false,
        randomStart: false
      }).setData(makeKtx2());

      expect(mesh.frame).toBe(0);
    } finally {
      random.mockRestore();
    }
  });

  it("stops on the last frame when looping is disabled", () => {
    const mesh = new Flipbook({ autoBillboard: false, loop: false }).setData(makeKtx2());

    mesh.update(1);

    expect(mesh.frame).toBe(1);
    expect(mesh.playing).toBe(false);
  });

  it("exports FlipbookMesh as an alias", () => {
    expect(new FlipbookMesh({ autoBillboard: false })).toBeInstanceOf(Flipbook);
  });

  it("requires a KTX2Loader for Basis-compressed KTX2 data", async () => {
    const mesh = new Flipbook({ autoBillboard: false });

    await expect(mesh.setDataAsync(makeKtx2({ vkFormat: VK_FORMAT_UNDEFINED }))).rejects.toThrow(
      /KTX2Loader/
    );
  });
});

function makeKtx2(options: { vkFormat?: number } = {}): Uint8Array {
  const container = createDefaultContainer();
  const pixels = new Uint8Array([
    255, 0, 0, 255,
    0, 255, 0, 255,
    0, 0, 255, 255,
    255, 255, 255, 255
  ]);

  container.vkFormat = options.vkFormat ?? VK_FORMAT_R8G8B8A8_SRGB;
  container.typeSize = 1;
  container.pixelWidth = 2;
  container.pixelHeight = 2;
  container.levelCount = 1;
  container.levels = [{ levelData: pixels, uncompressedByteLength: pixels.byteLength }];
  container.keyValue = {
    "flipbook.aspectRatio": "2",
    "flipbook.billboard": "cylindrical",
    "flipbook.columns": "2",
    "flipbook.duration": "1",
    "flipbook.rows": "1",
    "flipbook.playbackRate": "1"
  };
  container.dataFormatDescriptor[0].bytesPlane[0] = 4;

  return write(container);
}
