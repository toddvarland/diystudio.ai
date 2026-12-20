/** Standard breadboard pitch: 0.1 inch, in Three.js world units (meters). */
export const HOLE_PITCH = 0.0254;

export const BOARD_COLS = 63;
export const TERMINAL_ROWS = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"] as const;
export type TerminalRow = (typeof TERMINAL_ROWS)[number];
export type RailRow = "top+" | "top-" | "bot-" | "bot+";
export type HoleRow = TerminalRow | RailRow;

const ROW_Z: Record<HoleRow, number> = {
  "top+": -8.5 * HOLE_PITCH,
  "top-": -7.5 * HOLE_PITCH,
  a: -5.5 * HOLE_PITCH,
  b: -4.5 * HOLE_PITCH,
  c: -3.5 * HOLE_PITCH,
  d: -2.5 * HOLE_PITCH,
  e: -1.5 * HOLE_PITCH,
  f: 1.5 * HOLE_PITCH,
  g: 2.5 * HOLE_PITCH,
  h: 3.5 * HOLE_PITCH,
  i: 4.5 * HOLE_PITCH,
  j: 5.5 * HOLE_PITCH,
  "bot-": 7.5 * HOLE_PITCH,
  "bot+": 8.5 * HOLE_PITCH,
};

export const BOARD_WIDTH = (BOARD_COLS - 1) * HOLE_PITCH + 6 * HOLE_PITCH;
export const BOARD_DEPTH = 20 * HOLE_PITCH;
export const BOARD_FACE_WIDTH = BOARD_WIDTH - 0.04;
export const BOARD_FACE_DEPTH = BOARD_DEPTH - 0.04;

export function holeX(col: number): number {
  return (col - (BOARD_COLS + 1) / 2) * HOLE_PITCH;
}

let dualBoard = false;
let secondBoardZ = 0;

export function isDualBoard(): boolean {
  return dualBoard;
}

export function secondBoardOffset(): number {
  return secondBoardZ;
}

/** Place a second 63-column board along +Z. Wide ESP32s use a gap that keeps both headers on real holes. */
export function setDualBoard(on: boolean, rowSpan = 9) {
  dualBoard = on;
  secondBoardZ = on ? (rowSpan >= 10 ? rowSpan + 11 : 20) * HOLE_PITCH : 0;
}

export function holeZ(row: HoleRow, board = 0): number {
  return ROW_Z[row] + (board === 1 ? secondBoardZ : 0);
}

export function holePosition(col: number, row: HoleRow, board = 0): { x: number; z: number } {
  return { x: holeX(col), z: holeZ(row, board) };
}

export function snapToHole(value: number): number {
  return Math.round(value / HOLE_PITCH) * HOLE_PITCH;
}

export function nearestHole(x: number, z: number): { x: number; z: number; col: number; row: HoleRow } {
  const col = Math.min(BOARD_COLS, Math.max(1, Math.round(x / HOLE_PITCH + (BOARD_COLS + 1) / 2)));
  let row: HoleRow = "e";
  let best = Number.POSITIVE_INFINITY;
  let board = 0;
  const boards = dualBoard ? [0, 1] : [0];
  for (const candidateBoard of boards) {
    for (const candidate of Object.keys(ROW_Z) as HoleRow[]) {
      const dz = Math.abs(holeZ(candidate, candidateBoard) - z);
      if (dz < best) {
        best = dz;
        row = candidate;
        board = candidateBoard;
      }
    }
  }
  return { ...holePosition(col, row, board), col, row };
}

export function allHoles(): Array<{ col: number; row: HoleRow; x: number; z: number }> {
  const holes: Array<{ col: number; row: HoleRow; x: number; z: number }> = [];
  const boards = dualBoard ? [0, 1] : [0];
  for (const board of boards) {
    for (let col = 1; col <= BOARD_COLS; col += 1) {
      for (const row of Object.keys(ROW_Z) as HoleRow[]) {
        holes.push({ col, row, ...holePosition(col, row, board) });
      }
    }
  }
  return holes;
}

/** Map a breadboard-local (x, z) onto the face texture. Canvas +Y follows world +Z. */
export function worldToCanvas(x: number, z: number, texW: number, texH: number): { x: number; y: number } {
  return {
    x: ((x + BOARD_FACE_WIDTH / 2) / BOARD_FACE_WIDTH) * texW,
    y: ((z + BOARD_FACE_DEPTH / 2) / BOARD_FACE_DEPTH) * texH,
  };
}
