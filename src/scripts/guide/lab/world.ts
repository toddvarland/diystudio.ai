import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { CircuitReport, CircuitState } from "../types";
import { LabAudio } from "./audio";
import {
  BOARD_DEPTH,
  BOARD_FACE_DEPTH,
  BOARD_FACE_WIDTH,
  BOARD_WIDTH,
  HOLE_PITCH,
  holePosition,
  holeX,
  holeZ,
  isDualBoard,
  secondBoardOffset,
  type HoleRow,
} from "./grid";
import {
  clearHelperPins,
  cloneLayout,
  DEFAULT_LAYOUT,
  ESP32_HEADER,
  PIN_OFFSETS,
  applyEspGeometry,
  registerHelperPins,
  espHeaderZ,
  nextSeatedRotation,
  snapPoseToHoles,
  worldFromLocal,
  type Layout,
} from "./layout";
import { breadboardTexture, fitLabelSprite, labelTexture, matTexture, psuTexture, scopeTexture, shortenLabel, woodTexture } from "./textures";

export interface PinMeta {
  id: string;
  label: string;
  part: string;
  position: THREE.Vector3;
}

export interface LabCallbacks {
  onPin: (pinId: string) => void;
  onPart: (partId: string) => void;
  onWire: (wireId: string) => void;
  onHover: (label: string | null) => void;
  onBreadboard?: (x: number, z: number) => void;
  onLayout?: (layout: Layout) => void;
  onPointerHit?: (kind: string | null) => void;
}

export interface LabHandle {
  sync: (
    circuit: CircuitState,
    report: CircuitReport,
    selectedPin: string | null,
    hvacLocked: boolean,
    wiringMode?: boolean,
  ) => void;
  setPreset: (name: string) => void;
  frameBench: () => void;
  resize: () => void;
  setRepositionMode: (on: boolean) => void;
  selectPart: (partId: string | null) => void;
  rotateSelected: () => void;
  nudgeSelected: (dx: number, dz: number) => void;
  resetLayout: () => void;
  applyComponents: (components: Record<string, BenchComponent>) => void;
  setHelpers: (helpers: HelperPart[], layout?: Layout) => void;
  setRemoved: (ids: string[]) => void;
  setDualBoard: (on: boolean, rowSpan?: number) => void;
  getLayout: () => Layout;
  setLayout: (next: Layout) => void;
  dispose: () => void;
}

export interface HelperPart {
  id: string;
  name: string;
  kind: string;
  pins: Array<{ id: string; label: string; col: number; row: string }>;
}

export interface BenchComponent {
  name: string;
  source?: unknown;
  confidence?: unknown;
  userReplaced?: boolean;
  specs?: {
    logicVoltage?: string;
    pinCount?: number;
    rowSpan?: number;
    resistanceOhms?: number;
    ledColor?: string;
    pcbColor?: string;
    autoDirection?: boolean;
  };
}

const PRESETS: Record<string, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  lab: { pos: new THREE.Vector3(0.62, 1.38, 1.12), target: new THREE.Vector3(0, 0.84, 0.04) },
  overhead: { pos: new THREE.Vector3(0.02, 2.2, 0.55), target: new THREE.Vector3(0, 0.86, 0) },
  esp32: { pos: new THREE.Vector3(DEFAULT_LAYOUT.esp32.x, 1.22, 0.58), target: new THREE.Vector3(DEFAULT_LAYOUT.esp32.x, 0.9, 0) },
  max485: { pos: new THREE.Vector3(DEFAULT_LAYOUT.max485.x + 0.14, 1.2, 0.7), target: new THREE.Vector3(DEFAULT_LAYOUT.max485.x, 0.9, DEFAULT_LAYOUT.max485.z) },
  meter: { pos: new THREE.Vector3(0.0, 1.7, 1.45), target: new THREE.Vector3(0.0, 1.02, -0.55) },
};

export const LAB_PINS: PinMeta[] = [
  pin("esp32.3v3", "3V3", "esp32", 0, 0.858, 0),
  pin("esp32.gnd", "GND", "esp32", 0, 0.858, 0),
  pin("esp32.vin", "VIN", "esp32", 0, 0.858, 0),
  pin("esp32.gpio2", "GPIO2", "esp32", 0, 0.858, 0),
  pin("esp32.gpio4", "GPIO4", "esp32", 0, 0.858, 0),
  pin("esp32.gpio16", "GPIO16 RX", "esp32", 0, 0.858, 0),
  pin("esp32.gpio17", "GPIO17 TX", "esp32", 0, 0.858, 0),
  pin("esp32.gpio18", "GPIO18", "esp32", 0, 0.858, 0),
  pin("esp32.gpio21", "GPIO21", "esp32", 0, 0.858, 0),
  pin("res.a", "R", "resistor", 0, 0.858, 0),
  pin("res.b", "R", "resistor", 0, 0.858, 0),
  pin("led.anode", "A+", "led", 0, 0.858, 0),
  pin("led.cathode", "K-", "led", 0, 0.858, 0),
  pin("max.vcc", "VCC", "max485", 0, 0.858, 0),
  pin("max.gnd", "GND", "max485", 0, 0.858, 0),
  pin("max.ro", "RO", "max485", 0, 0.858, 0),
  pin("max.di", "DI", "max485", 0, 0.858, 0),
  pin("max.de", "DE", "max485", 0, 0.858, 0),
  pin("max.re", "RE", "max485", 0, 0.858, 0),
  pin("max.a", "A", "max485", 0, 0.858, 0),
  pin("max.b", "B", "max485", 0, 0.858, 0),
  pin("hvac.x", "X", "hvac", 0.92, 0.92, 0.04),
  pin("hvac.y", "Y", "hvac", 0.92, 0.92, 0.14),
  pin("hvac.e", "E / GND", "hvac", 0.92, 0.92, 0.24),
  pin("hvac.5v", "5V", "hvac", 0.92, 0.92, 0.34),
  pin("rail.pos", "+ rail", "rail", holePosition(8, "top+").x, 0.858, holePosition(8, "top+").z),
  pin("rail.neg", "- rail", "rail", holePosition(8, "top-").x, 0.858, holePosition(8, "top-").z),
];

const CLASSIC_MAX_LABELS: Record<string, string> = {
  "max.vcc": "VCC",
  "max.gnd": "GND",
  "max.ro": "RO",
  "max.di": "DI",
  "max.de": "DE",
  "max.re": "RE",
  "max.a": "A",
  "max.b": "B",
};

const AUTO_MAX_LABELS: Record<string, string> = {
  "max.vcc": "VCC",
  "max.gnd": "GND",
  "max.ro": "RXD",
  "max.di": "TXD",
  "max.a": "A+",
  "max.b": "B-",
};

export function isAutoDirectionRs485(part?: BenchComponent): boolean {
  if (!part) return false;
  if (part.specs?.autoDirection) return true;
  return /auto[- ]?direction|hw-?519/i.test(`${part.name ?? ""} ${part.specs?.logicVoltage ?? ""}`);
}

function pin(id: string, label: string, part: string, x: number, y: number, z: number): PinMeta {
  return pinMeta(id, label, part, x, y, z);
}

function pinMeta(id: string, label: string, part: string, x = 0, y = 0.858, z = 0): PinMeta {
  return { id, label, part, position: new THREE.Vector3(x, y, z) };
}

export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

export function createLab(canvas: HTMLCanvasElement, callbacks: LabCallbacks, _audio?: LabAudio): LabHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#2a241c");
  scene.fog = new THREE.Fog("#2a241c", 6, 12);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 30);
  camera.position.copy(PRESETS.lab.pos);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.copy(PRESETS.lab.target);
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 0.45;
  controls.maxDistance = 4.5;

  scene.add(new THREE.HemisphereLight("#fff4e4", "#4a3b2c", 1.15));
  scene.add(new THREE.AmbientLight("#f3e6d2", 0.42));
  const lamp = new THREE.DirectionalLight("#ffe6c4", 1.55);
  lamp.position.set(0.4, 4.2, 1.1);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.camera.left = -2.4;
  lamp.shadow.camera.right = 2.4;
  lamp.shadow.camera.top = 2.4;
  lamp.shadow.camera.bottom = -2.4;
  lamp.shadow.camera.near = 0.5;
  lamp.shadow.camera.far = 10;
  scene.add(lamp);
  scene.add(lamp.target);
  lamp.target.position.set(0, 0.8, 0);
  const fill = new THREE.DirectionalLight("#f7efe4", 0.55);
  fill.position.set(-1.6, 3.2, -0.8);
  scene.add(fill);

  buildRoom(scene);
  const psuScreen = makeScreen(scene, -0.72, 1.02, -0.62, 0.34, 0.18);
  const scopeScreen = makeScreen(scene, 0.72, 1.08, -0.62, 0.38, 0.2);
  const parts = buildParts(scene);
  const pinMeshes = buildPins(scene);
  const pinLabels = new Map<string, THREE.Sprite>();
  for (const child of scene.children) {
    if (child instanceof THREE.Sprite && child.userData.pinId) pinLabels.set(String(child.userData.pinId), child);
  }
  let autoDirectionRs485 = false;
  applyMaxPinLabels();
  const wireGroup = new THREE.Group();
  scene.add(wireGroup);
  const previewWire = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0.1, 0, 0)]), 12, 0.007, 8, false),
    new THREE.MeshStandardMaterial({ color: "#f0b89a", transparent: true, opacity: 0.85 }),
  );
  previewWire.visible = false;
  scene.add(previewWire);
  const benchPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.92);
  const previewPoint = new THREE.Vector3();
  const hoverRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.028, 0.005, 8, 24),
    new THREE.MeshBasicMaterial({ color: "#e7a07a" }),
  );
  hoverRing.rotation.x = Math.PI / 2;
  hoverRing.visible = false;
  scene.add(hoverRing);

  const ledLight = new THREE.PointLight("#ff4d4d", 0, 0.6);
  ledLight.position.set(DEFAULT_LAYOUT.led.x, 1.02, DEFAULT_LAYOUT.led.z);
  scene.add(ledLight);
  const faultLight = new THREE.PointLight("#ff3b2f", 0, 1.4);
  faultLight.position.set(0, 1.05, 0);
  scene.add(faultLight);

  const particles = makeParticles();
  scene.add(particles.points);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let circuit: CircuitState = { placed: [], wires: [], usbPowered: false, acMarkedLive: false };
  let report: CircuitReport = {
    mistakes: [],
    ledLit: false,
    ledSafe: false,
    max485Safe: false,
    xyeSafe: false,
    faults: [],
  };
  let selectedPin: string | null = null;
  let hvacLocked = true;
  let wiringMode = false;
  let repositionMode = false;
  let removedIds = new Set<string>();
  let selectedPart: string | null = null;
  let layout = cloneLayout(DEFAULT_LAYOUT);
  let dragging = false;
  applyLayout();
  let tween: { t: number; fromPos: THREE.Vector3; toPos: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3 } | null =
    null;
  let frame = 0;
  let disposed = false;
  const timer = new THREE.Timer();

  function resize() {
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 420;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function pointerFromEvent(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function hit() {
    raycaster.setFromCamera(pointer, camera);
    const objects = [...pinMeshes.values(), ...parts.values(), ...wireGroup.children];
    return raycaster.intersectObjects(objects, true)[0] ?? null;
  }

  function hitData(object?: THREE.Object3D | null) {
    let current: THREE.Object3D | null | undefined = object;
    while (current) {
      if (current.userData?.kind) return current.userData as { kind?: string; id?: string; label?: string };
      current = current.parent;
    }
    return {};
  }

  canvas.addEventListener("pointermove", (event) => {
    pointerFromEvent(event);
    const found = hit();
    const data = hitData(found?.object);
    if (data.kind === "pin") {
      hoverRing.visible = true;
      hoverRing.position.copy(found!.object.getWorldPosition(new THREE.Vector3()));
      callbacks.onHover(String(data.label));
    } else if (data.kind === "part") {
      hoverRing.visible = false;
      callbacks.onHover(String(data.label));
    } else if (data.kind === "breadboard") {
      hoverRing.visible = false;
      callbacks.onHover(repositionMode && selectedPart ? "Breadboard · click to move the selected part" : "Breadboard");
    } else if (data.kind === "wire") {
      hoverRing.visible = false;
      callbacks.onHover("Jumper wire · click to remove");
    } else {
      hoverRing.visible = false;
      callbacks.onHover(null);
    }
    updatePreview(hitData(found?.object).kind === "pin" ? found!.object.getWorldPosition(new THREE.Vector3()) : null);
    if (dragging && selectedPart && repositionMode) {
      const point = breadboardPoint();
      if (point) movePart(selectedPart, point.x, point.z, false);
    }
  });

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    pointerFromEvent(event);
    const found = hit();
    const data = hitData(found?.object);
    callbacks.onPointerHit?.(data.kind ?? null);
    if (repositionMode) {
      if (data.kind === "pin") {
        const pinPart = LAB_PINS.find((item) => item.id === data.id)?.part;
        if (pinPart && pinPart !== "hvac" && pinPart !== "rail") {
          selectedPart = pinPart;
          callbacks.onPart(selectedPart);
          applyLayout();
          return;
        }
      }
      if (data.kind === "part" && data.id !== "hvac" && data.id !== "breadboard") {
        selectedPart = String(data.id);
        callbacks.onPart(selectedPart);
        if (circuit.placed.includes(selectedPart)) {
          dragging = true;
          controls.enabled = false;
        }
        applyLayout();
        return;
      }
      if (data.kind === "breadboard" && selectedPart) {
        const point = breadboardPoint();
        if (point) {
          movePart(selectedPart, point.x, point.z, true);
          callbacks.onBreadboard?.(point.x, point.z);
        }
        return;
      }
    }
    if (data.kind === "pin") callbacks.onPin(String(data.id));
    else if (data.kind === "part") callbacks.onPart(String(data.id));
    else if (data.kind === "wire") callbacks.onWire(String(data.id));
  });

  canvas.addEventListener("pointerup", () => {
    if (!dragging) return;
    dragging = false;
    controls.enabled = true;
    callbacks.onLayout?.(cloneLayout(layout));
  });

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function animate() {
    if (disposed) return;
    frame = requestAnimationFrame(animate);
    timer.update();
    const t = timer.getElapsed();
    if (tween) {
      tween.t = Math.min(1, tween.t + 0.035);
      const k = 1 - (1 - tween.t) ** 3;
      camera.position.lerpVectors(tween.fromPos, tween.toPos, k);
      controls.target.lerpVectors(tween.fromTarget, tween.toTarget, k);
      if (tween.t >= 1) tween = null;
    }
    controls.update();
    updateLiveDisplays(t);
    updateParticles(t);
    renderer.render(scene, camera);
  }
  animate();

  function updateLiveDisplays(t: number) {
    const alert = report.mistakes.some((item) =>
      ["missing-resistor", "reversed-polarity", "power-short", "five-volt-ro"].includes(item),
    );
    const psu = psuTexture(
      circuit.usbPowered ? "3.30" : "0.00",
      circuit.usbPowered ? (alert ? "0.48" : report.ledLit ? "0.06" : "0.02") : "0.00",
      Boolean(circuit.usbPowered && alert),
    );
    (psuScreen.material as THREE.MeshBasicMaterial).map = psu;
    const scopeMode = !circuit.usbPowered
      ? "idle"
      : report.mistakes.includes("uart-swapped")
        ? "uart-error"
        : report.faults.length
          ? "fault"
          : report.max485Safe
            ? "ok"
            : "idle";
    (scopeScreen.material as THREE.MeshBasicMaterial).map = scopeTexture(scopeMode, t);
    ledLight.intensity = report.ledLit ? 5.2 + Math.sin(t * 4) * 0.4 : 0;
    faultLight.intensity = circuit.usbPowered && report.faults.length ? 1.4 + Math.sin(t * 10) * 0.4 : 0;
    const led = parts.get("led");
    if (led) {
      led.traverse((child) => {
        if (child instanceof THREE.Mesh && child.userData.ledBody) {
          const mat = child.material as THREE.MeshStandardMaterial;
          mat.emissive = new THREE.Color(report.ledLit ? "#ff3b3b" : report.mistakes.includes("reversed-led") ? "#3a1010" : "#5a1a1a");
          mat.emissiveIntensity = report.ledLit ? 4.5 : 0.15;
        }
      });
    }
  }

  function updateParticles(t: number) {
    const active = circuit.usbPowered && report.faults.length > 0;
    particles.points.visible = active;
    if (!active) return;
    const positions = particles.points.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i += 1) {
      const y = ((t * 0.35 + i * 0.07) % 0.45) + 0.9;
      positions.setY(i, y);
      positions.setX(i, Math.sin(t * 2 + i) * 0.08);
    }
    positions.needsUpdate = true;
  }

  function updatePreview(pinPoint: THREE.Vector3 | null) {
    if (!wiringMode || !selectedPin) {
      previewWire.visible = false;
      return;
    }
    const start = LAB_PINS.find((item) => item.id === selectedPin)?.position;
    if (!start) return;
    if (pinPoint) previewPoint.copy(pinPoint);
    else if (!raycaster.ray.intersectPlane(benchPlane, previewPoint)) return;
    const mid = start.clone().lerp(previewPoint, 0.5);
    mid.y += 0.12;
    previewWire.geometry.dispose();
    previewWire.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([start, mid, previewPoint]), 16, 0.007, 8, false);
    previewWire.visible = true;
  }

  function breadboardPoint(): { x: number; z: number } | null {
    raycaster.setFromCamera(pointer, camera);
    if (!raycaster.ray.intersectPlane(benchPlane, previewPoint)) return null;
    return { x: previewPoint.x, z: previewPoint.z };
  }

  function movePart(partId: string, x: number, z: number, notify: boolean) {
    if (!layout[partId]) return;
    const next = snapPoseToHoles(partId, { ...layout[partId], x, z });
    layout[partId].x = next.x;
    layout[partId].z = next.z;
    applyLayout();
    if (notify) callbacks.onLayout?.(cloneLayout(layout));
  }

  function applyLayout() {
    for (const [partId, pose] of Object.entries(layout)) {
      const group = parts.get(partId) ?? parts.get(`helper:${partId}`);
      if (!group) continue;
      group.position.x = pose.x;
      group.position.z = pose.z;
      group.rotation.y = (pose.rot * Math.PI) / 180;
    }
    for (const meta of LAB_PINS) {
      const offset = PIN_OFFSETS[meta.id];
      if (!offset) continue;
      const pose = layout[offset.part];
      const world = worldFromLocal(pose, offset.x, offset.z);
      meta.position.set(world.x, offset.y, world.z);
      pinMeshes.get(meta.id)?.position.copy(meta.position);
      const label = pinLabels.get(meta.id);
      if (label) {
        const side = world.z <= pose.z ? -1 : 1;
        const row = LAB_PINS.filter((item) => {
          const other = PIN_OFFSETS[item.id];
          return other?.part === meta.part && (other.z <= 0 ? -1 : 1) === (offset.z <= 0 ? -1 : 1);
        });
        const lane = row.findIndex((item) => item.id === meta.id) % 3;
        const lift = 0.034 + lane * 0.05;
        const outward = side * (0.07 + lane * 0.016);
        label.position.set(world.x, offset.y + lift, world.z + outward);
      }
    }
    const ledPose = layout.led;
    if (ledPose) ledLight.position.set(ledPose.x, 1.02, ledPose.z);
    syncScene();
  }

  function syncScene() {
    for (const [id, group] of parts) {
      if (id === "breadboard2") {
        group.visible = isDualBoard();
        continue;
      }
      const helperId = id.startsWith("helper:") ? id.slice("helper:".length) : id;
      const placed = id === "hvac" || id === "breadboard" || circuit.placed.includes(id) || circuit.placed.includes(helperId);
      group.visible = id === "breadboard2" ? isDualBoard() : !removedIds.has(id) && !removedIds.has(helperId);
      if (!group.visible) continue;
      group.traverse((child) => {
        if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial && child.userData.ghostable) {
          child.material.transparent = !placed;
          child.material.opacity = placed ? 1 : 0.28;
          child.material.emissive = new THREE.Color(repositionMode && selectedPart === id ? "#e7a07a" : "#000000");
          child.material.emissiveIntensity = repositionMode && selectedPart === id ? 0.35 : 0;
        }
      });
    }
    for (const [id, mesh] of pinMeshes) {
      const meta = LAB_PINS.find((item) => item.id === id)!;
      const hiddenDirection = autoDirectionRs485 && (id === "max.de" || id === "max.re");
      const alwaysOn = meta.part === "hvac" || meta.part === "rail";
      const visible = !hiddenDirection && (alwaysOn || circuit.placed.includes(meta.part)) && !removedIds.has(meta.part);
      mesh.visible = visible;
      const label = pinLabels.get(id);
      if (label) label.visible = visible;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const active = selectedPin === id;
      mat.emissive = new THREE.Color(active ? "#e7a07a" : wiringMode && visible ? "#7CFFB2" : "#000000");
      mat.emissiveIntensity = active ? 0.9 : wiringMode && visible ? 0.45 : 0;
      mesh.scale.setScalar(wiringMode && visible ? 1.25 : 1);
    }
    if (!wiringMode || !selectedPin) previewWire.visible = false;
    while (wireGroup.children.length) wireGroup.remove(wireGroup.children[0]);
    for (const wire of circuit.wires) {
      const a = LAB_PINS.find((item) => item.id === wire.from);
      const b = LAB_PINS.find((item) => item.id === wire.to);
      if (!a || !b) continue;
      const mid = a.position.clone().lerp(b.position, 0.5);
      mid.y += 0.14;
      const curve = new THREE.CatmullRomCurve3([a.position, mid, b.position]);
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.008, 8, false),
        new THREE.MeshStandardMaterial({ color: wireColor(wire.from, wire.to), roughness: 0.45 }),
      );
      mesh.castShadow = true;
      mesh.userData = { kind: "wire", id: wire.id };
      wireGroup.add(mesh);
    }
  }

  const helperPinIds = new Set<string>();

  function clearHelpers() {
    clearHelperPins();
    for (const id of [...helperPinIds]) {
      const mesh = pinMeshes.get(id);
      if (mesh) {
        scene.remove(mesh);
        pinMeshes.delete(id);
      }
      const label = pinLabels.get(id);
      if (label) {
        scene.remove(label);
        pinLabels.delete(id);
      }
      const index = LAB_PINS.findIndex((item) => item.id === id);
      if (index >= 0) LAB_PINS.splice(index, 1);
      helperPinIds.delete(id);
    }
    for (const [id, group] of [...parts.entries()]) {
      if (!id.startsWith("helper:")) continue;
      scene.remove(group);
      parts.delete(id);
      delete layout[id.slice("helper:".length)];
    }
  }

  function addHelper(helper: HelperPart, saved?: { x: number; z: number; rot: number }) {
    if (!helper.pins.length) return;
    const holes = helper.pins.map((pin) => holePosition(pin.col, pin.row as HoleRow));
    const origin = {
      x: holes.reduce((sum, hole) => sum + hole.x, 0) / holes.length,
      z: holes.reduce((sum, hole) => sum + hole.z, 0) / holes.length,
    };
    registerHelperPins(helper.id, helper.pins, origin);
    const group = new THREE.Group();
    const width = Math.max(...holes.map((hole) => hole.x)) - Math.min(...holes.map((hole) => hole.x)) + HOLE_PITCH * 1.6;
    const depth = Math.max(...holes.map((hole) => hole.z)) - Math.min(...holes.map((hole) => hole.z)) + HOLE_PITCH * 1.6;
    if (helper.kind === "bulk-cap") {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(HOLE_PITCH * 0.72, HOLE_PITCH * 0.72, 0.055, 20), ghostMat("#2b2f36"));
      can.position.y = 0.02;
      can.userData.ghostable = true;
      can.castShadow = true;
      group.add(can);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(HOLE_PITCH * 0.28, 0.056, HOLE_PITCH * 1.15), ghostMat("#d8dde3"));
      const neg = helper.pins.find((item) => /neg|−|-|gnd/i.test(`${item.id} ${item.label}`)) ?? helper.pins[1];
      if (neg) {
        const hole = holePosition(neg.col, neg.row as HoleRow);
        stripe.position.set(hole.x - origin.x, 0.02, hole.z - origin.z);
      }
      stripe.userData.ghostable = true;
      group.add(stripe);
    } else {
      const color = helper.kind === "level-shifter" ? "#2f5f8a" : helper.kind === "termination" ? "#8a5a32" : helper.kind === "bulk-cap" ? "#2b2f36" : "#3d6b4f";
      const body = new THREE.Mesh(new THREE.BoxGeometry(Math.max(width, HOLE_PITCH * 2), 0.014, Math.max(depth, HOLE_PITCH * 1.4)), ghostMat(color));
      body.userData.ghostable = true;
      body.castShadow = true;
      group.add(body);
    }
    for (const pin of helper.pins) {
      const hole = holePosition(pin.col, pin.row as HoleRow);
      const header = new THREE.Mesh(new THREE.BoxGeometry(HOLE_PITCH * 0.28, 0.03, HOLE_PITCH * 0.28), ghostMat("#c9b56a", 0.75));
      header.position.set(hole.x - origin.x, -0.018, hole.z - origin.z);
      header.userData.ghostable = true;
      group.add(header);
      const meta = pinMeta(pin.id, pin.label, helper.id);
      LAB_PINS.push(meta);
      helperPinIds.add(pin.id);
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.006, 0.006, 0.028, 10),
        new THREE.MeshStandardMaterial({ color: "#d9c27a", metalness: 0.7, roughness: 0.3 }),
      );
      mesh.userData = { kind: "pin", id: pin.id, label: `${pin.label} · ${helper.name}` };
      scene.add(mesh);
      pinMeshes.set(pin.id, mesh);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(pin.label), depthTest: false }));
      sprite.renderOrder = 12;
      fitLabelSprite(sprite, pin.label, 0.02);
      sprite.userData.pinId = pin.id;
      sprite.visible = false;
      scene.add(sprite);
      pinLabels.set(pin.id, sprite);
    }
    addLabel(group, helper.name, 0, 0.12, 0);
    group.position.set(origin.x, 0.878, origin.z);
    group.userData = { kind: "part", id: helper.id, label: helper.name };
    scene.add(group);
    parts.set(`helper:${helper.id}`, group);
    layout[helper.id] = snapPoseToHoles(helper.id, saved ?? { x: origin.x, z: origin.z, rot: 0 });
  }

  function applyMaxPinLabels(part?: BenchComponent) {
    autoDirectionRs485 = isAutoDirectionRs485(part);
    const labels = autoDirectionRs485 ? AUTO_MAX_LABELS : CLASSIC_MAX_LABELS;
    for (const meta of LAB_PINS) {
      if (meta.part !== "max485") continue;
      const next = labels[meta.id] ?? meta.label;
      meta.label = next;
      const mesh = pinMeshes.get(meta.id);
      if (mesh) mesh.userData.label = `${next} · max485`;
      const sprite = pinLabels.get(meta.id);
      if (!sprite) continue;
      const material = sprite.material as THREE.SpriteMaterial;
      material.map?.dispose();
      material.map = labelTexture(next);
      fitLabelSprite(sprite, next, 0.02);
    }
  }

  return {
    sync(nextCircuit, nextReport, nextSelected, locked, nextWiring = false) {
      circuit = nextCircuit;
      report = nextReport;
      selectedPin = nextSelected;
      hvacLocked = locked;
      wiringMode = nextWiring;
      const hvac = parts.get("hvac");
      if (hvac) hvac.userData.locked = hvacLocked;
      syncScene();
    },
    resize,
    setRepositionMode(on) {
      repositionMode = on;
      if (!on) {
        selectedPart = null;
        dragging = false;
        controls.enabled = true;
      }
      applyLayout();
    },
    selectPart(partId) {
      selectedPart = partId;
      applyLayout();
    },
    rotateSelected() {
      if (!selectedPart || !layout[selectedPart]) return;
      layout[selectedPart] = nextSeatedRotation(selectedPart, layout[selectedPart]);
      applyLayout();
      callbacks.onLayout?.(cloneLayout(layout));
    },
    nudgeSelected(dx, dz) {
      if (!selectedPart || !layout[selectedPart]) return;
      movePart(selectedPart, layout[selectedPart].x + dx, layout[selectedPart].z + dz, true);
    },
    resetLayout() {
      clearHelpers();
      layout = cloneLayout(DEFAULT_LAYOUT);
      applyLayout();
      callbacks.onLayout?.(cloneLayout(layout));
    },
    setHelpers(helpers, saved) {
      clearHelpers();
      for (const helper of helpers) addHelper(helper, saved?.[helper.id]);
      applyLayout();
    },
    setRemoved(ids) {
      removedIds = new Set(ids);
      syncScene();
    },
    applyComponents(components) {
      const esp = components.esp32;
      const span = esp?.specs?.rowSpan ?? 9;
      const previous = layout.esp32 ? { ...layout.esp32 } : null;
      applyEspGeometry(esp?.specs?.pinCount ?? 15, span, isDualBoard() || span >= 10);
      syncDualBoard(parts);
      refreshEspHeaders(parts.get("esp32"));
      if (previous) layout.esp32 = snapPoseToHoles("esp32", previous);
      setPartLabel(parts.get("esp32"), esp?.name || "ESP32");
      setPartLabel(parts.get("max485"), components.max485?.name || "MAX485");
      setPartLabel(parts.get("resistor"), components.resistor?.name || "220Ω");
      setPartLabel(parts.get("led"), components.led?.name || "LED");
      applyMaxPinLabels(components.max485);
      tintPart(parts.get("esp32"), esp?.specs?.pcbColor);
      tintPart(parts.get("max485"), components.max485?.specs?.pcbColor);
      paintResistor(parts.get("resistor"), components.resistor?.specs?.resistanceOhms ?? 220);
      paintLed(parts.get("led"), components.led?.specs?.ledColor ?? "red");
      for (const partId of ["esp32", "max485", "resistor", "led"]) {
        if (layout[partId]) layout[partId] = snapPoseToHoles(partId, layout[partId]);
      }
      applyLayout();
    },
    getLayout() {
      return cloneLayout(layout);
    },
    setLayout(next) {
      layout = cloneLayout(next);
      for (const partId of Object.keys(layout)) {
        if (layout[partId]) layout[partId] = snapPoseToHoles(partId, layout[partId]);
      }
      applyLayout();
    },
    setDualBoard(on, rowSpan = 9) {
      const previous = layout.esp32 ? { ...layout.esp32 } : null;
      applyEspGeometry(ESP32_HEADER.pins, rowSpan, on);
      syncDualBoard(parts);
      refreshEspHeaders(parts.get("esp32"));
      if (previous) layout.esp32 = snapPoseToHoles("esp32", previous);
      applyLayout();
    },
    frameBench() {
      const distance = camera.position.distanceTo(controls.target);
      if (distance < 1.7) return;
      const preset = PRESETS.lab;
      tween = {
        t: 0,
        fromPos: camera.position.clone(),
        toPos: preset.pos.clone(),
        fromTarget: controls.target.clone(),
        toTarget: preset.target.clone(),
      };
    },
    setPreset(name) {
      const preset = PRESETS[name] ?? PRESETS.lab;
      tween = {
        t: 0,
        fromPos: camera.position.clone(),
        toPos: preset.pos.clone(),
        fromTarget: controls.target.clone(),
        toTarget: preset.target.clone(),
      };
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      renderer.dispose();
    },
  };
}

function wireColor(from: string, to: string): string {
  const key = `${from}|${to}`;
  if (key.includes("3v3") || key.includes("vcc") || key.includes("vin") || key.includes("rail.pos") || key.includes("hvac.5v") || key.includes("cap1000.pos")) return "#c0392b";
  if (key.includes("gnd") || key.includes("rail.neg") || key.includes("hvac.e") || key.includes("cap1000.neg")) return "#1c1916";
  if (key.includes("gpio2") || key.includes("led") || key.includes("res")) return "#d97706";
  if (key.includes("gpio16") || key.includes("gpio17") || key.includes("max.r") || key.includes("max.d")) return "#2563eb";
  return "#9a3d22";
}

function buildRoom(scene: THREE.Scene) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ color: "#3b3228", roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const wall = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.2), new THREE.MeshStandardMaterial({ color: "#4a3d32", roughness: 0.95 }));
  wall.position.set(0, 1.6, -1.7);
  scene.add(wall);

  const bench = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 1.6), new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.7 }));
  bench.position.set(0, 0.76, 0);
  bench.receiveShadow = true;
  bench.castShadow = true;
  scene.add(bench);

  const legMat = new THREE.MeshStandardMaterial({ color: "#5a3a22" });
  for (const [x, z] of [
    [-1.4, -0.65],
    [1.4, -0.65],
    [-1.4, 0.65],
    [1.4, 0.65],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.76, 0.08), legMat);
    leg.position.set(x, 0.38, z);
    scene.add(leg);
  }

  const mat = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.012, 1.85), new THREE.MeshStandardMaterial({ map: matTexture(), roughness: 0.8 }));
  mat.position.set(0.02, 0.81, 0.28);
  mat.receiveShadow = true;
  scene.add(mat);

  const psu = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.28), new THREE.MeshStandardMaterial({ color: "#2c3338", metalness: 0.3, roughness: 0.4 }));
  psu.position.set(-0.72, 0.96, -0.62);
  psu.castShadow = true;
  scene.add(psu);

  const scope = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.3, 0.26), new THREE.MeshStandardMaterial({ color: "#1d2428", metalness: 0.25, roughness: 0.45 }));
  scope.position.set(0.72, 0.97, -0.62);
  scope.castShadow = true;
  scene.add(scope);

  const ironStand = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.04, 12), new THREE.MeshStandardMaterial({ color: "#333" }));
  ironStand.position.set(1.15, 0.82, 0.45);
  scene.add(ironStand);
  const iron = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.28, 10), new THREE.MeshStandardMaterial({ color: "#888", metalness: 0.6 }));
  iron.position.set(1.15, 0.96, 0.45);
  iron.rotation.z = 0.9;
  scene.add(iron);

  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.22), new THREE.MeshStandardMaterial({ color: "#6b4a2b" }));
  tray.position.set(-1.15, 0.82, 0.42);
  scene.add(tray);

  const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.22), new THREE.MeshStandardMaterial({ map: woodTexture() }));
  shelf.position.set(0, 1.85, -1.55);
  scene.add(shelf);
}

function makeScreen(scene: THREE.Scene, x: number, y: number, z: number, w: number, h: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: psuTexture("0.00", "0.00", false) }));
  mesh.position.set(x, y, z + 0.145);
  mesh.rotation.y = 0;
  scene.add(mesh);
  return mesh;
}

function buildParts(scene: THREE.Scene): Map<string, THREE.Group> {
  const parts = new Map<string, THREE.Group>();

  const breadboard = makeBreadboard();
  breadboard.position.set(0, 0.835, 0);
  scene.add(breadboard);
  parts.set("breadboard", breadboard);
  const breadboard2 = makeBreadboard();
  breadboard2.position.set(0, 0.835, 0);
  breadboard2.visible = false;
  scene.add(breadboard2);
  parts.set("breadboard2", breadboard2);

  const esp = new THREE.Group();
  const espLen = (ESP32_HEADER.pins + 1) * HOLE_PITCH;
  const espWid = Math.abs(holeZ(ESP32_HEADER.frontRow) - holeZ(ESP32_HEADER.backRow)) + HOLE_PITCH * 1.4;
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(espLen, 0.016, espWid), ghostMat("#121820"));
  pcb.userData.ghostable = true;
  pcb.castShadow = true;
  esp.add(pcb);
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.028, 0.12), ghostMat("#9aa3ad", 0.6));
  shield.position.set(-0.02, 0.02, 0);
  shield.userData.ghostable = true;
  esp.add(shield);
  const usb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.018, 0.06), ghostMat("#c0c6cc", 0.7));
  usb.position.set(-espLen / 2 - 0.012, 0.01, 0);
  usb.userData.ghostable = true;
  esp.add(usb);
  const headerZ = [holeZ(ESP32_HEADER.backRow), holeZ(ESP32_HEADER.frontRow)];
  const firstLocalX = holeX(ESP32_HEADER.firstCol) - DEFAULT_LAYOUT.esp32.x;
  for (const z of headerZ) {
    for (let i = 0; i < ESP32_HEADER.pins; i += 1) {
      const header = new THREE.Mesh(new THREE.BoxGeometry(HOLE_PITCH * 0.28, 0.034, HOLE_PITCH * 0.28), ghostMat("#c9b56a", 0.75));
      header.position.set(firstLocalX + i * HOLE_PITCH, -0.02, z);
      header.userData.ghostable = true;
      header.userData.header = true;
      esp.add(header);
    }
  }
  addLabel(esp, "ESP32", 0, 0.2, 0);
  esp.position.set(DEFAULT_LAYOUT.esp32.x, 0.878, DEFAULT_LAYOUT.esp32.z);
  esp.userData = { kind: "part", id: "esp32", label: "ESP32 DevKit · click to place" };
  scene.add(esp);
  parts.set("esp32", esp);

  const resistor = new THREE.Group();
  const leadSpan = 6 * HOLE_PITCH;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, leadSpan * 0.42, 16), ghostMat("#d9c39a"));
  body.rotation.z = Math.PI / 2;
  body.userData.ghostable = true;
  resistor.add(body);
  const bands = ["#c0392b", "#c0392b", "#6b3a1f", "#d4af37"];
  bands.forEach((color, index) => {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.008, 16), ghostMat(color));
    band.rotation.z = Math.PI / 2;
    band.position.x = -0.024 + index * 0.016;
    band.userData.ghostable = true;
    band.userData.band = index;
    resistor.add(band);
  });
  for (const x of [-leadSpan / 2, leadSpan / 2]) {
    const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.042, 8), ghostMat("#c9b56a", 0.7));
    lead.position.set(x, -0.028, 0);
    lead.userData.ghostable = true;
    resistor.add(lead);
  }
  addLabel(resistor, "220Ω", 0, 0.06, 0);
  resistor.position.set(DEFAULT_LAYOUT.resistor.x, 0.892, DEFAULT_LAYOUT.resistor.z);
  resistor.userData = { kind: "part", id: "resistor", label: "220 Ω resistor · click to place" };
  scene.add(resistor);
  parts.set("resistor", resistor);

  const led = new THREE.Group();
  for (const x of [-HOLE_PITCH, HOLE_PITCH]) {
    const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.05, 8), ghostMat("#c9b56a", 0.7));
    lead.position.set(x, -0.038, 0);
    lead.userData.ghostable = true;
    led.add(lead);
  }
  const ledBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.03, 0.055, 16),
    new THREE.MeshStandardMaterial({ color: "#aa2222", transparent: true, opacity: 0.7, emissive: "#5a1a1a", roughness: 0.2 }),
  );
  ledBody.userData.ledBody = true;
  ledBody.userData.ghostable = true;
  led.add(ledBody);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.028, 16, 12),
    new THREE.MeshStandardMaterial({ color: "#cc3333", transparent: true, opacity: 0.65, emissive: "#5a1a1a" }),
  );
  dome.position.y = 0.03;
  dome.userData.ledBody = true;
  dome.userData.ghostable = true;
  led.add(dome);
  addLabel(led, "LED", 0, 0.09, 0);
  led.position.set(DEFAULT_LAYOUT.led.x, 0.91, DEFAULT_LAYOUT.led.z);
  led.userData = { kind: "part", id: "led", label: "LED · click to place" };
  scene.add(led);
  parts.set("led", led);

  const max = new THREE.Group();
  const maxPcb = new THREE.Mesh(
    new THREE.BoxGeometry(5 * HOLE_PITCH, 0.014, Math.abs(holeZ("j") - holeZ("g")) + HOLE_PITCH * 1.2),
    ghostMat("#1f6b4a"),
  );
  maxPcb.position.x = 0.5 * HOLE_PITCH;
  maxPcb.userData.ghostable = true;
  max.add(maxPcb);
  const term = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.08), ghostMat("#2f8f5b"));
  term.position.set(2.4 * HOLE_PITCH, 0.026, 0);
  term.userData.ghostable = true;
  max.add(term);
  for (const row of ["g", "j"] as const) {
    for (let i = 0; i < 4; i += 1) {
      const header = new THREE.Mesh(new THREE.BoxGeometry(HOLE_PITCH * 0.28, 0.034, HOLE_PITCH * 0.28), ghostMat("#c9b56a", 0.75));
      header.position.set((i - 1) * HOLE_PITCH, -0.02, holeZ(row) - DEFAULT_LAYOUT.max485.z);
      header.userData.ghostable = true;
      max.add(header);
    }
  }
  addLabel(max, "MAX485", 0.5 * HOLE_PITCH, 0.22, 0);
  max.position.set(DEFAULT_LAYOUT.max485.x, 0.878, DEFAULT_LAYOUT.max485.z);
  max.userData = { kind: "part", id: "max485", label: "MAX485 module · click to place" };
  scene.add(max);
  parts.set("max485", max);

  const hvac = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.44), ghostMat("#cfc6b8"));
  box.userData.ghostable = true;
  hvac.add(box);
  addLabel(hvac, "CN403", 0, 0.16, 0);
  hvac.position.set(0.92, 0.93, 0.19);
  hvac.userData = { kind: "part", id: "hvac", label: "Indoor CN403 terminals" };
  scene.add(hvac);
  parts.set("hvac", hvac);

  return parts;
}

function buildPins(scene: THREE.Scene): Map<string, THREE.Mesh> {
  const meshes = new Map<string, THREE.Mesh>();
  for (const meta of LAB_PINS) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.006, 0.028, 10),
      new THREE.MeshStandardMaterial({ color: "#d9c27a", metalness: 0.7, roughness: 0.3 }),
    );
    mesh.position.copy(meta.position);
    mesh.userData = { kind: "pin", id: meta.id, label: `${meta.label} · ${meta.part}` };
    scene.add(mesh);
    meshes.set(meta.id, mesh);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(meta.label), depthTest: false }));
    sprite.renderOrder = 12;
    fitLabelSprite(sprite, meta.label, 0.02);
    sprite.position.copy(meta.position).add(new THREE.Vector3(0, 0.04, 0.055));
    sprite.userData.pinId = meta.id;
    sprite.visible = false;
    scene.add(sprite);
  }
  return meshes;
}

function makeBreadboard(): THREE.Group {
  const breadboard = new THREE.Group();
  const bb = new THREE.Mesh(
    new THREE.BoxGeometry(BOARD_WIDTH, 0.038, BOARD_DEPTH),
    new THREE.MeshStandardMaterial({ color: "#f3eee3", roughness: 0.72 }),
  );
  breadboard.add(bb);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD_FACE_WIDTH, BOARD_FACE_DEPTH),
    new THREE.MeshStandardMaterial({ map: breadboardTexture(), roughness: 0.68 }),
  );
  face.rotation.x = -Math.PI / 2;
  face.position.y = 0.0205;
  face.userData = { kind: "breadboard" };
  breadboard.userData = { kind: "breadboard" };
  breadboard.add(face);
  return breadboard;
}

function syncDualBoard(parts: Map<string, THREE.Group>) {
  const second = parts.get("breadboard2");
  if (!second) return;
  second.visible = isDualBoard();
  second.position.z = secondBoardOffset();
}

function refreshEspHeaders(group: THREE.Group | undefined) {
  if (!group) return;
  for (const child of [...group.children]) {
    if (child.userData.header) group.remove(child);
  }
  const pcb = group.children.find((child) => child instanceof THREE.Mesh && !child.userData.header) as THREE.Mesh | undefined;
  const length = (ESP32_HEADER.pins + 1) * HOLE_PITCH;
  const headerWorld = espHeaderZ();
  const width = Math.abs(headerWorld.front - headerWorld.back) + HOLE_PITCH * 1.4;
  if (pcb) {
    pcb.geometry.dispose();
    pcb.geometry = new THREE.BoxGeometry(length, 0.016, width);
  }
  const firstLocalX = holeX(ESP32_HEADER.firstCol) - DEFAULT_LAYOUT.esp32.x;
  for (const worldZ of [headerWorld.back, headerWorld.front]) {
    for (let i = 0; i < ESP32_HEADER.pins; i += 1) {
      const header = new THREE.Mesh(new THREE.BoxGeometry(HOLE_PITCH * 0.28, 0.034, HOLE_PITCH * 0.28), ghostMat("#c9b56a", 0.75));
      header.position.set(firstLocalX + i * HOLE_PITCH, -0.02, worldZ - DEFAULT_LAYOUT.esp32.z);
      header.userData.ghostable = true;
      header.userData.header = true;
      group.add(header);
    }
  }
}

function setPartLabel(group: THREE.Group | undefined, text: string) {
  if (!group) return;
  const sprite = group.children.find((child) => child instanceof THREE.Sprite) as THREE.Sprite | undefined;
  if (!sprite) return;
  const material = sprite.material as THREE.SpriteMaterial;
  material.map?.dispose();
  fitLabelSprite(sprite, shortenLabel(text, 24), 0.045);
}

function tintPart(group: THREE.Group | undefined, color?: string) {
  if (!group || !color) return;
  const body = group.children.find((child) => child instanceof THREE.Mesh && child.userData.ghostable && !child.userData.header) as THREE.Mesh | undefined;
  if (body?.material instanceof THREE.MeshStandardMaterial) body.material.color = new THREE.Color(color);
}

function paintResistor(group: THREE.Group | undefined, ohms: number) {
  if (!group) return;
  const colors = resistorBands(ohms);
  group.traverse((child) => {
    if (child instanceof THREE.Mesh && typeof child.userData.band === "number" && child.material instanceof THREE.MeshStandardMaterial) {
      child.material.color = new THREE.Color(colors[child.userData.band] ?? "#6b3a1f");
    }
  });
}

function resistorBands(ohms: number): string[] {
  if (ohms === 330) return ["#e67e22", "#e67e22", "#6b3a1f", "#d4af37"];
  if (ohms === 1000) return ["#6b3a1f", "#111111", "#c0392b", "#d4af37"];
  if (ohms === 220) return ["#c0392b", "#c0392b", "#6b3a1f", "#d4af37"];
  return ["#6b3a1f", "#111111", "#c0392b", "#d4af37"];
}

const LED_COLORS: Record<string, string> = {
  red: "#cc3333",
  green: "#2ecc71",
  blue: "#3498db",
  yellow: "#f1c40f",
  white: "#f4f1ea",
};

function paintLed(group: THREE.Group | undefined, colorName: string) {
  if (!group) return;
  const color = LED_COLORS[colorName] ?? LED_COLORS.red;
  group.traverse((child) => {
    if (child instanceof THREE.Mesh && child.userData.ledBody && child.material instanceof THREE.MeshStandardMaterial) {
      child.material.color = new THREE.Color(color);
      child.material.emissive = new THREE.Color(color);
    }
  });
}

function ghostMat(color: string, metalness = 0.1) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.45, transparent: true, opacity: 0.28 });
}

function addLabel(group: THREE.Group, text: string, x: number, y: number, z: number) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(text), depthTest: false }));
  sprite.renderOrder = 11;
  fitLabelSprite(sprite, shortenLabel(text, 24), 0.045);
  sprite.position.set(x, y, z);
  group.add(sprite);
}

function makeParticles() {
  const count = 36;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 0.2;
    positions[i * 3 + 1] = 0.9;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 0.2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const points = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({ color: "#d8d0c8", size: 0.045, transparent: true, opacity: 0.85 }),
  );
  points.visible = false;
  return { points };
}
