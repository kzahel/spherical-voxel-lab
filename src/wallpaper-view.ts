import type { RegionSeedPolicy, WallpaperResult } from "./atlas";

export interface WallpaperUpdate {
  results: readonly WallpaperResult[];
  selectedPolicy: RegionSeedPolicy;
}

const POLICY_LABELS: Record<RegionSeedPolicy, string> = {
  parent: "Parent inheritance",
  geographic: "Geographic gauge",
  "cube-gauge": "Cube-like gauge",
};

function correctionColor(radians: number): string {
  const degrees = Math.abs(radians) * 180 / Math.PI;
  if (degrees < 1) return "#30749b";
  if (degrees < 10) return "#3a9a6b";
  if (degrees < 45) return "#c69b35";
  if (degrees < 80) return "#d56b42";
  return "#dc4f7e";
}

function perimeterPoint(
  index: number,
  count: number,
  vertices: readonly { x: number; y: number }[],
): { x: number; y: number } {
  const progress = ((index % count) + count) % count / count;
  const leg = Math.min(2, Math.floor(progress * 3));
  const amount = progress * 3 - leg;
  const from = vertices[leg]!;
  const to = vertices[(leg + 1) % 3]!;
  return {
    x: from.x + (to.x - from.x) * amount,
    y: from.y + (to.y - from.y) * amount,
  };
}

export class WallpaperView {
  private readonly context: CanvasRenderingContext2D;
  private data: WallpaperUpdate | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("2D canvas is unavailable");
    this.context = context;
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute(
      "aria-label",
      "Regional atlas wallpaper loop showing boundary rotation corrections for three frame seeding policies",
    );
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  update(data: WallpaperUpdate): void {
    this.data = data;
    this.draw();
  }

  private resize(): { width: number; height: number } {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    const pixelRatio = Math.min(2, window.devicePixelRatio);
    this.canvas.width = Math.round(width * pixelRatio);
    this.canvas.height = Math.round(height * pixelRatio);
    this.context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    return { width, height };
  }

  private draw(): void {
    const { width, height } = this.resize();
    const context = this.context;
    context.clearRect(0, 0, width, height);
    if (!this.data) return;
    const selected = this.data.results.find((result) => result.policy === this.data!.selectedPolicy);
    if (!selected) return;

    context.font = "12px Inter, system-ui, sans-serif";
    context.textBaseline = "middle";
    const compact = width < 700;
    const triangleArea = compact
      ? { x: 20, y: 26, width: width - 40, height: 205 }
      : { x: 24, y: 28, width: width * 0.42, height: height - 54 };
    const comparisonArea = compact
      ? { x: 20, y: 255, width: width - 40, height: height - 272 }
      : { x: width * 0.48, y: 34, width: width * 0.49 - 22, height: height - 62 };

    this.drawTriangle(selected, triangleArea);
    this.drawComparison(this.data.results, comparisonArea);

    context.fillStyle = "#8094a3";
    context.textAlign = "left";
    context.fillText("low correction", comparisonArea.x, height - 12);
    context.fillStyle = "#dc4f7e";
    context.textAlign = "right";
    context.fillText("large correction / closing debt", comparisonArea.x + comparisonArea.width, height - 12);
  }

  private drawTriangle(
    result: WallpaperResult,
    area: { x: number; y: number; width: number; height: number },
  ): void {
    const context = this.context;
    const radius = Math.min(area.width * 0.42, area.height * 0.43);
    const centerX = area.x + area.width / 2;
    const centerY = area.y + area.height / 2 + 8;
    const vertices = [
      { x: centerX, y: centerY - radius },
      { x: centerX + radius * 0.9, y: centerY + radius * 0.66 },
      { x: centerX - radius * 0.9, y: centerY + radius * 0.66 },
    ];
    const count = result.transitions.length;

    context.fillStyle = "#b7c7d2";
    context.textAlign = "center";
    context.fillText(POLICY_LABELS[result.policy], centerX, area.y + 2);

    result.transitions.forEach((transition, index) => {
      const from = perimeterPoint(index, count, vertices);
      const to = perimeterPoint(index + 1, count, vertices);
      context.strokeStyle = correctionColor(transition.rotation);
      context.lineWidth = transition.closing ? 6 : 4;
      context.beginPath();
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.stroke();

      context.fillStyle = transition.closing ? "#f2d06b" : "#d8e3ea";
      context.beginPath();
      context.arc(from.x, from.y, transition.closing ? 4.5 : 2.4, 0, Math.PI * 2);
      context.fill();
    });

    const home = perimeterPoint(0, count, vertices);
    context.fillStyle = "#f2d06b";
    context.fillRect(home.x - 7, home.y - 7, 14, 14);
    context.fillStyle = "#0b1015";
    context.textAlign = "center";
    context.fillText("H", home.x, home.y + 0.5);

    context.fillStyle = "#8195a3";
    context.fillText("persistent house / region 0", centerX, area.y + area.height - 2);
  }

  private drawComparison(
    results: readonly WallpaperResult[],
    area: { x: number; y: number; width: number; height: number },
  ): void {
    const context = this.context;
    const rowHeight = area.height / results.length;
    results.forEach((result, row) => {
      const top = area.y + row * rowHeight;
      const labelWidth = Math.min(126, area.width * 0.31);
      const plotX = area.x + labelWidth;
      const plotWidth = Math.max(40, area.width - labelWidth);
      const baseline = top + rowHeight - 16;
      const maximumBar = Math.max(20, rowHeight - 42);
      const barWidth = plotWidth / result.transitions.length;

      context.fillStyle = "#b7c7d2";
      context.textAlign = "left";
      context.fillText(POLICY_LABELS[result.policy], area.x, top + 13);
      context.fillStyle = "#7f939f";
      context.fillText(`${Math.abs(result.closingRotation * 180 / Math.PI).toFixed(1)}° close`, area.x, top + 30);

      context.strokeStyle = "#31414d";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(plotX, baseline);
      context.lineTo(plotX + plotWidth, baseline);
      context.stroke();

      result.transitions.forEach((transition, index) => {
        const normalized = Math.min(1, Math.abs(transition.rotation) / (Math.PI / 2));
        const barHeight = Math.max(1, normalized * maximumBar);
        context.fillStyle = correctionColor(transition.rotation);
        context.fillRect(
          plotX + index * barWidth + 0.5,
          baseline - barHeight,
          Math.max(1, barWidth - 1),
          barHeight,
        );
        if (transition.closing) {
          context.strokeStyle = "#f2d06b";
          context.lineWidth = 1.5;
          context.strokeRect(
            plotX + index * barWidth + 0.5,
            baseline - barHeight,
            Math.max(1, barWidth - 1),
            barHeight,
          );
        }
      });
    });
  }
}
