import { Flipbook } from "@drawcall/flipbook";
import "./style.css";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Raycaster,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer
} from "three";

const sceneCanvas = document.querySelector<HTMLCanvasElement>("#scene");
if (!sceneCanvas) throw new Error("Missing scene canvas.");
const canvas: HTMLCanvasElement = sceneCanvas;

const renderer = new WebGLRenderer({ antialias: true, alpha: false, canvas });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.78;

const scene = new Scene();
scene.background = new Color(0x070605);
scene.add(new AmbientLight(0x2a2018, 0.08));

const textureLoader = new TextureLoader();
const floorY = 0;
const roomWidth = 5.2;
const roomDepth = 5.2;
const roomHeight = 2.7;
const wallZ = -roomDepth * 0.5;
const wallX = roomWidth * 0.5;

const stoneFloor = createStoneMaterial(3.5, 3.5);
const stoneWall = createStoneMaterial(3.5, 1.8);
const stoneCeiling = createStoneMaterial(3, 3);
const woodMaterial = new MeshPhysicalMaterial({
  color: 0x3b2416,
  roughness: 0.82,
  metalness: 0.05
});
const ironMaterial = new MeshPhysicalMaterial({
  color: 0x171513,
  roughness: 0.62,
  metalness: 0.75
});
const emberMaterial = new MeshBasicMaterial({ color: 0xff8c32 });

addRoom();

const hitPlane = new Mesh(
  new PlaneGeometry(roomWidth, roomDepth),
  new MeshBasicMaterial({ visible: false })
);
hitPlane.rotation.x = -Math.PI / 2;
hitPlane.position.y = floorY + 0.01;
scene.add(hitPlane);

const camera = new PerspectiveCamera(45, 1, 0.1, 100);
camera.position.set(0.35, 1.35, 4.35);
const target = new Vector3(0, 1.0, -0.35);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxDistance = 7;
controls.maxPolarAngle = Math.PI * 0.48;
controls.minDistance = 1.8;
controls.target.copy(target);
const pointer = new Vector2();
const raycaster = new Raycaster();
let lastTime = 0;
let explosionFlash = 0;

const torchPositions = [
  new Vector3(-1.85, floorY, -1.75),
  new Vector3(1.85, floorY, -1.75),
  new Vector3(-1.85, floorY, 0.65),
  new Vector3(1.85, floorY, 0.65)
];
const flames = torchPositions.map((position) => addTorch(position));

const explosionHeight = 1;
const explosion = new Flipbook("/explosion.ktx2", {
  autoPlay: false,
  height: explosionHeight,
  loop: false,
  opacity: 1
});
explosion.visible = false;
scene.add(explosion);

const explosionLight = new PointLight(0xffb05a, 0, 7.5, 1.4);
explosionLight.castShadow = true;
explosionLight.shadow.mapSize.set(1024, 1024);
explosionLight.shadow.bias = -0.002;
scene.add(explosionLight);

await Promise.all([explosion.ready, ...flames.map((flame) => flame.ready)]);

canvas.addEventListener("pointerdown", spawnExplosion);
window.addEventListener("resize", resize);
resize();
renderer.setAnimationLoop(render);

function addRoom(): void {
  const floor = new Mesh(withUv2(new PlaneGeometry(roomWidth, roomDepth)), stoneFloor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = floorY;
  floor.receiveShadow = true;
  scene.add(floor);

  const backWall = new Mesh(withUv2(new PlaneGeometry(roomWidth, roomHeight)), stoneWall);
  backWall.position.set(0, roomHeight * 0.5, wallZ);
  backWall.receiveShadow = true;
  scene.add(backWall);

  const leftWall = new Mesh(withUv2(new PlaneGeometry(roomDepth, roomHeight)), stoneWall);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-wallX, roomHeight * 0.5, 0);
  leftWall.receiveShadow = true;
  scene.add(leftWall);

  const rightWall = new Mesh(withUv2(new PlaneGeometry(roomDepth, roomHeight)), stoneWall);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(wallX, roomHeight * 0.5, 0);
  rightWall.receiveShadow = true;
  scene.add(rightWall);

  const ceiling = new Mesh(withUv2(new PlaneGeometry(roomWidth, roomDepth)), stoneCeiling);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = roomHeight;
  ceiling.receiveShadow = true;
  scene.add(ceiling);
}

function addTorch(position: Vector3): Flipbook {
  const post = new Mesh(new CylinderGeometry(0.045, 0.06, 0.85, 12), woodMaterial);
  post.position.set(position.x, position.y + 0.425, position.z);
  post.castShadow = true;
  post.receiveShadow = true;
  scene.add(post);

  const head = new Mesh(new CylinderGeometry(0.13, 0.095, 0.14, 16), ironMaterial);
  head.position.set(position.x, position.y + 0.9, position.z);
  head.castShadow = true;
  head.receiveShadow = true;
  scene.add(head);

  const bracket = new Mesh(new BoxGeometry(0.34, 0.045, 0.045), ironMaterial);
  bracket.position.set(position.x, position.y + 0.62, position.z);
  bracket.castShadow = true;
  bracket.receiveShadow = true;
  scene.add(bracket);

  const ember = new Mesh(new SphereGeometry(0.055, 12, 8), emberMaterial);
  ember.position.set(position.x, position.y + 0.99, position.z);
  scene.add(ember);

  const light = new PointLight(0xff8b3d, 3.2, 4.4, 1.7);
  light.position.set(position.x, position.y + 1.0, position.z);
  light.castShadow = true;
  light.shadow.mapSize.set(512, 512);
  light.shadow.bias = -0.003;
  scene.add(light);

  const flame = new Flipbook("/flame.ktx2", {
    height: 0.6,
    opacity: 0.92,
    origin: "bottom-center",
    playbackRate: 0.8
  });
  flame.position.set(position.x, position.y + 0.94, position.z);
  scene.add(flame);

  return flame;
}

function createStoneMaterial(repeatX: number, repeatY: number): MeshPhysicalMaterial {
  const baseColor = loadTexture("/stone-bricks-wall-04_baseColor.png", repeatX, repeatY);
  baseColor.colorSpace = SRGBColorSpace;

  return new MeshPhysicalMaterial({
    map: baseColor,
    normalMap: loadTexture("/stone-bricks-wall-04_normal.png", repeatX, repeatY),
    roughnessMap: loadTexture("/stone-bricks-wall-04_roughness.png", repeatX, repeatY),
    aoMap: loadTexture("/stone-bricks-wall-04_ambientOcclusion.png", repeatX, repeatY),
    color: 0x8a8175,
    roughness: 0.9,
    metalness: 0
  });
}

function loadTexture(url: string, repeatX: number, repeatY: number): Texture {
  const texture = textureLoader.load(url);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  return texture;
}

function withUv2<T extends BufferGeometry>(geometry: T): T {
  geometry.setAttribute("uv2", geometry.getAttribute("uv"));
  return geometry;
}

function resize(): void {
  const { clientWidth, clientHeight } = canvas;
  renderer.setSize(clientWidth, clientHeight, false);
  camera.aspect = clientWidth / clientHeight;
  camera.updateProjectionMatrix();
}

function render(timeMs: number): void {
  const elapsed = timeMs / 1000;
  const delta = lastTime === 0 ? 0 : Math.min(elapsed - lastTime, 0.1);

  lastTime = elapsed;
  controls.update();

  for (const flame of flames) flame.update(delta);
  explosion.update(delta);
  if (!explosion.playing && explosion.frame === explosion.metadata.frames - 1) {
    explosion.visible = false;
  }
  explosionFlash = Math.max(0, explosionFlash - delta * 3.2);
  explosionLight.intensity = explosionFlash * 80;

  renderer.render(scene, camera);
}

function spawnExplosion(event: PointerEvent): void {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);

  const hit = raycaster.intersectObject(hitPlane, false)[0];
  if (!hit) return;

  explosion.position.set(hit.point.x, hit.point.y + explosionHeight / 2, hit.point.z);
  explosionLight.position.set(hit.point.x, hit.point.y + 0.8, hit.point.z);
  explosionFlash = 1;
  explosion.visible = true;
  explosion.restart();
}
