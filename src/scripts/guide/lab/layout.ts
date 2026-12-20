import { BOARD_COLS, HOLE_PITCH, allHoles, holePosition, holeX, holeZ, isDualBoard, setDualBoard, snapToHole, type HoleRow } from "./grid";

export interface PartPose {
  x: number;
  z: number;
  rot: number;
}

export type Layout = Record<string, PartPose>;

export const MOVABLE_PARTS = ["esp32", "resistor", "led", "max485"] as const;

const ESP_FIRST_COL = 18;
const ESP_PINS = 15;

export const ESP32_HEADER = {
  firstCol: ESP_FIRST_COL,
  pins: ESP_PINS,
  backRow: "b" as HoleRow,
  frontRow: "i" as HoleRow,
  frontBoard: 0,
};

function rowsForSpan(span: number): { back: HoleRow; front: HoleRow } {
  if (span >= 11) return { back: "a", front: "j" };
  if (span <= 7) return { back: "c", front: "h" };
  return { back: "b", front: "i" };
}

function espPin(index: number, row: HoleRow, board = 0): { x: number; z: number } {
  const hole = holePosition(ESP32_HEADER.firstCol + index, row, board);
  return {
    x: hole.x - DEFAULT_LAYOUT.esp32.x,
    z: hole.z - DEFAULT_LAYOUT.esp32.z,
  };
}

export function espHeaderZ(): { back: number; front: number } {
  if (isDualBoard() && ESP32_HEADER.frontBoard === 1) {
    return { back: holeZ(ESP32_HEADER.backRow, 0), front: holeZ(ESP32_HEADER.frontRow, 1) };
  }
  return { back: holeZ(ESP32_HEADER.backRow), front: holeZ(ESP32_HEADER.frontRow) };
}

/** Keep ESP32 header pins on the shared hole grid when a replacement changes pin count or row span. */
export function applyEspGeometry(pinCount = 15, rowSpan = 9, dual = isDualBoard()) {
  const pins = Math.max(8, Math.min(22, Math.round(pinCount)));
  const wideBridge = dual && rowSpan >= 10;
  setDualBoard(dual, rowSpan);
  const rows = wideBridge ? { back: "j" as HoleRow, front: "a" as HoleRow } : rowsForSpan(rowSpan);
  ESP32_HEADER.pins = pins;
  ESP32_HEADER.backRow = rows.back;
  ESP32_HEADER.frontRow = rows.front;
  ESP32_HEADER.frontBoard = wideBridge ? 1 : 0;
  ESP32_HEADER.firstCol = 18;
  const backZ = holeZ(rows.back, 0);
  const frontZ = holeZ(rows.front, wideBridge ? 1 : 0);
  DEFAULT_LAYOUT.esp32.x = holeX(ESP32_HEADER.firstCol + (pins - 1) / 2);
  DEFAULT_LAYOUT.esp32.z = wideBridge ? (backZ + frontZ) / 2 : 0;
  const backPins: Array<[string, number]> = [
    ["esp32.3v3", 1],
    ["esp32.gnd", 3],
    ["esp32.vin", 5],
  ];
  const frontPins: Array<[string, number]> = [
    ["esp32.gpio2", 1],
    ["esp32.gpio4", 3],
    ["esp32.gpio16", 5],
    ["esp32.gpio17", 7],
    ["esp32.gpio18", 8],
    ["esp32.gpio21", Math.min(10, pins - 1)],
  ];
  for (const [id, index] of backPins) Object.assign(PIN_OFFSETS[id], espPin(Math.min(index, pins - 1), rows.back, 0));
  for (const [id, index] of frontPins) {
    Object.assign(PIN_OFFSETS[id], espPin(Math.min(index, pins - 1), rows.front, wideBridge ? 1 : 0));
  }
}

export const DEFAULT_LAYOUT: Layout = {
  esp32: { x: holeX(ESP_FIRST_COL + (ESP_PINS - 1) / 2), z: 0, rot: 0 },
  resistor: { x: holeX(43), z: holeZ("c"), rot: 0 },
  led: { x: holeX(51), z: holeZ("c"), rot: 0 },
  max485: { x: holeX(41), z: holeZ("i"), rot: 0 },
};

const REFERENCE_PIN: Record<string, string> = {
  esp32: "esp32.3v3",
  resistor: "res.a",
  led: "led.anode",
  max485: "max.vcc",
};

const BASE_PIN_IDS = new Set([
  "esp32.3v3",
  "esp32.gnd",
  "esp32.vin",
  "esp32.gpio2",
  "esp32.gpio4",
  "esp32.gpio16",
  "esp32.gpio17",
  "esp32.gpio18",
  "esp32.gpio21",
  "res.a",
  "res.b",
  "led.anode",
  "led.cathode",
  "max.vcc",
  "max.gnd",
  "max.ro",
  "max.di",
  "max.de",
  "max.re",
  "max.a",
  "max.b",
]);

export function clearHelperPins() {
  for (const id of Object.keys(PIN_OFFSETS)) {
    if (!BASE_PIN_IDS.has(id)) delete PIN_OFFSETS[id];
  }
  for (const id of Object.keys(REFERENCE_PIN)) {
    if (!["esp32", "resistor", "led", "max485"].includes(id)) delete REFERENCE_PIN[id];
  }
}

export function registerHelperPins(
  partId: string,
  pins: Array<{ id: string; col: number; row: string }>,
  origin: { x: number; z: number },
) {
  if (!pins.length) return;
  REFERENCE_PIN[partId] = pins[0].id;
  for (const pin of pins) {
    const hole = holePosition(pin.col, pin.row as HoleRow);
    PIN_OFFSETS[pin.id] = { part: partId, x: hole.x - origin.x, z: hole.z - origin.z, y: 0.858 };
  }
}

function maxPin(index: number, row: HoleRow): { x: number; z: number } {
  const hole = holePosition(40 + index, row);
  const origin = DEFAULT_LAYOUT.max485;
  return { x: hole.x - origin.x, z: hole.z - origin.z };
}

export const PIN_OFFSETS: Record<string, { part: string; x: number; z: number; y: number }> = {
  "esp32.3v3": { part: "esp32", ...espPin(1, "b"), y: 0.858 },
  "esp32.gnd": { part: "esp32", ...espPin(3, "b"), y: 0.858 },
  "esp32.vin": { part: "esp32", ...espPin(5, "b"), y: 0.858 },
  "esp32.gpio2": { part: "esp32", ...espPin(1, "i"), y: 0.858 },
  "esp32.gpio4": { part: "esp32", ...espPin(3, "i"), y: 0.858 },
  "esp32.gpio16": { part: "esp32", ...espPin(5, "i"), y: 0.858 },
  "esp32.gpio17": { part: "esp32", ...espPin(7, "i"), y: 0.858 },
  "esp32.gpio18": { part: "esp32", ...espPin(8, "i"), y: 0.858 },
  "esp32.gpio21": { part: "esp32", ...espPin(10, "i"), y: 0.858 },
  "res.a": { part: "resistor", x: holeX(40) - DEFAULT_LAYOUT.resistor.x, z: 0, y: 0.858 },
  "res.b": { part: "resistor", x: holeX(46) - DEFAULT_LAYOUT.resistor.x, z: 0, y: 0.858 },
  "led.anode": { part: "led", x: holeX(50) - DEFAULT_LAYOUT.led.x, z: 0, y: 0.858 },
  "led.cathode": { part: "led", x: holeX(52) - DEFAULT_LAYOUT.led.x, z: 0, y: 0.858 },
  "max.vcc": { part: "max485", ...maxPin(0, "g"), y: 0.858 },
  "max.gnd": { part: "max485", ...maxPin(1, "g"), y: 0.858 },
  "max.ro": { part: "max485", ...maxPin(2, "g"), y: 0.858 },
  "max.di": { part: "max485", ...maxPin(3, "g"), y: 0.858 },
  "max.de": { part: "max485", ...maxPin(0, "j"), y: 0.858 },
  "max.re": { part: "max485", ...maxPin(1, "j"), y: 0.858 },
  "max.a": { part: "max485", ...maxPin(2, "j"), y: 0.858 },
  "max.b": { part: "max485", ...maxPin(3, "j"), y: 0.858 },
};

export function cloneLayout(layout: Layout = DEFAULT_LAYOUT): Layout {
  return Object.fromEntries(Object.entries(layout).map(([id, pose]) => [id, { ...pose }]));
}

export function snap(value: number): number {
  return snapToHole(value);
}

export function clampToBreadboard(x: number, z: number): { x: number; z: number } {
  const minX = holeX(1);
  const maxX = holeX(BOARD_COLS);
  const minZ = holeZ("top+");
  const maxZ = isDualBoard() ? holeZ("bot+", 1) : holeZ("bot+");
  return {
    x: Math.min(maxX, Math.max(minX, snap(x))),
    z: Math.min(maxZ, Math.max(minZ, z)),
  };
}

function pinsOnHoles(partId: string, pose: PartPose): boolean {
  const holes = allHoles();
  for (const offset of Object.values(PIN_OFFSETS)) {
    if (offset.part !== partId) continue;
    const world = worldFromLocal(pose, offset.x, offset.z);
    const seated = holes.some((hole) => Math.hypot(hole.x - world.x, hole.z - world.z) < 1e-6);
    if (!seated) return false;
  }
  return true;
}

/** Snap a part so every pin lands in a breadboard hole, preferring the nearest seat. */
export function snapPoseToHoles(partId: string, pose: PartPose): PartPose {
  const refId = REFERENCE_PIN[partId];
  const offset = refId ? PIN_OFFSETS[refId] : undefined;
  if (!offset) {
    const hole = clampToBreadboard(pose.x, pose.z);
    return { ...pose, x: hole.x, z: snap(pose.z) };
  }
  const desired = worldFromLocal(pose, offset.x, offset.z);
  const rotated = worldFromLocal({ x: 0, z: 0, rot: pose.rot }, offset.x, offset.z);
  let best: PartPose | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const hole of allHoles()) {
    const candidate = { ...pose, x: hole.x - rotated.x, z: hole.z - rotated.z };
    if (!pinsOnHoles(partId, candidate)) continue;
    const dist = Math.hypot(hole.x - desired.x, hole.z - desired.z);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best ?? pose;
}

/** Rotate to the next orientation whose pins all seat in breadboard holes. */
export function nextSeatedRotation(partId: string, pose: PartPose): PartPose {
  for (let step = 1; step <= 4; step += 1) {
    const candidate = snapPoseToHoles(partId, { ...pose, rot: (pose.rot + step * 90) % 360 });
    if (pinsOnHoles(partId, candidate)) return candidate;
  }
  return pose;
}

export function worldFromLocal(pose: PartPose, localX: number, localZ: number): { x: number; z: number } {
  const rad = (pose.rot * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  return {
    x: pose.x + localX * cos + localZ * sin,
    z: pose.z - localX * sin + localZ * cos,
  };
}

export { HOLE_PITCH };
