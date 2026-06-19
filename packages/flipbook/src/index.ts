import {
  read,
  VK_FORMAT_R8G8B8A8_SRGB,
  VK_FORMAT_R8G8B8A8_UNORM,
  VK_FORMAT_UNDEFINED
} from "ktx-parse";
import {
  DataTexture,
  DoubleSide,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  NoColorSpace,
  PlaneGeometry,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
  UnsignedByteType,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Group,
  type Material,
  type Scene,
  type WebGLRenderer
} from "three";

export type BillboardMode = "spherical" | "cylindrical" | "none";
export type FlipbookOrigin =
  | "center"
  | "bottom-center"
  | "bottom"
  | "top-center"
  | "top"
  | "left-center"
  | "left"
  | "right-center"
  | "right"
  | "bottom-left"
  | "bottom-right"
  | "top-left"
  | "top-right"
  | { x: number; y: number };

export type FlipbookMetadata = {
  aspectRatio: number;
  billboard: BillboardMode;
  columns: number;
  duration: number;
  rows: number;
  frames: number;
  playbackRate: number;
};

export type BillboardOption = BillboardMode | "y" | "y-axis" | boolean;

export type FlipbookOptions = {
  autoBillboard?: boolean;
  autoPlay?: boolean;
  billboard?: BillboardOption;
  height?: number;
  ktx2Loader?: FlipbookKtx2Loader;
  loop?: boolean;
  opacity?: number;
  origin?: FlipbookOrigin;
  playbackRate?: number;
  randomStart?: boolean;
};

type FlipbookSource = {
  texture: Texture;
  metadata: FlipbookMetadata;
};

export type FlipbookKtx2Loader = {
  parse(
    buffer: ArrayBuffer,
    onLoad: (texture: Texture) => void,
    onError?: (error: unknown) => void
  ): unknown;
};

const DEFAULT_METADATA: FlipbookMetadata = {
  aspectRatio: 1,
  billboard: "spherical",
  columns: 1,
  duration: 1 / 24,
  rows: 1,
  frames: 1,
  playbackRate: 1
};

export class Flipbook extends Mesh<PlaneGeometry, MeshBasicMaterial> {
  metadata = DEFAULT_METADATA;
  billboard: BillboardMode;
  playbackRate: number;
  loop: boolean;
  playing: boolean;
  ready: Promise<this> = Promise.resolve(this);
  frame = 0;
  static ktx2Loader: FlipbookKtx2Loader | null = null;

  #elapsed = 0;
  #height: number;
  #billboardOverride: BillboardMode | undefined;
  #cameraWorldPosition = new Vector3();
  #origin: { x: number; y: number };
  #ktx2Loader: FlipbookKtx2Loader | null;
  #playbackRateOverride: number | undefined;
  #randomStart: boolean;
  #worldPosition = new Vector3();

  constructor(url?: string, options?: FlipbookOptions);
  constructor(options?: FlipbookOptions);
  constructor(urlOrOptions: string | FlipbookOptions = {}, options: FlipbookOptions = {}) {
    const url = typeof urlOrOptions === "string" ? urlOrOptions : undefined;
    const resolvedOptions = typeof urlOrOptions === "string" ? options : urlOrOptions;
    const height = resolvedOptions.height ?? 1;
    const texture = createEmptyTexture();
    const material = new MeshBasicMaterial({
      map: texture,
      opacity: resolvedOptions.opacity ?? 1,
      transparent: true,
      depthWrite: false,
      side: DoubleSide
    });

    const origin = readOrigin(resolvedOptions.origin);

    super(createGeometry(height, DEFAULT_METADATA.aspectRatio, origin), material);

    this.#height = height;
    this.#origin = origin;
    this.#ktx2Loader = resolvedOptions.ktx2Loader ?? null;
    this.#billboardOverride = readBillboardOption(
      resolvedOptions.billboard ?? resolvedOptions.autoBillboard
    );
    this.billboard = this.#billboardOverride ?? DEFAULT_METADATA.billboard;
    this.#playbackRateOverride = resolvedOptions.playbackRate;
    this.playbackRate = this.#playbackRateOverride ?? DEFAULT_METADATA.playbackRate;
    this.loop = resolvedOptions.loop ?? true;
    this.playing = resolvedOptions.autoPlay ?? true;
    this.#randomStart = resolvedOptions.randomStart ?? true;

    this.#enableBillboard();
    this.setFrame(0);

    if (url) this.ready = this.load(url);
  }

  static setKtx2Loader(loader: FlipbookKtx2Loader | null): void {
    Flipbook.ktx2Loader = loader;
  }

  async load(url: string): Promise<this> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Unable to load flipbook: ${response.status} ${url}`);
    return this.setDataAsync(new Uint8Array(await response.arrayBuffer()));
  }

  setData(data: Uint8Array): this {
    return this.setSource(parseUncompressedSource(data));
  }

  async setDataAsync(data: Uint8Array): Promise<this> {
    return this.setSource(await parseSource(data, this.#ktx2Loader ?? Flipbook.ktx2Loader));
  }

  setSource(source: FlipbookSource): this {
    this.metadata = source.metadata;
    this.billboard = this.#billboardOverride ?? source.metadata.billboard;
    this.playbackRate = this.#playbackRateOverride ?? source.metadata.playbackRate;

    this.material.map?.dispose();
    this.material.map = source.texture;
    this.material.needsUpdate = true;

    this.geometry.dispose();
    this.geometry = createGeometry(this.#height, source.metadata.aspectRatio, this.#origin);

    return this.#reset(this.#randomStart && this.playing && this.loop);
  }

  reset(): this {
    return this.#reset(false);
  }

  play(): this {
    this.playing = true;
    return this;
  }

  stop(): this {
    this.playing = false;
    return this;
  }

  restart(): this {
    return this.reset().play();
  }

  setFrame(frame: number): this {
    this.frame = wrapFrame(frame, this.metadata.frames, this.loop);

    const texture = this.material.map;
    if (!texture) return this;

    const column = this.frame % this.metadata.columns;
    const row = Math.floor(this.frame / this.metadata.columns);

    texture.offset.set(
      column / this.metadata.columns,
      1 - (row + 1) / this.metadata.rows
    );

    return this;
  }

  update(deltaSeconds: number): this {
    if (!this.playing || this.playbackRate <= 0) return this;

    this.#elapsed += deltaSeconds;

    const normalizedTime =
      (this.#elapsed * this.playbackRate) / this.metadata.duration;
    const nextFrame = Math.floor(normalizedTime * this.metadata.frames);
    if (!this.loop && nextFrame >= this.metadata.frames) {
      this.setFrame(this.metadata.frames - 1);
      this.playing = false;
      return this;
    }

    if (nextFrame !== this.frame) this.setFrame(nextFrame);

    return this;
  }

  get texture(): Texture | null {
    return this.material.map;
  }

  #reset(randomize: boolean): this {
    this.#elapsed = randomize ? Math.random() * this.metadata.duration : 0;
    const normalizedTime =
      (this.#elapsed * this.playbackRate) / this.metadata.duration;
    return this.setFrame(Math.floor(normalizedTime * this.metadata.frames));
  }

  #enableBillboard(): void {
    this.onBeforeRender = (
      _renderer: WebGLRenderer,
      _scene: Scene,
      camera: Camera,
      _geometry: BufferGeometry,
      _material: Material,
      _group: Group
    ) => {
      if (this.billboard === "none") return;

      if (this.billboard === "spherical") {
        this.quaternion.copy(camera.quaternion);
        return;
      }

      camera.getWorldPosition(this.#cameraWorldPosition);
      this.getWorldPosition(this.#worldPosition);
      this.rotation.y = Math.atan2(
        this.#cameraWorldPosition.x - this.#worldPosition.x,
        this.#cameraWorldPosition.z - this.#worldPosition.z
      );
    };
  }
}

export { Flipbook as FlipbookMesh };

async function parseSource(
  data: Uint8Array,
  ktx2Loader: FlipbookKtx2Loader | null
): Promise<FlipbookSource> {
  const container = read(data);

  if (container.vkFormat === VK_FORMAT_UNDEFINED) {
    if (!ktx2Loader) {
      throw new Error(
        "Flipbook KTX2 uses Basis compression. Configure a Three.js KTX2Loader with Flipbook.setKtx2Loader(loader) or pass { ktx2Loader }."
      );
    }

    const metadata = readMetadata(container.keyValue, container.pixelWidth, container.pixelHeight);
    const texture = await parseCompressedTexture(ktx2Loader, data);
    applyFlipbookTextureSettings(texture, metadata);
    return { texture, metadata };
  }

  return parseUncompressedContainer(container);
}

function parseUncompressedSource(data: Uint8Array): FlipbookSource {
  return parseUncompressedContainer(read(data));
}

function parseUncompressedContainer(container: ReturnType<typeof read>): FlipbookSource {
  if (
    container.vkFormat !== VK_FORMAT_R8G8B8A8_SRGB &&
    container.vkFormat !== VK_FORMAT_R8G8B8A8_UNORM
  ) {
    throw new Error("Flipbook KTX2 must be uncompressed R8G8B8A8 or Basis-compressed KTX2.");
  }

  const level = container.levels[0];
  if (!level) throw new Error("Flipbook KTX2 has no image data.");

  const metadata = readMetadata(container.keyValue, container.pixelWidth, container.pixelHeight);
  const texture = new DataTexture(
    level.levelData,
    container.pixelWidth,
    container.pixelHeight,
    RGBAFormat,
    UnsignedByteType
  );

  texture.colorSpace =
    container.vkFormat === VK_FORMAT_R8G8B8A8_SRGB ? SRGBColorSpace : NoColorSpace;
  applyFlipbookTextureSettings(texture, metadata);

  return { texture, metadata };
}

function parseCompressedTexture(loader: FlipbookKtx2Loader, data: Uint8Array): Promise<Texture> {
  return new Promise((resolve, reject) => {
    const buffer = new Uint8Array(data).buffer;
    loader.parse(buffer, resolve, reject);
  });
}

function applyFlipbookTextureSettings(texture: Texture, metadata: FlipbookMetadata): void {
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.repeat.set(1 / metadata.columns, 1 / metadata.rows);
  texture.needsUpdate = true;
}

function createEmptyTexture(): DataTexture {
  const texture = new DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1);
  texture.needsUpdate = true;
  return texture;
}

function createGeometry(
  height: number,
  aspectRatio: number,
  origin: { x: number; y: number }
): PlaneGeometry {
  const width = height * aspectRatio;
  const geometry = new PlaneGeometry(width, height);

  geometry.translate((0.5 - origin.x) * width, (0.5 - origin.y) * height, 0);

  return geometry;
}

function readOrigin(origin: FlipbookOrigin = "center"): { x: number; y: number } {
  if (typeof origin !== "string") return origin;

  switch (origin) {
    case "center":
      return { x: 0.5, y: 0.5 };
    case "bottom":
    case "bottom-center":
      return { x: 0.5, y: 0 };
    case "top":
    case "top-center":
      return { x: 0.5, y: 1 };
    case "left":
    case "left-center":
      return { x: 0, y: 0.5 };
    case "right":
    case "right-center":
      return { x: 1, y: 0.5 };
    case "bottom-left":
      return { x: 0, y: 0 };
    case "bottom-right":
      return { x: 1, y: 0 };
    case "top-left":
      return { x: 0, y: 1 };
    case "top-right":
      return { x: 1, y: 1 };
  }
}

function readMetadata(
  keyValue: Record<string, string | Uint8Array>,
  width: number,
  height: number
): FlipbookMetadata {
  const columns = requireIntegerKey(keyValue, "flipbook.columns");
  const rows = requireIntegerKey(keyValue, "flipbook.rows");
  const aspectRatio =
    readNumberKey(keyValue, "flipbook.aspectRatio") ?? (width / columns) / (height / rows);
  const billboard = readBillboardKey(keyValue, "flipbook.billboard") ?? "spherical";
  const duration = readNumberKey(keyValue, "flipbook.duration") ?? (columns * rows) / 24;
  const frames = readIntegerKey(keyValue, "flipbook.frames") ?? columns * rows;
  const playbackRate = readNumberKey(keyValue, "flipbook.playbackRate") ?? 1;

  if (frames > columns * rows) {
    throw new Error("flipbook.frames cannot exceed columns * rows.");
  }

  return { aspectRatio, billboard, columns, duration, rows, frames, playbackRate };
}

function readIntegerKey(
  keyValue: Record<string, string | Uint8Array>,
  key: string
): number | undefined {
  const value = readTextKey(keyValue, key);
  if (value === undefined) return undefined;

  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${key} must be a positive integer.`);
  }

  return parsed;
}

function requireIntegerKey(
  keyValue: Record<string, string | Uint8Array>,
  key: string
): number {
  const value = readIntegerKey(keyValue, key);
  if (value === undefined) throw new Error(`Missing ${key}.`);
  return value;
}

function readNumberKey(
  keyValue: Record<string, string | Uint8Array>,
  key: string
): number | undefined {
  const value = readTextKey(keyValue, key);
  if (value === undefined) return undefined;

  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${key} must be a positive number.`);
  }

  return parsed;
}

function readTextKey(
  keyValue: Record<string, string | Uint8Array>,
  key: string
): string | undefined {
  const value = keyValue[key];
  if (typeof value === "string") return value;
  if (value instanceof Uint8Array) return new TextDecoder().decode(value).replace(/\0$/, "");
  return undefined;
}

function readBillboardKey(
  keyValue: Record<string, string | Uint8Array>,
  key: string
): BillboardMode | undefined {
  const value = readTextKey(keyValue, key);
  if (value === undefined) return undefined;
  return readBillboardMode(value);
}

function readBillboardOption(option: BillboardOption | undefined): BillboardMode | undefined {
  if (option === undefined) return undefined;
  if (option === true) return "spherical";
  if (option === false) return "none";
  return readBillboardMode(option);
}

function readBillboardMode(value: string): BillboardMode {
  switch (value) {
    case "spherical":
      return "spherical";
    case "cylindrical":
    case "y":
    case "y-axis":
      return "cylindrical";
    case "none":
      return "none";
    default:
      throw new Error(`Unknown billboard mode: ${value}.`);
  }
}

function wrapFrame(frame: number, frames: number, loop: boolean): number {
  if (!loop) return Math.min(Math.max(0, Math.floor(frame)), frames - 1);

  const wholeFrame = Math.floor(frame);
  return ((wholeFrame % frames) + frames) % frames;
}
