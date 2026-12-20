import * as THREE from "three";
import {
  BOARD_COLS,
  BOARD_FACE_DEPTH,
  BOARD_FACE_WIDTH,
  HOLE_PITCH,
  TERMINAL_ROWS,
  holePosition,
  holeX,
  holeZ,
  worldToCanvas,
  type HoleRow,
} from "./grid";

export function canvasTexture(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w = 512, h = 256): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function shortenLabel(text: string, max = 24): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, Math.max(1, max - 1))}…`;
}

export function labelTexture(text: string, fg = "#f7f1e6", bg = "rgba(12,10,8,0.9)"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = "bold 42px sans-serif";
  const padX = 20;
  const padY = 14;
  if (ctx) ctx.font = font;
  const textWidth = ctx ? Math.ceil(ctx.measureText(text).width) : text.length * 24;
  canvas.width = Math.max(48, textWidth + padX * 2);
  canvas.height = 42 + padY * 2;
  if (ctx) {
    ctx.font = font;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function fitLabelSprite(sprite: THREE.Sprite, text: string, height: number) {
  const material = sprite.material as THREE.SpriteMaterial;
  material.map?.dispose();
  const map = labelTexture(text);
  material.map = map;
  material.needsUpdate = true;
  const image = map.image as HTMLCanvasElement;
  sprite.scale.set(height * (image.width / image.height), height, 1);
}

export function woodTexture(): THREE.CanvasTexture {
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#8a5a32";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 28; i += 1) {
      ctx.strokeStyle = i % 2 ? "rgba(90,50,24,0.28)" : "rgba(196,140,82,0.22)";
      ctx.lineWidth = 6 + (i % 4);
      ctx.beginPath();
      ctx.moveTo(0, i * 18);
      ctx.bezierCurveTo(w * 0.3, i * 18 + 8, w * 0.7, i * 18 - 8, w, i * 18 + 4);
      ctx.stroke();
    }
  }, 512, 512);
}

export function breadboardTexture(): THREE.CanvasTexture {
  const texW = 2048;
  const texH = Math.round(texW * (BOARD_FACE_DEPTH / BOARD_FACE_WIDTH));
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#f4efe4";
    ctx.fillRect(0, 0, w, h);

    const pitchPx = (HOLE_PITCH / BOARD_FACE_WIDTH) * w;
    const holeR = pitchPx * 0.16;

    const railBand = (row: HoleRow, color: string) => {
      const y = worldToCanvas(0, holeZ(row), w, h).y;
      ctx.fillStyle = color;
      ctx.fillRect(pitchPx, y - pitchPx * 0.28, w - pitchPx * 2, pitchPx * 0.56);
    };
    railBand("top+", "#c0392b");
    railBand("top-", "#2457a6");
    railBand("bot-", "#2457a6");
    railBand("bot+", "#c0392b");

    const channelTop = worldToCanvas(0, (holeZ("e") + holeZ("f")) / 2 - HOLE_PITCH * 0.7, w, h).y;
    const channelBot = worldToCanvas(0, (holeZ("e") + holeZ("f")) / 2 + HOLE_PITCH * 0.7, w, h).y;
    ctx.fillStyle = "#d9d0c0";
    ctx.fillRect(pitchPx, channelTop, w - pitchPx * 2, channelBot - channelTop);

    ctx.font = `${Math.max(12, pitchPx * 0.42)}px sans-serif`;
    ctx.fillStyle = "#6b6258";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const row of TERMINAL_ROWS) {
      const left = worldToCanvas(holeX(1) - HOLE_PITCH * 1.15, holeZ(row), w, h);
      const right = worldToCanvas(holeX(BOARD_COLS) + HOLE_PITCH * 1.15, holeZ(row), w, h);
      ctx.fillText(row, left.x, left.y);
      ctx.fillText(row, right.x, right.y);
    }
    for (const [row, mark] of [
      ["top+", "+"],
      ["top-", "−"],
      ["bot-", "−"],
      ["bot+", "+"],
    ] as Array<[HoleRow, string]>) {
      const left = worldToCanvas(holeX(1) - HOLE_PITCH * 1.15, holeZ(row), w, h);
      ctx.fillStyle = row.endsWith("+") ? "#c0392b" : "#2457a6";
      ctx.fillText(mark, left.x, left.y);
    }

    for (let col = 1; col <= BOARD_COLS; col += 1) {
      if (col === 1 || col % 5 === 0) {
        const label = worldToCanvas(holeX(col), holeZ("a") - HOLE_PITCH * 0.85, w, h);
        ctx.fillStyle = "#6b6258";
        ctx.fillText(String(col), label.x, label.y);
      }
      const rows: HoleRow[] = ["top+", "top-", ...TERMINAL_ROWS, "bot-", "bot+"];
      for (const row of rows) {
        const hole = holePosition(col, row);
        const p = worldToCanvas(hole.x, hole.z, w, h);
        ctx.fillStyle = "#2b2722";
        ctx.beginPath();
        ctx.arc(p.x, p.y, holeR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, texW, texH);
}

export function matTexture(): THREE.CanvasTexture {
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#1f6f6a";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(180, 230, 220, 0.22)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }, 512, 512);
}

export function psuTexture(volts: string, amps: string, alert: boolean): THREE.CanvasTexture {
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#101418";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = alert ? "#ff5a4a" : "#7CFFB2";
    ctx.font = "bold 72px monospace";
    ctx.fillText(`${volts} V`, 28, 100);
    ctx.fillText(`${amps} A`, 28, 190);
    ctx.font = "28px sans-serif";
    ctx.fillStyle = alert ? "#ffd0c8" : "#9ad7c0";
    ctx.fillText(alert ? "OVERCURRENT" : "BENCH PSU", 28, 236);
  }, 512, 256);
}

export function scopeTexture(mode: "idle" | "ok" | "uart-error" | "fault", t: number): THREE.CanvasTexture {
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#07140f";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(80,160,120,0.25)";
    for (let x = 0; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.strokeStyle = mode === "fault" ? "#ff5a4a" : mode === "uart-error" ? "#ffbf47" : "#6dffb0";
    ctx.lineWidth = 3;
    for (let x = 0; x < w; x += 4) {
      let y = h / 2;
      if (mode === "ok") y += Math.sin(x * 0.08 + t * 6) * 28 * (Math.sin(t * 8) > 0 ? 1 : 0.2);
      if (mode === "uart-error") y += (Math.sin(x * 0.4 + t * 20) > 0 ? 36 : -36);
      if (mode === "fault") y += Math.sin(x * 0.2 + t * 30) * 50;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = "#d7ffe9";
    ctx.font = "24px sans-serif";
    ctx.fillText(mode === "ok" ? "UART / RS-485 OK" : mode === "uart-error" ? "BUS ERROR" : mode === "fault" ? "FAULT" : "SCOPE IDLE", 16, 28);
  }, 512, 256);
}
