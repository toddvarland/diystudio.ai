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

export function breadboardTexture(): THREE.CanvasTexture {
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#f4efe4";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#e7e0d2";
    ctx.fillRect(0, 0, w, 18);
    ctx.fillRect(0, h - 18, w, 18);

    const drawRail = (y: number, color: string, mark: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(36, y, w - 72, 8);
      ctx.fillStyle = color;
      ctx.font = "bold 22px sans-serif";
      ctx.fillText(mark, 10, y + 10);
      ctx.fillText(mark, w - 28, y + 10);
    };
    drawRail(28, "#c0392b", "+");
    drawRail(48, "#2457a6", "−");
    drawRail(h - 56, "#2457a6", "−");
    drawRail(h - 36, "#c0392b", "+");

    ctx.fillStyle = "#d9d0c0";
    ctx.fillRect(36, h * 0.46, w - 72, h * 0.08);

    const cols = 30;
    const left = 48;
    const right = w - 48;
    const colW = (right - left) / (cols - 1);
    const banks = [
      { labels: ["a", "b", "c", "d", "e"], y0: 78 },
      { labels: ["f", "g", "h", "i", "j"], y0: h * 0.58 },
    ];
    ctx.font = "16px sans-serif";
    ctx.fillStyle = "#6b6258";
    banks.forEach((bank) => {
      bank.labels.forEach((label, row) => {
        ctx.fillText(label, 22, bank.y0 + row * 16 + 5);
        ctx.fillText(label, w - 34, bank.y0 + row * 16 + 5);
      });
    });
    for (let col = 0; col < cols; col += 1) {
      const x = left + col * colW;
      if (col % 5 === 0) {
        ctx.fillStyle = "#6b6258";
        ctx.fillText(String(col + 1), x - 6, 72);
      }
      for (const bank of banks) {
        for (let row = 0; row < 5; row += 1) {
          ctx.fillStyle = "#2b2722";
          ctx.beginPath();
          ctx.arc(x, bank.y0 + row * 16, 3.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = "#2b2722";
      ctx.beginPath();
      ctx.arc(x, 32, 2.6, 0, Math.PI * 2);
      ctx.arc(x, 52, 2.6, 0, Math.PI * 2);
      ctx.arc(x, h - 52, 2.6, 0, Math.PI * 2);
      ctx.arc(x, h - 32, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 1024, 512);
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
