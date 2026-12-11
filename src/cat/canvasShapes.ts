// Small path helpers shared by the new character renderers.
export function canvasShapes(ctx: CanvasRenderingContext2D, ink: string) {
  function shape(d: string, fill: string | CanvasGradient, outline = ink, width = 1.5) {
    const path = new Path2D(d);
    ctx.fillStyle = fill; ctx.fill(path); ctx.strokeStyle = outline; ctx.lineWidth = width; ctx.lineJoin = "round"; ctx.stroke(path);
  }
  function oval(x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
  }
  function curve(d: string, color = ink, width = 2) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.stroke(new Path2D(d));
  }
  function gradient(top: string, bottom: string, y1 = 50, y2 = 190) {
    const fill = ctx.createLinearGradient(0, y1, 0, y2);
    fill.addColorStop(0, top); fill.addColorStop(1, bottom); return fill;
  }
  function star(x: number, y: number, r: number, color: string) {
    shape(`M${x} ${y - r} Q${x + r * 0.25} ${y - r * 0.25} ${x + r} ${y} Q${x + r * 0.25} ${y + r * 0.25} ${x} ${y + r} Q${x - r * 0.25} ${y + r * 0.25} ${x - r} ${y} Q${x - r * 0.25} ${y - r * 0.25} ${x} ${y - r} Z`, color, color, 0.5);
  }
  return { shape, oval, curve, gradient, star };
}
