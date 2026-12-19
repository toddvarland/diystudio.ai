export interface PartPose {
  x: number;
  z: number;
  rot: number;
}

export type Layout = Record<string, PartPose>;

export const MOVABLE_PARTS = ["esp32", "resistor", "led", "max485"] as const;

export const DEFAULT_LAYOUT: Layout = {
  esp32: { x: -0.34, z: 0.04, rot: 0 },
  resistor: { x: 0.18, z: -0.15, rot: 0 },
  led: { x: 0.4, z: -0.15, rot: 0 },
  max485: { x: 0.28, z: 0.22, rot: 0 },
};

export const PIN_OFFSETS: Record<string, { part: string; x: number; z: number; y: number }> = {
  "esp32.3v3": { part: "esp32", x: -0.14, z: -0.13, y: 0.91 },
  "esp32.gnd": { part: "esp32", x: -0.05, z: -0.13, y: 0.91 },
  "esp32.vin": { part: "esp32", x: 0.04, z: -0.13, y: 0.91 },
  "esp32.gpio2": { part: "esp32", x: -0.14, z: 0.13, y: 0.91 },
  "esp32.gpio4": { part: "esp32", x: -0.05, z: 0.13, y: 0.91 },
  "esp32.gpio16": { part: "esp32", x: 0.04, z: 0.13, y: 0.91 },
  "esp32.gpio17": { part: "esp32", x: 0.13, z: 0.13, y: 0.91 },
  "res.a": { part: "resistor", x: -0.08, z: 0, y: 0.91 },
  "res.b": { part: "resistor", x: 0.08, z: 0, y: 0.91 },
  "led.anode": { part: "led", x: -0.03, z: 0, y: 0.93 },
  "led.cathode": { part: "led", x: 0.03, z: 0, y: 0.93 },
  "max.vcc": { part: "max485", x: -0.12, z: -0.1, y: 0.91 },
  "max.gnd": { part: "max485", x: -0.04, z: -0.1, y: 0.91 },
  "max.ro": { part: "max485", x: 0.04, z: -0.1, y: 0.91 },
  "max.di": { part: "max485", x: 0.12, z: -0.1, y: 0.91 },
  "max.de": { part: "max485", x: -0.12, z: 0.1, y: 0.91 },
  "max.re": { part: "max485", x: -0.04, z: 0.1, y: 0.91 },
  "max.a": { part: "max485", x: 0.04, z: 0.1, y: 0.91 },
  "max.b": { part: "max485", x: 0.12, z: 0.1, y: 0.91 },
};

export function cloneLayout(layout: Layout = DEFAULT_LAYOUT): Layout {
  return Object.fromEntries(Object.entries(layout).map(([id, pose]) => [id, { ...pose }]));
}

export function snap(value: number): number {
  return Math.round(value / 0.027) * 0.027;
}

export function clampToBreadboard(x: number, z: number): { x: number; z: number } {
  return {
    x: Math.min(0.68, Math.max(-0.72, snap(x))),
    z: Math.min(0.34, Math.max(-0.28, snap(z))),
  };
}

export function worldFromLocal(pose: PartPose, localX: number, localZ: number): { x: number; z: number } {
  const rad = (pose.rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: pose.x + localX * cos + localZ * sin,
    z: pose.z - localX * sin + localZ * cos,
  };
}
