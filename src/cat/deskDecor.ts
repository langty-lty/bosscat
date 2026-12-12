export interface DeskDecorState {
  nightShift: boolean;
  sprout: boolean;
  dualMonitor: boolean;
  goldKeyboard: boolean;
  luckyCat: boolean;
}

export function isNightShiftHour(hour: number): boolean {
  return Number.isFinite(hour) && hour >= 0 && hour < 24 && (hour >= 22 || hour < 6);
}

export function computeDeskDecor(input: { enabled?: boolean; hour?: number; totalTokens?: number; toolCalls?: number; activeSeconds?: number }): DeskDecorState {
  const enabled = input.enabled !== false;
  const positive = (value = 0) => Number.isFinite(value) ? Math.max(0, value) : 0;
  const tokens = positive(input.totalTokens);
  return {
    nightShift: enabled && isNightShiftHour(input.hour ?? new Date().getHours()),
    sprout: enabled && (tokens >= 10_000 || positive(input.toolCalls) >= 5),
    dualMonitor: enabled && (tokens >= 1_000_000 || positive(input.activeSeconds) >= 1800),
    goldKeyboard: enabled && tokens >= 10_000_000,
    luckyCat: enabled && tokens >= 50_000_000,
  };
}

/** Vector ornaments use the same 300 × 280 desk coordinates as every character. */
export function drawDeskOrnaments(ctx: CanvasRenderingContext2D, decor: DeskDecorState, time: number, accent: string, lampStand = true): void {
  const t = Number.isFinite(time) ? time : 0;
  const oval = (x: number, y: number, rx: number, ry: number, color: string, rotation = 0) => {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  };
  const round = (x: number, y: number, w: number, h: number, radius: number, color: string) => {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fillStyle = color; ctx.fill();
  };
  ctx.save();
  if (decor.nightShift) {
    ctx.save(); ctx.translate(66, 193); ctx.scale(57, 17);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, '#ffd78355'); glow.addColorStop(1, '#ffd78300');
    ctx.fillStyle = glow; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
    if (lampStand) {
      oval(42, 188, 12, 3, '#9f7844');
      ctx.beginPath(); ctx.moveTo(42, 187); ctx.lineTo(42, 161); ctx.lineTo(34, 150);
      ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.strokeStyle = '#d6ad65'; ctx.stroke();
      ctx.save(); ctx.shadowColor = '#ffd481'; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.moveTo(25, 157); ctx.quadraticCurveTo(34, 139, 43, 157); ctx.closePath(); ctx.fillStyle = '#e8be6b'; ctx.fill();
      oval(34, 157, 8, 2, '#fff0bb'); ctx.restore();
    }
    // Crescent geometry stays crisp at small scales, without emoji font dependence.
    ctx.save(); ctx.shadowColor = '#ffe3a0'; ctx.shadowBlur = 7;
    ctx.beginPath(); ctx.moveTo(257, 48); ctx.bezierCurveTo(243, 49, 243, 65, 257, 66);
    ctx.bezierCurveTo(248, 61, 250, 52, 257, 48); ctx.fillStyle = '#ffe5a5'; ctx.fill(); ctx.restore();
    ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 1.5) ** 2;
    ctx.beginPath(); ctx.moveTo(267, 59); ctx.lineTo(267, 65); ctx.moveTo(264, 62); ctx.lineTo(270, 62);
    ctx.lineWidth = 1; ctx.strokeStyle = '#fff0c7'; ctx.stroke(); ctx.globalAlpha = 1;
  }
  if (decor.dualMonitor) {
    round(60, 174, 3, 12, 1, '#68758c'); oval(61, 186, 10, 2, '#38475e');
    ctx.save(); ctx.translate(58, 162); ctx.rotate(-0.08);
    round(-17, -12, 34, 24, 3, '#0d1729'); ctx.strokeStyle = '#7489a6'; ctx.lineWidth = 1; ctx.stroke();
    round(-14, -9, 28, 17, 1, '#20364c');
    for (let i = 0; i < 4; i++) round(-11 + (i % 2) * 3, -6 + i * 3.5, 10 + (i % 3) * 3, 1, 0.5, i % 2 ? '#85f1ca' : accent);
    ctx.restore();
  }
  if (decor.sprout) {
    oval(252, 205, 10, 2, '#10182755');
    ctx.beginPath(); ctx.moveTo(245, 194); ctx.lineTo(259, 194); ctx.lineTo(257, 204); ctx.lineTo(247, 204); ctx.closePath(); ctx.fillStyle = '#be785f'; ctx.fill();
    round(244, 193, 16, 4, 1.5, '#e1a07b'); oval(252, 194, 6, 1.5, '#5c443c');
    const sway = Math.sin(t * 1.6) * 0.1;
    ctx.save(); ctx.translate(252, 193); ctx.rotate(sway);
    round(-1, -10, 2, 11, 1, '#64b68a');
    oval(-4, -9, 6, 3, '#83d6a0', 0.6); oval(4, -14, 6, 3, '#5fbd8c', -0.6); ctx.restore();
  }
  if (decor.luckyCat) {
    oval(232, 201, 9, 2, '#10182755');
    oval(232, 194, 7, 7, '#e8be6b');
    ctx.beginPath(); ctx.moveTo(226, 185); ctx.lineTo(226, 179); ctx.lineTo(230, 182); ctx.lineTo(234, 182); ctx.lineTo(238, 179); ctx.lineTo(238, 185); ctx.closePath(); ctx.fillStyle = '#e8be6b'; ctx.fill();
    oval(232, 185, 6, 5, '#f4d58a'); oval(230, 185, 0.7, 1, '#4a3b2a'); oval(234, 185, 0.7, 1, '#4a3b2a');
    round(228, 189, 8, 2, 1, '#c87163'); oval(231, 195, 2, 3, '#fff0b3');
    oval(240, 188 + Math.sin(t * 2.6) * 1.5, 2.5, 4, '#f4d58a', -0.3);
  }
  ctx.restore();
}
