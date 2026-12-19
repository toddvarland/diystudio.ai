import * as THREE from "three";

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

export function labelTexture(text: string, fg = "#f3efe6", bg = "rgba(20,16,12,0.72)"): THREE.CanvasTexture {
  return canvasTexture((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg;
    ctx.font = "bold 64px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2);
  }, 256, 96);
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
