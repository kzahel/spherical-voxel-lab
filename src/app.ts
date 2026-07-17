import { Quaternion, Vector3 } from "three";
import "./style.css";
import {
  buildWallpaperComparison,
  type RegionSeedPolicy,
  type WallpaperResult,
} from "./atlas";
import {
  measureChartDrift,
  offsetKey,
  type ChartDriftSummary,
} from "./drift";
import {
  angularDistance,
  clamp,
  makeFrame,
  mapLocalToSphere,
  mapSphereToLocal,
  rotateFrame,
  signedAngleAround,
  tangentAxesAt,
  transportFrameToward,
  travelFrame,
  type ProjectionKind,
  type TangentFrame,
} from "./math";
import { GlobeView, RasterView, VoxelView, type RasterMode } from "./views";
import { WallpaperView } from "./wallpaper-view";
import {
  canonicalFace,
  cellAreaRatio,
  featureAt,
  featureColor,
  featureImageCounts,
  terrainAt,
  type CellSample,
  type PlacedFeature,
} from "./world";

type RecenterMode = "every-step" | "threshold" | "manual";
type FramePolicy = "geographic" | "minimum-drift" | "player-frame";
type ToolMode = "inspect" | "place" | "remove";

interface Settings {
  radius: number;
  sampleSpacing: number;
  viewRadius: number;
  patchRadius: number;
  protectedRadius: number;
  threshold: number;
  projection: ProjectionKind;
  recenterMode: RecenterMode;
  framePolicy: FramePolicy;
}

interface GreatCircleScript {
  kind: "great-circle";
  start: TangentFrame;
  axis: Vector3;
  remaining: number;
}

interface TriangleScript {
  kind: "triangle";
  start: TangentFrame;
  targets: Vector3[];
  targetIndex: number;
}

type ScriptState = GreatCircleScript | TriangleScript;

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Missing #app root");

app.innerHTML = `
  <main class="app-shell">
    <header class="app-header">
      <div>
        <h1>Spherical voxel lab</h1>
        <p class="subtitle">Measure how a canonical sphere drifts, flips cells, and changes mesh columns when sampled through a moving square voxel chart.</p>
      </div>
      <div class="repo-note">WASD or touch controls move · tap cells to use the selected tool</div>
    </header>

    <details class="settings-panel" id="settings-panel" open>
      <summary>World and chart settings</summary>
      <section class="control-deck" aria-label="Experiment controls">
      <div class="control">
        <label for="planet-radius">Planet radius <span id="planet-radius-value"></span></label>
        <input id="planet-radius" type="range" min="0" max="120" step="1" value="18">
      </div>
      <div class="control">
        <label for="view-radius">Visible radius <span id="view-radius-value"></span></label>
        <input id="view-radius" type="range" min="2" max="24" step="1" value="6">
      </div>
      <div class="control">
        <label for="patch-radius">Patch radius <span id="patch-radius-value"></span></label>
        <input id="patch-radius" type="range" min="4" max="32" step="1" value="10">
      </div>
      <div class="control">
        <label for="protected-radius">Protected radius <span id="protected-radius-value"></span></label>
        <input id="protected-radius" type="range" min="1" max="20" step="1" value="4">
      </div>
      <div class="control">
        <label for="threshold">Recenter threshold <span id="threshold-value"></span></label>
        <input id="threshold" type="range" min="1" max="9" step="1" value="3">
      </div>
      <div class="control">
        <label for="projection">Projection</label>
        <select id="projection">
          <option value="exponential">Exponential</option>
          <option value="gnomonic">Gnomonic</option>
          <option value="stereographic">Stereographic</option>
        </select>
      </div>
      <div class="control">
        <label for="recenter-mode">Recenter policy</label>
        <select id="recenter-mode">
          <option value="threshold">At threshold</option>
          <option value="every-step">Every step</option>
          <option value="manual">Manual only</option>
        </select>
      </div>
      <div class="control">
        <label for="frame-policy">Preferred frame</label>
        <select id="frame-policy">
          <option value="geographic">Geographic north/east</option>
          <option value="minimum-drift">Minimum local rotation</option>
          <option value="player-frame">Player/path frame</option>
        </select>
      </div>
      <div class="control">
        <label for="sample-spacing">Diagnostic spacing</label>
        <select id="sample-spacing">
          <option value="1">Every block (1 m)</option>
          <option value="16">Every chunk (16 m)</option>
        </select>
      </div>
      <div class="control-actions">
        <button id="recenter-now">Recenter now</button>
        <button id="reset-player">Reset player</button>
        <button id="clear-path">Clear path</button>
      </div>
      <div class="control-actions">
        <button id="run-great-circle" class="primary">Great-circle lap</button>
        <button id="run-triangle">Transport triangle</button>
        <button id="stop-script">Stop</button>
      </div>
      </section>
    </details>

    <section class="interaction-deck" aria-label="Navigation and editing controls">
      <div class="control-actions move-row" aria-label="Movement">
        <button data-move="forward">Forward</button>
        <button data-move="left">Left</button>
        <button data-move="right">Right</button>
        <button data-move="back">Back</button>
      </div>
      <div class="control-actions move-row" aria-label="Orientation">
        <button data-turn="left">Turn −15°</button>
        <button data-turn="right">Turn +15°</button>
      </div>
      <div class="control-actions tool-row" aria-label="Cell tool">
        <button data-tool="inspect">Inspect</button>
        <button data-tool="place" aria-pressed="true">Place</button>
        <button data-tool="remove">Remove</button>
        <button id="clear-features" class="danger">Clear blocks</button>
      </div>
    </section>

    <section class="metrics" aria-label="Live measurements">
      <div class="metric"><div class="metric-label">Chart distance</div><div class="metric-value" id="metric-chart-distance"></div></div>
      <div class="metric"><div class="metric-label">Max / RMS drift (vox)</div><div class="metric-value" id="metric-drift"></div></div>
      <div class="metric"><div class="metric-label">Integer cell flips</div><div class="metric-value" id="metric-churn"></div></div>
      <div class="metric"><div class="metric-label">Changed mesh columns</div><div class="metric-value" id="metric-mesh-churn"></div></div>
      <div class="metric"><div class="metric-label">Protected-region flips</div><div class="metric-value" id="metric-protected"></div></div>
      <div class="metric"><div class="metric-label">Max visible area error</div><div class="metric-value" id="metric-area-error"></div></div>
      <div class="metric"><div class="metric-label">Feature images 0 / 1 / many</div><div class="metric-value" id="metric-feature-images"></div></div>
      <div class="metric"><div class="metric-label">Path length</div><div class="metric-value" id="metric-path"></div></div>
      <div class="metric"><div class="metric-label">Last closed-loop rotation</div><div class="metric-value" id="metric-holonomy"></div></div>
    </section>

    <nav class="mobile-view-nav" aria-label="Choose linked view">
      <button data-view-target="globe-panel" aria-pressed="true">Globe</button>
      <button data-view-target="voxel-panel">Voxels</button>
      <button data-view-target="raster-panel">Raster</button>
    </nav>

    <section class="views" id="linked-views">
      <article class="panel" id="globe-panel">
        <div class="panel-heading"><h2>Canonical globe</h2><span class="hint">drag to orbit · cyan = active patch · red = antipode</span></div>
        <div class="viewport" id="globe-view"><span class="viewport-label">yellow / blue arrows = transported north / east</span></div>
      </article>
      <article class="panel" id="voxel-panel">
        <div class="panel-heading"><h2>Local voxel bubble</h2><span class="hint">all cubes remain square · click terrain to act</span></div>
        <div class="viewport" id="voxel-view"><span class="viewport-label">dim cells are outside configured vision</span></div>
      </article>
      <article class="panel" id="raster-panel">
        <div class="panel-heading"><h2>Raster correspondence</h2><span class="hint">white = view · cyan = protected</span></div>
        <div class="raster-toolbar" aria-label="Raster overlay">
          <button data-raster="material" aria-pressed="true">Material</button>
          <button data-raster="face">Icosa face</button>
          <button data-raster="area">Area ratio</button>
          <button data-raster="drift">Drift</button>
          <button data-raster="churn">Cell flips</button>
          <button data-raster="features">Features</button>
        </div>
        <div class="raster-wrap"><canvas id="raster-canvas"></canvas></div>
      </article>
    </section>

    <section class="panel atlas-panel" aria-labelledby="atlas-title">
      <div class="panel-heading atlas-heading">
        <div>
          <h2 id="atlas-title">Persistent regional atlas · wallpaper loop</h2>
          <span class="hint">three frozen-region policies around the 90° spherical triangle</span>
        </div>
        <div class="atlas-controls" aria-label="Regional atlas controls">
          <div class="control atlas-policy-control">
            <label for="atlas-policy">Selected policy</label>
            <select id="atlas-policy">
              <option value="parent">Parent inheritance</option>
              <option value="geographic">Geographic gauge</option>
              <option value="cube-gauge">Cube-like gauge</option>
            </select>
          </div>
          <div class="control atlas-region-control">
            <label for="atlas-regions">Regions per edge <span id="atlas-regions-value">8</span></label>
            <input id="atlas-regions" type="range" min="2" max="24" step="1" value="8">
          </div>
        </div>
      </div>
      <div class="atlas-readouts" aria-label="Wallpaper loop measurements">
        <div><span>Expected / transported</span><strong id="atlas-expected"></strong></div>
        <div><span>Closing boundary</span><strong id="atlas-closing"></strong></div>
        <div><span>Largest boundary</span><strong id="atlas-largest"></strong></div>
        <div><span>Closing phase</span><strong id="atlas-phase"></strong></div>
        <div><span>Region length</span><strong id="atlas-region-length"></strong></div>
        <div><span>House lineage</span><strong id="atlas-house"></strong></div>
      </div>
      <div class="wallpaper-wrap"><canvas id="wallpaper-canvas"></canvas></div>
      <div class="atlas-detail" id="atlas-detail"></div>
    </section>

    <footer class="bottom-bar">
      <div id="selection-detail">Select a voxel to inspect its canonical footprint.</div>
      <div class="keyboard-help">Shift-click removes · touch users select Remove · scripted paths preserve placed features</div>
    </footer>
  </main>
`;

function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

const settings: Settings = {
  radius: 18,
  sampleSpacing: 1,
  viewRadius: 6,
  patchRadius: 10,
  protectedRadius: 4,
  threshold: 3,
  projection: "exponential",
  recenterMode: "threshold",
  framePolicy: "geographic",
};

const initialFrame = makeFrame(new Vector3(1, 0, 0), new Vector3(0, 0, 1));
let player = cloneFrame(initialFrame);
let chart = cloneFrame(initialFrame);
let cells: CellSample[] = [];
let playerLocal = { x: 0, z: 0 };
let selected: CellSample | null = null;
let features: PlacedFeature[] = [];
let nextFeatureId = 1;
let path: Vector3[] = [player.anchor.clone()];
let pathLength = 0;
let tool: ToolMode = "place";
let rasterMode: RasterMode = "material";
let lastChurn = 0;
let lastMeshChurn = 0;
let lastProtectedChanges = 0;
let lastDrift: ChartDriftSummary | null = null;
let cumulativeMeshChanges = 0;
let loopRotation: number | null = null;
let script: ScriptState | null = null;
let scriptTimer: number | null = null;
let atlasPolicy: RegionSeedPolicy = "parent";
let atlasRegionsPerLeg = 8;
let wallpaperResults: WallpaperResult[] = [];

const globe = new GlobeView(element("#globe-view"));
const voxel = new VoxelView(element("#voxel-view"));
const raster = new RasterView(element<HTMLCanvasElement>("#raster-canvas"));
const wallpaper = new WallpaperView(element<HTMLCanvasElement>("#wallpaper-canvas"));
voxel.onCellAction = (cell, remove) => actOnCell(cell, remove);
raster.onCellAction = (cell, remove) => actOnCell(cell, remove);

if (window.matchMedia("(max-width: 760px)").matches) {
  element<HTMLDetailsElement>("#settings-panel").open = false;
}

function cloneFrame(frame: TangentFrame): TangentFrame {
  return { anchor: frame.anchor.clone(), east: frame.east.clone(), north: frame.north.clone() };
}

function rasterize(
  drift = lastDrift,
  stateChangedOffsets = new Set<string>(),
): void {
  const playerPhysical = mapSphereToLocal(chart, player.anchor, settings.radius, settings.projection);
  playerLocal = { x: playerPhysical.x / settings.sampleSpacing, z: playerPhysical.z / settings.sampleSpacing };
  const result: CellSample[] = [];
  for (let z = -settings.patchRadius; z <= settings.patchRadius; z += 1) {
    for (let x = -settings.patchRadius; x <= settings.patchRadius; x += 1) {
      const physicalX = x * settings.sampleSpacing;
      const physicalZ = z * settings.sampleSpacing;
      const halfSpacing = settings.sampleSpacing / 2;
      const direction = mapLocalToSphere(chart, physicalX, physicalZ, settings.radius, settings.projection);
      const corners = [
        mapLocalToSphere(chart, physicalX - halfSpacing, physicalZ - halfSpacing, settings.radius, settings.projection),
        mapLocalToSphere(chart, physicalX + halfSpacing, physicalZ - halfSpacing, settings.radius, settings.projection),
        mapLocalToSphere(chart, physicalX + halfSpacing, physicalZ + halfSpacing, settings.radius, settings.projection),
        mapLocalToSphere(chart, physicalX - halfSpacing, physicalZ + halfSpacing, settings.radius, settings.projection),
      ];
      const offsetX = x - Math.round(playerLocal.x);
      const offsetZ = z - Math.round(playerLocal.z);
      const key = offsetKey(offsetX, offsetZ);
      const driftSample = drift?.samples.get(key);
      result.push({
        gridX: x,
        gridZ: z,
        direction,
        corners,
        areaRatio: cellAreaRatio(corners, settings.radius) / (settings.sampleSpacing * settings.sampleSpacing),
        terrain: terrainAt(direction),
        feature: featureAt(direction, features, settings.radius),
        canonicalFace: canonicalFace(direction),
        changed: driftSample?.discreteChanged ?? false,
        stateChanged: stateChangedOffsets.has(key),
        drift: driftSample?.drift ?? 0,
        protected: Math.hypot(offsetX, offsetZ) <= settings.protectedRadius,
      });
    }
  }
  cells = result;
  if (selected) selected = cells.find((cell) => cell.gridX === selected!.gridX && cell.gridZ === selected!.gridZ) ?? null;
}

function cellStateSignature(cell: CellSample): string {
  return `${cell.terrain.material}:${cell.terrain.height}:${cell.feature?.id ?? 0}`;
}

function visibleSnapshot(): Map<string, string> {
  const snapshot = new Map<string, string>();
  for (const cell of cells) {
    const offsetX = cell.gridX - Math.round(playerLocal.x);
    const offsetZ = cell.gridZ - Math.round(playerLocal.z);
    if (Math.hypot(offsetX, offsetZ) > settings.viewRadius) continue;
    snapshot.set(offsetKey(offsetX, offsetZ), cellStateSignature(cell));
  }
  return snapshot;
}

function candidateChart(): TangentFrame {
  if (settings.framePolicy === "geographic") {
    return makeFrame(player.anchor, new Vector3(0, 0, 1));
  }
  if (settings.framePolicy === "minimum-drift") {
    return transportFrameToward(chart, player.anchor, Math.PI);
  }
  return cloneFrame(player);
}

function recenter(): void {
  const before = visibleSnapshot();
  const oldChart = cloneFrame(chart);
  const nextChart = candidateChart();
  const drift = measureChartDrift(
    oldChart,
    nextChart,
    player.anchor,
    settings.radius,
    settings.projection,
    settings.patchRadius,
    settings.viewRadius,
    settings.protectedRadius,
    settings.sampleSpacing,
  );
  chart = nextChart;
  lastDrift = drift;
  rasterize(drift);
  const after = visibleSnapshot();
  const stateChanged = new Set<string>();
  for (const [offset, value] of after) {
    if (before.get(offset) !== value) stateChanged.add(offset);
  }
  const denominator = Math.max(1, drift.visibleCount);
  lastChurn = drift.visibleDiscreteChanges / denominator;
  lastMeshChurn = stateChanged.size / denominator;
  cumulativeMeshChanges += stateChanged.size;
  lastProtectedChanges = 0;
  for (const [key, sample] of drift.samples) {
    if (sample.protected && (sample.discreteChanged || stateChanged.has(key))) lastProtectedChanges += 1;
  }
  rasterize(drift, stateChanged);
}

function maybeRecenter(): void {
  const distance = angularDistance(chart.anchor, player.anchor) * settings.radius;
  if (settings.recenterMode === "every-step") recenter();
  else if (settings.recenterMode === "threshold" && distance >= settings.threshold * settings.sampleSpacing) recenter();
  else rasterize();
}

function move(localX: number, localZ: number): void {
  stopScript(false);
  player = travelFrame(player, localX * settings.sampleSpacing, localZ * settings.sampleSpacing, settings.radius);
  pathLength += Math.hypot(localX, localZ) * settings.sampleSpacing;
  path.push(player.anchor.clone());
  maybeRecenter();
  render();
}

function turn(angle: number): void {
  stopScript(false);
  player = rotateFrame(player, angle);
  if (settings.recenterMode === "every-step") recenter();
  else rasterize();
  render();
}

function playerHeadingInChart(): number {
  const east = chart.east.dot(player.north);
  const north = chart.north.dot(player.north);
  return Math.atan2(east, north);
}

function actOnCell(cell: CellSample, forceRemove: boolean): void {
  selected = cell;
  const effectiveTool: ToolMode = forceRemove ? "remove" : tool;
  if (effectiveTool === "place") {
    const axes = tangentAxesAt(
      chart,
      cell.gridX * settings.sampleSpacing,
      cell.gridZ * settings.sampleSpacing,
      settings.radius,
      settings.projection,
    );
    features.push({
      id: nextFeatureId,
      center: axes.center,
      xAxis: axes.xAxis,
      zAxis: axes.zAxis,
      color: featureColor(nextFeatureId),
    });
    nextFeatureId += 1;
  } else if (effectiveTool === "remove") {
    const direct = cell.feature;
    let target = direct;
    if (!target) {
      target = features
        .map((feature) => ({ feature, distance: angularDistance(feature.center, cell.direction) * settings.radius }))
        .sort((a, b) => a.distance - b.distance)[0]?.feature ?? null;
      if (target && angularDistance(target.center, cell.direction) * settings.radius > 1.5) target = null;
    }
    if (target) features = features.filter((feature) => feature.id !== target!.id);
  }
  rasterize();
  selected = cells.find((candidate) => candidate.gridX === cell.gridX && candidate.gridZ === cell.gridZ) ?? null;
  render();
}

function render(): void {
  const heading = playerHeadingInChart();
  globe.update({
    radius: settings.radius,
    player,
    chart,
    projection: settings.projection,
    patchRadius: settings.patchRadius * settings.sampleSpacing,
    path,
    features,
    selected,
  });
  voxel.update({
    cells,
    playerLocal,
    playerHeading: heading,
    patchRadius: settings.patchRadius,
    viewRadius: settings.viewRadius,
    selected,
  });
  raster.update({
    cells,
    playerLocal,
    patchRadius: settings.patchRadius,
    viewRadius: settings.viewRadius,
    protectedRadius: settings.protectedRadius,
    selected,
    mode: rasterMode,
  });
  updateMetrics();
  updateSelectionDetail();
}

function updateMetrics(): void {
  const chartDistance = angularDistance(chart.anchor, player.anchor) * settings.radius;
  const visible = cells.filter((cell) => Math.hypot(cell.gridX - playerLocal.x, cell.gridZ - playerLocal.z) <= settings.viewRadius);
  const maxAreaError = visible.reduce((maximum, cell) => Math.max(maximum, Math.abs(cell.areaRatio - 1)), 0);
  const featureCounts = featureImageCounts(cells, features);
  let zeroImages = 0;
  let oneImage = 0;
  let manyImages = 0;
  featureCounts.forEach((count) => {
    if (count === 0) zeroImages += 1;
    else if (count === 1) oneImage += 1;
    else manyImages += 1;
  });
  setText("#metric-chart-distance", `${chartDistance.toFixed(2)} blocks`);
  setText("#metric-area-error", `${(maxAreaError * 100).toFixed(2)}%`);
  setText(
    "#metric-drift",
    lastDrift ? `${formatVoxelDrift(lastDrift.maxVisibleDrift)} / ${formatVoxelDrift(lastDrift.rmsVisibleDrift)}` : "—",
  );
  setText("#metric-churn", lastDrift ? `${lastDrift.visibleDiscreteChanges} · ${(lastChurn * 100).toFixed(1)}%` : "—");
  setText("#metric-mesh-churn", lastDrift ? `${Math.round(lastMeshChurn * lastDrift.visibleCount)} · Σ ${cumulativeMeshChanges}` : "—");
  setText("#metric-protected", lastDrift ? `${lastProtectedChanges}` : "—");
  setText("#metric-feature-images", `${zeroImages} / ${oneImage} / ${manyImages}`);
  setText("#metric-path", formatBlocks(pathLength));
  setText("#metric-holonomy", loopRotation === null ? "—" : `${(loopRotation * 180 / Math.PI).toFixed(1)}°`);

  const farthestVisible = chartDistance + settings.viewRadius * settings.sampleSpacing;
  const danger = settings.projection === "gnomonic"
    ? farthestVisible >= (Math.PI * settings.radius) / 2
    : settings.projection === "exponential"
      ? farthestVisible >= Math.PI * settings.radius
      : false;
  element("#metric-area-error").classList.toggle("warning", danger || maxAreaError > 0.1);
}

function formatDegrees(radians: number): string {
  const degrees = radians * 180 / Math.PI;
  const normalized = Math.abs(degrees) < 0.05 ? 0 : degrees;
  return `${normalized.toFixed(1)}°`;
}

function refreshWallpaper(): void {
  wallpaperResults = buildWallpaperComparison(settings.radius, atlasRegionsPerLeg);
  const selectedResult = wallpaperResults.find((result) => result.policy === atlasPolicy);
  if (!selectedResult) return;
  wallpaper.update({ results: wallpaperResults, selectedPolicy: atlasPolicy });
  setText(
    "#atlas-expected",
    `${formatDegrees(Math.abs(selectedResult.expectedHolonomy))} / ${formatDegrees(Math.abs(selectedResult.transportedHolonomy))}`,
  );
  setText("#atlas-closing", formatDegrees(selectedResult.closingRotation));
  setText("#atlas-largest", formatDegrees(selectedResult.maxBoundaryRotation));
  setText("#atlas-phase", `${selectedResult.closingPhaseMismatch.toFixed(3)} vox`);
  setText("#atlas-region-length", formatBlocks(selectedResult.regionLength));
  setText(
    "#atlas-house",
    selectedResult.protectedLineageChanges === 0
      ? `stable · ${selectedResult.houseHashAfter}`
      : `${selectedResult.protectedLineageChanges} changed`,
  );
  const explanations: Record<RegionSeedPolicy, string> = {
    parent: "Parent inheritance keeps every newly materialized boundary aligned, then leaves the full loop holonomy for the final closing boundary.",
    geographic: "The deterministic +XYZ geographic gauge gives every region a path-independent frame and distributes correction around the loop.",
    "cube-gauge": "The cube-like multi-axis gauge moves most correction to deterministic face-selection transitions instead of exploration history.",
  };
  setText(
    "#atlas-detail",
    `${explanations[atlasPolicy]} The house remains the same ${selectedResult.houseBlockIds.length} owner-region block IDs; returning presentation must absorb ${formatDegrees(selectedResult.closingRotation)} outside its protected lineage.`,
  );
}

function updateSelectionDetail(): void {
  const detail = element("#selection-detail");
  if (!selected) {
    detail.textContent = "Select a voxel to inspect its canonical footprint.";
    return;
  }
  const latitude = Math.asin(clamp(selected.direction.z, -1, 1)) * 180 / Math.PI;
  const longitude = Math.atan2(selected.direction.y, selected.direction.x) * 180 / Math.PI;
  detail.textContent = `Cell (${selected.gridX}, ${selected.gridZ}) · drift ${formatVoxelDrift(selected.drift)} vox · ${selected.changed ? "integer flip" : "same integer cell"} · ${selected.stateChanged ? "mesh column changed" : "same mesh column"} · ${selected.protected ? "protected" : "outside core"} · ${latitude.toFixed(1)}° lat, ${longitude.toFixed(1)}° lon · feature ${selected.feature?.id ?? "none"}`;
}

function setText(selector: string, value: string): void {
  element(selector).textContent = value;
}

const MIN_PLANET_RADIUS = 3;
const MAX_PLANET_RADIUS = 10_000_000;

function radiusFromSlider(value: number): number {
  const ratio = value / 120;
  const raw = Math.exp(Math.log(MIN_PLANET_RADIUS) + ratio * Math.log(MAX_PLANET_RADIUS / MIN_PLANET_RADIUS));
  const precision = 10 ** Math.max(0, Math.floor(Math.log10(raw)) - 2);
  return Math.round(raw / precision) * precision;
}

function sliderFromRadius(radius: number): number {
  return Math.round(120 * Math.log(radius / MIN_PLANET_RADIUS) / Math.log(MAX_PLANET_RADIUS / MIN_PLANET_RADIUS));
}

function formatBlocks(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000).toLocaleString(undefined, { maximumFractionDigits: 0 })} km`;
  if (value >= 1_000) return `${(value / 1_000).toLocaleString(undefined, { maximumFractionDigits: 2 })} km`;
  return `${value.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} blocks`;
}

function formatVoxelDrift(value: number): string {
  if (value === 0) return "0";
  if (value < 0.0001) return value.toExponential(1);
  if (value < 0.1) return value.toFixed(4);
  return value.toFixed(2);
}

function syncSettingsLabels(): void {
  setText("#planet-radius-value", formatBlocks(settings.radius));
  setText("#view-radius-value", `${settings.viewRadius}`);
  setText("#patch-radius-value", `${settings.patchRadius}`);
  setText("#protected-radius-value", `${settings.protectedRadius}`);
  setText("#threshold-value", `${settings.threshold}`);
}

function clearTransitionDiagnostics(): void {
  lastChurn = 0;
  lastMeshChurn = 0;
  lastProtectedChanges = 0;
  lastDrift = null;
  cumulativeMeshChanges = 0;
}

function resetPlayer(clearFeatures = false): void {
  stopScript(false);
  player = cloneFrame(initialFrame);
  chart = cloneFrame(initialFrame);
  path = [player.anchor.clone()];
  pathLength = 0;
  loopRotation = null;
  clearTransitionDiagnostics();
  selected = null;
  if (clearFeatures) features = [];
  rasterize();
  render();
}

function startGreatCircle(): void {
  stopScript(false);
  const axis = player.anchor.clone().cross(player.north).normalize();
  script = { kind: "great-circle", start: cloneFrame(player), axis, remaining: Math.PI * 2 };
  ensureScriptTimer();
}

function startTriangle(): void {
  stopScript(false);
  const start = cloneFrame(player);
  script = {
    kind: "triangle",
    start,
    targets: [start.north.clone(), start.east.clone(), start.anchor.clone()],
    targetIndex: 0,
  };
  ensureScriptTimer();
}

function ensureScriptTimer(): void {
  if (scriptTimer !== null) return;
  scriptTimer = window.setInterval(tickScript, 35);
}

function tickScript(): void {
  if (!script) return;
  const angularStep = Math.min(0.14, Math.max(2 / settings.radius, Math.PI / 80));
  let traveledAngle = 0;
  if (script.kind === "great-circle") {
    const angle = Math.min(angularStep, script.remaining);
    const rotation = new Quaternion().setFromAxisAngle(script.axis, angle);
    player = {
      anchor: player.anchor.clone().applyQuaternion(rotation).normalize(),
      east: player.east.clone().applyQuaternion(rotation).normalize(),
      north: player.north.clone().applyQuaternion(rotation).normalize(),
    };
    script.remaining -= angle;
    traveledAngle = angle;
    if (script.remaining <= 1e-8) finishScript(script.start);
  } else {
    const target = script.targets[script.targetIndex];
    if (!target) {
      finishScript(script.start);
      return;
    }
    const before = player.anchor.clone();
    player = transportFrameToward(player, target, angularStep);
    traveledAngle = angularDistance(before, player.anchor);
    if (angularDistance(player.anchor, target) < 1e-7) {
      script.targetIndex += 1;
      if (script.targetIndex >= script.targets.length) finishScript(script.start);
    }
  }
  pathLength += traveledAngle * settings.radius;
  path.push(player.anchor.clone());
  maybeRecenter();
  render();
}

function finishScript(start: TangentFrame): void {
  loopRotation = angularDistance(player.anchor, start.anchor) < 1e-5
    ? signedAngleAround(start.anchor, start.north, player.north)
    : null;
  stopScript(false);
}

function stopScript(clearResult = false): void {
  script = null;
  if (scriptTimer !== null) window.clearInterval(scriptTimer);
  scriptTimer = null;
  if (clearResult) loopRotation = null;
}

function bindRange(selector: string, key: "viewRadius" | "patchRadius" | "protectedRadius" | "threshold"): void {
  const input = element<HTMLInputElement>(selector);
  input.addEventListener("input", () => {
    settings[key] = Number(input.value);
    if (settings.patchRadius <= settings.viewRadius) {
      settings.patchRadius = Math.min(32, settings.viewRadius + 2);
      element<HTMLInputElement>("#patch-radius").value = String(settings.patchRadius);
    }
    settings.protectedRadius = Math.min(settings.protectedRadius, settings.viewRadius);
    element<HTMLInputElement>("#protected-radius").value = String(settings.protectedRadius);
    element<HTMLInputElement>("#protected-radius").max = String(settings.viewRadius);
    settings.threshold = Math.min(settings.threshold, Math.max(1, settings.patchRadius - settings.viewRadius));
    element<HTMLInputElement>("#threshold").value = String(settings.threshold);
    chart = candidateChart();
    clearTransitionDiagnostics();
    rasterize();
    syncSettingsLabels();
    render();
  });
}

bindRange("#view-radius", "viewRadius");
bindRange("#patch-radius", "patchRadius");
bindRange("#protected-radius", "protectedRadius");
bindRange("#threshold", "threshold");

element<HTMLInputElement>("#planet-radius").value = String(sliderFromRadius(settings.radius));
element<HTMLInputElement>("#planet-radius").addEventListener("input", (event) => {
  settings.radius = radiusFromSlider(Number((event.target as HTMLInputElement).value));
  chart = candidateChart();
  clearTransitionDiagnostics();
  rasterize();
  syncSettingsLabels();
  refreshWallpaper();
  render();
});

element<HTMLSelectElement>("#projection").addEventListener("change", (event) => {
  settings.projection = (event.target as HTMLSelectElement).value as ProjectionKind;
  chart = candidateChart();
  clearTransitionDiagnostics();
  rasterize();
  render();
});
element<HTMLSelectElement>("#recenter-mode").addEventListener("change", (event) => {
  settings.recenterMode = (event.target as HTMLSelectElement).value as RecenterMode;
});
element<HTMLSelectElement>("#frame-policy").addEventListener("change", (event) => {
  settings.framePolicy = (event.target as HTMLSelectElement).value as FramePolicy;
  recenter();
  render();
});
element<HTMLSelectElement>("#sample-spacing").addEventListener("change", (event) => {
  settings.sampleSpacing = Number((event.target as HTMLSelectElement).value);
  chart = candidateChart();
  clearTransitionDiagnostics();
  rasterize();
  render();
});
element<HTMLSelectElement>("#atlas-policy").addEventListener("change", (event) => {
  atlasPolicy = (event.target as HTMLSelectElement).value as RegionSeedPolicy;
  refreshWallpaper();
});
element<HTMLInputElement>("#atlas-regions").addEventListener("input", (event) => {
  atlasRegionsPerLeg = Number((event.target as HTMLInputElement).value);
  setText("#atlas-regions-value", String(atlasRegionsPerLeg));
  refreshWallpaper();
});

element("#recenter-now").addEventListener("click", () => { recenter(); render(); });
element("#reset-player").addEventListener("click", () => resetPlayer(false));
element("#clear-path").addEventListener("click", () => { path = [player.anchor.clone()]; pathLength = 0; loopRotation = null; render(); });
element("#clear-features").addEventListener("click", () => { features = []; rasterize(); render(); });
element("#run-great-circle").addEventListener("click", startGreatCircle);
element("#run-triangle").addEventListener("click", startTriangle);
element("#stop-script").addEventListener("click", () => stopScript(false));

document.querySelectorAll<HTMLButtonElement>("[data-move]").forEach((button) => {
  button.addEventListener("click", () => {
    const direction = button.dataset.move;
    if (direction === "forward") move(0, 1);
    else if (direction === "back") move(0, -1);
    else if (direction === "left") move(-1, 0);
    else if (direction === "right") move(1, 0);
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-turn]").forEach((button) => {
  button.addEventListener("click", () => turn(button.dataset.turn === "left" ? -Math.PI / 12 : Math.PI / 12));
});

document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((button) => {
  button.addEventListener("click", () => {
    tool = button.dataset.tool as ToolMode;
    document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((peer) => peer.setAttribute("aria-pressed", String(peer === button)));
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-raster]").forEach((button) => {
  button.addEventListener("click", () => {
    rasterMode = button.dataset.raster as RasterMode;
    document.querySelectorAll<HTMLButtonElement>("[data-raster]").forEach((peer) => peer.setAttribute("aria-pressed", String(peer === button)));
    render();
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-view-target]").forEach((button) => {
  button.addEventListener("click", () => {
    const targetId = button.dataset.viewTarget;
    if (!targetId) return;
    document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
    document.querySelectorAll<HTMLButtonElement>("[data-view-target]").forEach((peer) => {
      peer.setAttribute("aria-pressed", String(peer === button));
    });
  });
});

window.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  const key = event.key.toLowerCase();
  if (!["w", "a", "s", "d", "q", "e"].includes(key)) return;
  event.preventDefault();
  if (key === "w") move(0, 1);
  else if (key === "s") move(0, -1);
  else if (key === "a") move(-1, 0);
  else if (key === "d") move(1, 0);
  else if (key === "q") turn(-Math.PI / 12);
  else if (key === "e") turn(Math.PI / 12);
});

syncSettingsLabels();
rasterize();
refreshWallpaper();
render();
