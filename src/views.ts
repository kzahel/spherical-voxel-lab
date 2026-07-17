import {
  AmbientLight,
  ArrowHelper,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  DirectionalLight,
  DynamicDrawUsage,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mapLocalToSphere, type ProjectionKind, type TangentFrame } from "./math";
import { terrainAt, type CellSample, type PlacedFeature } from "./world";

export type RasterMode = "material" | "face" | "area" | "drift" | "churn" | "features";

function clearGroup(group: Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    if (!child) continue;
    group.remove(child);
    if ("geometry" in child && child.geometry instanceof BufferGeometry) child.geometry.dispose();
    if ("material" in child) {
      const material = child.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else if (material instanceof MeshBasicMaterial || material instanceof MeshStandardMaterial || material instanceof LineBasicMaterial) material.dispose();
    }
  }
}

function resizeRenderer(renderer: WebGLRenderer, camera: PerspectiveCamera, container: HTMLElement): void {
  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

export interface GlobeUpdate {
  radius: number;
  player: TangentFrame;
  chart: TangentFrame;
  projection: ProjectionKind;
  patchRadius: number;
  path: readonly Vector3[];
  features: readonly PlacedFeature[];
  selected: CellSample | null;
}

export class GlobeView {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(42, 1, 0.05, 1000);
  private readonly controls: OrbitControls;
  private readonly staticGroup = new Group();
  private readonly dynamicGroup = new Group();
  private readonly displayRadius = 18;
  private builtPlanet = false;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true });
    this.renderer.outputColorSpace = "srgb";
    this.renderer.setClearColor(new Color("#080d12"));
    this.container.append(this.renderer.domElement);
    this.renderer.domElement.setAttribute("aria-label", "Canonical spherical world view");
    this.renderer.domElement.setAttribute("role", "img");
    this.scene.add(this.staticGroup, this.dynamicGroup);
    this.scene.add(new AmbientLight(0xbad5e8, 1.25));
    const sun = new DirectionalLight(0xffffff, 2.1);
    sun.position.set(2, 3, 4);
    this.scene.add(sun);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    new ResizeObserver(() => resizeRenderer(this.renderer, this.camera, this.container)).observe(this.container);
    resizeRenderer(this.renderer, this.camera, this.container);
    this.animate();
  }

  update(data: GlobeUpdate): void {
    if (!this.builtPlanet) this.rebuildPlanet();
    clearGroup(this.dynamicGroup);
    const surface = this.displayRadius + 0.32;

    if (data.path.length > 1) {
      const points = data.path.map((point) => point.clone().multiplyScalar(surface + 0.14));
      const line = new Line(new BufferGeometry().setFromPoints(points), new LineBasicMaterial({ color: 0xffd166 }));
      this.dynamicGroup.add(line);
    }

    const footprint = Array.from({ length: 97 }, (_, index) => {
      const angle = (index / 96) * Math.PI * 2;
      return mapLocalToSphere(
        data.chart,
        Math.cos(angle) * data.patchRadius,
        Math.sin(angle) * data.patchRadius,
        data.radius,
        data.projection,
      ).multiplyScalar(surface + 0.1);
    });
    this.dynamicGroup.add(
      new LineLoop(new BufferGeometry().setFromPoints(footprint), new LineBasicMaterial({ color: 0x5ed4ec })),
    );

    const playerMarker = new Mesh(
      new SphereGeometry(this.displayRadius * 0.018, 14, 10),
      new MeshStandardMaterial({ color: 0xffe066, emissive: 0x554000 }),
    );
    playerMarker.position.copy(data.player.anchor).multiplyScalar(surface + 0.35);
    this.dynamicGroup.add(playerMarker);

    const arrowLength = this.displayRadius * 0.09;
    const arrowOrigin = data.player.anchor.clone().multiplyScalar(surface + 0.42);
    this.dynamicGroup.add(new ArrowHelper(data.player.north, arrowOrigin, arrowLength, 0xffd166, arrowLength * 0.25));
    this.dynamicGroup.add(new ArrowHelper(data.player.east, arrowOrigin, arrowLength * 0.8, 0x66d9ef, arrowLength * 0.23));

    const antipode = new Mesh(
      new SphereGeometry(this.displayRadius * 0.012, 10, 8),
      new MeshBasicMaterial({ color: 0xff6b6b }),
    );
    antipode.position.copy(data.chart.anchor).multiplyScalar(-(surface + 0.2));
    this.dynamicGroup.add(antipode);

    for (const feature of data.features) this.addFeatureFootprint(feature, data.radius, surface);

    if (data.selected) {
      const marker = new Mesh(
        new SphereGeometry(this.displayRadius * 0.01, 10, 8),
        new MeshBasicMaterial({ color: 0xffffff }),
      );
      marker.position.copy(data.selected.direction).multiplyScalar(surface + 0.24);
      this.dynamicGroup.add(marker);
    }
  }

  private rebuildPlanet(): void {
    clearGroup(this.staticGroup);
    this.builtPlanet = true;
    const radius = this.displayRadius;
    const geometry = new IcosahedronGeometry(radius, 5);
    const positions = geometry.getAttribute("position");
    const colors: number[] = [];
    const point = new Vector3();
    for (let index = 0; index < positions.count; index += 1) {
      point.fromBufferAttribute(positions, index).normalize();
      const sample = terrainAt(point);
      colors.push(sample.color.r, sample.color.g, sample.color.b);
    }
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    const globe = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }));
    this.staticGroup.add(globe);
    const wire = new LineSegments(
      new EdgesGeometry(new IcosahedronGeometry(radius * 1.003, 2), 1),
      new LineBasicMaterial({ color: 0x7f95a4, transparent: true, opacity: 0.33 }),
    );
    this.staticGroup.add(wire);
    this.camera.near = Math.max(0.02, radius / 1000);
    this.camera.far = radius * 20;
    this.camera.position.set(radius * 2.2, radius * 1.55, radius * 1.9);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  private addFeatureFootprint(feature: PlacedFeature, radius: number, surface: number): void {
    const frame: TangentFrame = { anchor: feature.center, east: feature.xAxis, north: feature.zAxis };
    const points = [
      [-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5],
    ].map(([x, z]) => mapLocalToSphere(frame, x!, z!, radius, "exponential").multiplyScalar(surface + 0.2));
    const loop = new LineLoop(
      new BufferGeometry().setFromPoints(points),
      new LineBasicMaterial({ color: feature.color, linewidth: 2 }),
    );
    this.dynamicGroup.add(loop);
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}

export interface VoxelUpdate {
  cells: readonly CellSample[];
  playerLocal: { x: number; z: number };
  playerHeading: number;
  patchRadius: number;
  viewRadius: number;
  protectedRadius: number;
  selected: CellSample | null;
}

export class VoxelView {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(46, 1, 0.05, 500);
  private readonly controls: OrbitControls;
  private readonly content = new Group();
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private pointerStart: { id: number; x: number; y: number } | null = null;
  private baseMesh: InstancedMesh | null = null;
  private instanceCells: CellSample[] = [];
  private lastPatchRadius = -1;
  private playerMarker: Group | null = null;
  private radiusMarkers: LineLoop[] = [];
  private radiusMarkerOrigin = { x: 0, z: 0 };
  private radiusMarkerGround = 1;
  private playerPosition = { x: 0, z: 0 };
  private playerHeading = 0;
  private firstPerson = false;
  private lookPitch = -0.32;
  onCellAction: ((cell: CellSample, remove: boolean) => void) | null = null;
  onLookDelta: ((deltaX: number, deltaY: number) => void) | null = null;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true });
    this.renderer.outputColorSpace = "srgb";
    this.renderer.setClearColor(new Color("#080d12"));
    this.renderer.shadowMap.enabled = true;
    this.container.append(this.renderer.domElement);
    this.renderer.domElement.setAttribute("aria-label", "Player-centered flat voxel bubble");
    this.renderer.domElement.setAttribute("role", "img");
    this.scene.add(this.content);
    this.scene.add(new AmbientLight(0xc7d8e5, 1.5));
    const sun = new DirectionalLight(0xffffff, 2.4);
    sun.position.set(8, 16, 10);
    sun.castShadow = true;
    this.scene.add(sun);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.addEventListener("pointermove", this.handlePointerMove);
    this.renderer.domElement.addEventListener("pointerup", this.handlePointerUp);
    this.renderer.domElement.addEventListener("pointercancel", this.cancelPointer);
    document.addEventListener("mousemove", this.handleLockedMouseMove);
    new ResizeObserver(() => resizeRenderer(this.renderer, this.camera, this.container)).observe(this.container);
    resizeRenderer(this.renderer, this.camera, this.container);
    this.animate();
  }

  update(data: VoxelUpdate): void {
    this.playerPosition = { ...data.playerLocal };
    this.playerHeading = data.playerHeading;
    clearGroup(this.content);
    const cube = new BoxGeometry(0.94, 1, 0.94);
    const baseMaterial = new MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
    const base = new InstancedMesh(cube, baseMaterial, data.cells.length);
    base.instanceMatrix.setUsage(DynamicDrawUsage);
    base.castShadow = true;
    base.receiveShadow = true;
    const matrix = new Matrix4();
    const color = new Color();
    const heightByCell = new Map(data.cells.map((cell) => [`${cell.gridX},${cell.gridZ}`, cell.terrain.height]));
    data.cells.forEach((cell, index) => {
      const height = cell.terrain.height;
      matrix.compose(
        new Vector3(cell.gridX, height / 2 - 0.5, cell.gridZ),
        new Quaternion(),
        new Vector3(1, height, 1),
      );
      base.setMatrixAt(index, matrix);
      color.copy(cell.terrain.color);
      const distance = Math.hypot(cell.gridX - data.playerLocal.x, cell.gridZ - data.playerLocal.z);
      if (this.firstPerson) {
        if (distance > data.viewRadius) color.multiplyScalar(0.16);
        else if (distance > data.protectedRadius) color.multiplyScalar(0.68);
      } else {
        if (distance > data.viewRadius) color.multiplyScalar(0.34);
        if (cell.changed) color.lerp(new Color("#ff9f43"), 0.32);
        if (cell.stateChanged) color.lerp(new Color("#ef5da8"), 0.42);
      }
      base.setColorAt(index, color);
    });
    base.instanceColor!.needsUpdate = true;
    this.content.add(base);
    this.baseMesh = base;
    this.instanceCells = [...data.cells];

    const featureCells = data.cells.filter((cell) => cell.feature !== null);
    if (featureCells.length > 0) {
      const featureGeometry = new BoxGeometry(0.82, 0.82, 0.82);
      const featureMaterial = new MeshStandardMaterial({ roughness: 0.7, metalness: 0.05 });
      const featureMesh = new InstancedMesh(featureGeometry, featureMaterial, featureCells.length);
      featureCells.forEach((cell, index) => {
        matrix.makeTranslation(cell.gridX, cell.feature!.localY + 0.02, cell.gridZ);
        featureMesh.setMatrixAt(index, matrix);
        featureMesh.setColorAt(index, cell.feature!.color);
      });
      featureMesh.instanceColor!.needsUpdate = true;
      featureMesh.castShadow = true;
      this.content.add(featureMesh);
    }

    const player = new Group();
    const marker = new Mesh(new ConeGeometry(0.28, 0.72, 12), new MeshStandardMaterial({ color: 0xffe066 }));
    marker.position.y = 0.36;
    player.add(marker);
    const direction = new ArrowHelper(new Vector3(0, 0, -1), new Vector3(0, 0.76, 0), 0.9, 0xffd166, 0.22, 0.14);
    player.add(direction);
    player.rotation.y = -data.playerHeading;
    const nearest = data.cells.reduce<CellSample | null>((best, cell) => {
      if (!best) return cell;
      const candidateDistance = Math.hypot(cell.gridX - data.playerLocal.x, cell.gridZ - data.playerLocal.z);
      const bestDistance = Math.hypot(best.gridX - data.playerLocal.x, best.gridZ - data.playerLocal.z);
      return candidateDistance < bestDistance ? cell : best;
    }, null);
    player.position.set(data.playerLocal.x, (nearest?.terrain.height ?? 1) + 0.72, data.playerLocal.z);
    this.content.add(player);
    this.playerMarker = player;

    this.radiusMarkers = [];
    this.radiusMarkerOrigin = { ...data.playerLocal };
    this.radiusMarkerGround = heightByCell.get(`${Math.round(data.playerLocal.x)},${Math.round(data.playerLocal.z)}`) ?? 1;
    this.radiusMarkers.push(
      this.addRadiusRing(data.playerLocal, data.protectedRadius, 0x5ed4ec, heightByCell),
      this.addRadiusRing(data.playerLocal, data.viewRadius, 0xe6f0f5, heightByCell),
    );

    if (data.selected) {
      const outlineGeometry = new EdgesGeometry(new BoxGeometry(1.04, data.selected.terrain.height + 1.1, 1.04));
      const outline = new LineSegments(outlineGeometry, new LineBasicMaterial({ color: 0xffffff }));
      outline.position.set(data.selected.gridX, data.selected.terrain.height / 2, data.selected.gridZ);
      this.content.add(outline);
    }

    const patchOutline = new LineLoop(
      new BufferGeometry().setFromPoints([
        new Vector3(-data.patchRadius - 0.5, (heightByCell.get("0,0") ?? 1) + 0.62, -data.patchRadius - 0.5),
        new Vector3(data.patchRadius + 0.5, (heightByCell.get("0,0") ?? 1) + 0.62, -data.patchRadius - 0.5),
        new Vector3(data.patchRadius + 0.5, (heightByCell.get("0,0") ?? 1) + 0.62, data.patchRadius + 0.5),
        new Vector3(-data.patchRadius - 0.5, (heightByCell.get("0,0") ?? 1) + 0.62, data.patchRadius + 0.5),
      ]),
      new LineBasicMaterial({ color: 0x9b7ede, depthTest: false, transparent: true, opacity: 0.9 }),
    );
    patchOutline.renderOrder = 10;
    this.content.add(patchOutline);

    const target = new Vector3(data.playerLocal.x, 1.2, data.playerLocal.z);
    if (!this.firstPerson && (this.lastPatchRadius < 0 || this.lastPatchRadius !== data.patchRadius)) {
      this.camera.position.set(target.x + data.patchRadius * 1.15, data.patchRadius * 1.28, target.z + data.patchRadius * 1.25);
    }
    this.lastPatchRadius = data.patchRadius;
    this.updatePlayerPose(data.playerLocal, data.playerHeading);
  }

  private addRadiusRing(
    center: { x: number; z: number },
    radius: number,
    color: number,
    heightByCell: ReadonlyMap<string, number>,
  ): LineLoop {
    const ringHeight = (heightByCell.get(`${Math.round(center.x)},${Math.round(center.z)}`) ?? 1) + 0.62;
    const points = Array.from({ length: 97 }, (_, index) => {
      const angle = (index / 96) * Math.PI * 2;
      const x = center.x + Math.cos(angle) * radius;
      const z = center.z + Math.sin(angle) * radius;
      return new Vector3(x, ringHeight, z);
    });
    const material = new LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.92 });
    const ring = new LineLoop(new BufferGeometry().setFromPoints(points), material);
    ring.renderOrder = 11;
    this.content.add(ring);
    return ring;
  }

  setFirstPerson(enabled: boolean): void {
    this.firstPerson = enabled;
    this.controls.enabled = !enabled;
    this.camera.fov = enabled ? 72 : 46;
    this.camera.updateProjectionMatrix();
    if (this.playerMarker) this.playerMarker.visible = !enabled;
    if (!enabled && document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    if (!enabled) this.lastPatchRadius = -1;
    this.updatePlayerPose(this.playerPosition, this.playerHeading);
  }

  updatePlayerPose(playerLocal: { x: number; z: number }, playerHeading: number): void {
    this.playerPosition = { ...playerLocal };
    this.playerHeading = playerHeading;
    const nearest = this.instanceCells.reduce<CellSample | null>((best, cell) => {
      if (!best) return cell;
      const candidateDistance = Math.hypot(cell.gridX - playerLocal.x, cell.gridZ - playerLocal.z);
      const bestDistance = Math.hypot(best.gridX - playerLocal.x, best.gridZ - playerLocal.z);
      return candidateDistance < bestDistance ? cell : best;
    }, null);
    const ground = nearest?.terrain.height ?? 1;
    if (this.playerMarker) {
      this.playerMarker.position.set(playerLocal.x, ground + 0.72, playerLocal.z);
      this.playerMarker.rotation.y = -playerHeading;
      this.playerMarker.visible = !this.firstPerson;
    }
    for (const marker of this.radiusMarkers) {
      marker.position.set(
        playerLocal.x - this.radiusMarkerOrigin.x,
        ground - this.radiusMarkerGround,
        playerLocal.z - this.radiusMarkerOrigin.z,
      );
    }
    if (this.firstPerson) {
      this.camera.position.set(playerLocal.x, ground + 1.62, playerLocal.z);
      const horizontal = Math.cos(this.lookPitch);
      const direction = new Vector3(
        Math.sin(playerHeading) * horizontal,
        Math.sin(this.lookPitch),
        Math.cos(playerHeading) * horizontal,
      );
      this.camera.lookAt(this.camera.position.clone().add(direction));
      return;
    }
    this.controls.target.set(playerLocal.x, 1.2, playerLocal.z);
    this.controls.update();
  }

  actAtReticle(remove: boolean): boolean {
    if (!this.baseMesh || !this.onCellAction) return false;
    this.pointer.set(0, 0);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObject(this.baseMesh, false)[0];
    if (hit?.instanceId === undefined) return false;
    const cell = this.instanceCells[hit.instanceId];
    if (!cell) return false;
    this.onCellAction(cell, remove);
    return true;
  }

  private handlePointerDown = (event: PointerEvent): void => {
    this.pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
    if (this.firstPerson && event.pointerType === "mouse" && document.pointerLockElement !== this.renderer.domElement) {
      void this.renderer.domElement.requestPointerLock();
    }
  };

  private handlePointerMove = (event: PointerEvent): void => {
    if (!this.firstPerson || event.pointerType === "mouse") return;
    const start = this.pointerStart;
    if (!start || start.id !== event.pointerId) return;
    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    this.pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
    this.lookPitch = clampPitch(this.lookPitch - deltaY * 0.004);
    this.onLookDelta?.(deltaX, deltaY);
    this.updatePlayerPose(this.playerPosition, this.playerHeading);
  };

  private handleLockedMouseMove = (event: MouseEvent): void => {
    if (!this.firstPerson || document.pointerLockElement !== this.renderer.domElement) return;
    this.lookPitch = clampPitch(this.lookPitch - event.movementY * 0.0025);
    this.onLookDelta?.(event.movementX, event.movementY);
    this.updatePlayerPose(this.playerPosition, this.playerHeading);
  };

  private handlePointerUp = (event: PointerEvent): void => {
    const start = this.pointerStart;
    this.pointerStart = null;
    if (this.firstPerson) return;
    if (!start || start.id !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) return;
    if (!this.baseMesh || !this.onCellAction) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObject(this.baseMesh, false)[0];
    if (hit?.instanceId === undefined) return;
    const cell = this.instanceCells[hit.instanceId];
    if (cell) this.onCellAction(cell, event.shiftKey);
  };

  private cancelPointer = (): void => {
    this.pointerStart = null;
  };

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    // OrbitControls.update() mutates the camera even while input is disabled.
    // Calling it in first person forces the view back toward the old orbit
    // target, which feels exactly like a broken orbit camera.
    if (!this.firstPerson) this.controls.update();
    const forward = this.camera.getWorldDirection(new Vector3());
    this.renderer.domElement.dataset.cameraForward = [forward.x, forward.y, forward.z]
      .map((value) => value.toFixed(5))
      .join(",");
    this.renderer.render(this.scene, this.camera);
  };
}

function clampPitch(value: number): number {
  return Math.max(-1.2, Math.min(1.2, value));
}

export interface RasterUpdate {
  cells: readonly CellSample[];
  playerLocal: { x: number; z: number };
  patchRadius: number;
  viewRadius: number;
  protectedRadius: number;
  selected: CellSample | null;
  mode: RasterMode;
}

export class RasterView {
  private readonly context: CanvasRenderingContext2D;
  private data: RasterUpdate | null = null;
  private pointerStart: { id: number; x: number; y: number } | null = null;
  onCellAction: ((cell: CellSample, remove: boolean) => void) | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("2D canvas is unavailable");
    this.context = context;
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label", "Voxel to spherical correspondence grid");
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    this.canvas.addEventListener("pointerup", this.handlePointerUp);
    this.canvas.addEventListener("pointercancel", this.cancelPointer);
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  update(data: RasterUpdate): void {
    this.data = data;
    this.draw();
  }

  private dimensions(): { width: number; height: number; scale: number; offsetX: number; offsetY: number } {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    const pixelRatio = Math.min(2, window.devicePixelRatio);
    this.canvas.width = Math.round(width * pixelRatio);
    this.canvas.height = Math.round(height * pixelRatio);
    this.context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (!this.data) return { width, height, scale: 1, offsetX: 0, offsetY: 0 };
    const count = this.data.patchRadius * 2 + 1;
    const scale = Math.min((width - 24) / count, (height - 24) / count);
    return {
      width,
      height,
      scale,
      offsetX: (width - count * scale) / 2,
      offsetY: (height - count * scale) / 2,
    };
  }

  private draw(): void {
    const dimensions = this.dimensions();
    const { width, height, scale, offsetX, offsetY } = dimensions;
    this.context.clearRect(0, 0, width, height);
    if (!this.data) return;
    const patch = this.data.patchRadius;
    for (const cell of this.data.cells) {
      const x = offsetX + (cell.gridX + patch) * scale;
      const y = offsetY + (cell.gridZ + patch) * scale;
      this.context.fillStyle = this.cellColor(cell, this.data.mode);
      this.context.fillRect(x + 0.6, y + 0.6, Math.max(0, scale - 1.2), Math.max(0, scale - 1.2));
    }

    this.context.strokeStyle = "rgba(220, 236, 246, 0.75)";
    this.context.lineWidth = 1.5;
    this.context.beginPath();
    this.context.arc(
      offsetX + (this.data.playerLocal.x + patch + 0.5) * scale,
      offsetY + (this.data.playerLocal.z + patch + 0.5) * scale,
      this.data.viewRadius * scale,
      0,
      Math.PI * 2,
    );
    this.context.stroke();

    this.context.strokeStyle = "rgba(94, 212, 236, 0.9)";
    this.context.lineWidth = 1.5;
    this.context.beginPath();
    this.context.arc(
      offsetX + (this.data.playerLocal.x + patch + 0.5) * scale,
      offsetY + (this.data.playerLocal.z + patch + 0.5) * scale,
      this.data.protectedRadius * scale,
      0,
      Math.PI * 2,
    );
    this.context.stroke();

    this.context.fillStyle = "#ffe066";
    this.context.beginPath();
    this.context.arc(
      offsetX + (this.data.playerLocal.x + patch + 0.5) * scale,
      offsetY + (this.data.playerLocal.z + patch + 0.5) * scale,
      Math.max(3, scale * 0.24),
      0,
      Math.PI * 2,
    );
    this.context.fill();

    if (this.data.selected) {
      const x = offsetX + (this.data.selected.gridX + patch) * scale;
      const y = offsetY + (this.data.selected.gridZ + patch) * scale;
      this.context.strokeStyle = "#ffffff";
      this.context.lineWidth = 2.5;
      this.context.strokeRect(x + 1, y + 1, scale - 2, scale - 2);
    }
  }

  private cellColor(cell: CellSample, mode: RasterMode): string {
    switch (mode) {
      case "material":
        return cell.terrain.color.getStyle();
      case "face":
        return `hsl(${(cell.canonicalFace * 137.508) % 360} 52% 52%)`;
      case "area": {
        const error = Math.max(-0.6, Math.min(0.6, cell.areaRatio - 1));
        if (error < 0) return `hsl(10 72% ${52 + error * 32}%)`;
        return `hsl(194 70% ${48 + error * 24}%)`;
      }
      case "drift": {
        if (cell.drift < 0.01) return "#244b68";
        if (cell.drift < 0.1) return "#2f855a";
        if (cell.drift < 0.25) return "#b88922";
        if (cell.drift < 0.5) return "#c45a36";
        return "#c13f63";
      }
      case "churn":
        if (cell.stateChanged) return "#ef5da8";
        return cell.changed ? "#f59f43" : "#263746";
      case "features":
        return cell.feature ? cell.feature.color.getStyle() : "#263746";
    }
  }

  private handlePointerDown = (event: PointerEvent): void => {
    this.pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };

  private handlePointerUp = (event: PointerEvent): void => {
    const start = this.pointerStart;
    this.pointerStart = null;
    if (!start || start.id !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) return;
    if (!this.data || !this.onCellAction) return;
    const rect = this.canvas.getBoundingClientRect();
    const { scale, offsetX, offsetY } = this.dimensions();
    const patch = this.data.patchRadius;
    const gridX = Math.floor((event.clientX - rect.left - offsetX) / scale) - patch;
    const gridZ = Math.floor((event.clientY - rect.top - offsetY) / scale) - patch;
    const cell = this.data.cells.find((candidate) => candidate.gridX === gridX && candidate.gridZ === gridZ);
    if (cell) this.onCellAction(cell, event.shiftKey);
  };

  private cancelPointer = (): void => {
    this.pointerStart = null;
  };
}
