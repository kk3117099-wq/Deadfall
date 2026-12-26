import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import {
  buildCargoContainer,
  buildFenceLine,
  buildFuelBarrel,
  buildJerseyBarrier,
  buildPickupMesh,
  buildPineTree,
  buildStreetLamp,
  buildWeaponViewModels,
  buildWoodCrate,
  buildZombieRig,
  WeaponViewModel,
  ZombieRig,
} from './models';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  GamePhase,
  HudSnapshot,
  KillEvent,
  WEAPON_ORDER,
  WEAPON_SPECS,
  WeaponId,
  ZombieKind,
} from './types';

interface AabbCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

interface ZombieEntity {
  id: number;
  kind: ZombieKind;
  rig: ZombieRig;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  attackDamage: number;
  attackRange: number;
  attackCooldown: number;
  scoreValue: number;
  gaitPhase: number;
  hitFlashTimer: number;
  headSnapTimer: number;
  alive: boolean;
  deathTimer: number;
  fallDir: number;
  groanTimer: number;
  sideBias: number;
}

interface BarrelEntity {
  id: number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  x: number;
  z: number;
  hp: number;
  alive: boolean;
  collider: AabbCollider;
}

interface PickupEntity {
  id: number;
  kind: 'health' | 'ammo';
  mesh: THREE.Group;
  x: number;
  z: number;
  bobPhase: number;
  life: number;
}

interface ParticleEntity {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  gravity: number;
  scaleStart: number;
  scaleEnd: number;
  spin: number;
  fadeOpacity: boolean;
}

interface TracerEntity {
  line: THREE.Line;
  age: number;
  maxAge: number;
}

const ARENA_HALF = 29.5;
const PLAYER_RADIUS = 0.46;
const PLAYER_EYE_HEIGHT = 1.68;
const GRAVITY = 22.0;
const JUMP_SPEED = 7.4;
const BASE_FOV = 68;
const SPRINT_FOV = 75;
const COMBO_WINDOW = 4.2;

// Reusable module-level math objects (zero GC in loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _axis = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class ZombieGameEngine {
  private container: HTMLElement;
  private onSnapshot: (snap: HudSnapshot) => void;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: ProceduralTextureSet;
  private sound = new SoundEngine();
  private isSoftwareGl = false;

  private rafId = 0;
  private timeoutId = 0;
  private disposed = false;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private elapsed = 0;

  // World collections
  private colliders: AabbCollider[] = [];
  private worldHitMeshes: THREE.Object3D[] = [];
  private zombies: ZombieEntity[] = [];
  private barrels: BarrelEntity[] = [];
  private pickups: PickupEntity[] = [];
  private particles: ParticleEntity[] = [];
  private tracers: TracerEntity[] = [];
  private flickeringLight: THREE.PointLight | null = null;
  private beaconLight: THREE.PointLight | null = null;
  private muzzleLight!: THREE.PointLight;
  private explosionLight!: THREE.PointLight;
  private explosionLightTimer = 0;
  private dustPoints!: THREE.Points;

  // Shared particle geometries
  private bloodGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  private sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.2);
  private shellGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.042, 6);
  private smokeGeo = new THREE.PlaneGeometry(1, 1);
  private ringGeo = new THREE.RingGeometry(0.25, 0.55, 24);
  private bloodMat = new THREE.MeshBasicMaterial({ color: 0x8f1814 });
  private headBloodMat = new THREE.MeshBasicMaterial({ color: 0xc92a22 });
  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xffc65c });
  private shellMat = new THREE.MeshStandardMaterial({
    color: 0xd9b04a,
    metalness: 0.9,
    roughness: 0.28,
  });

  // Weapons
  private weaponRoot = new THREE.Group();
  private weaponModels!: Record<WeaponId, WeaponViewModel>;
  private weaponDispose!: () => void;
  private activeWeapon: WeaponId = 'pistol';
  private weaponStates: Record<WeaponId, { mag: number; reserve: number }> = {
    pistol: { mag: WEAPON_SPECS.pistol.magSize, reserve: WEAPON_SPECS.pistol.startReserve },
    smg: { mag: WEAPON_SPECS.smg.magSize, reserve: WEAPON_SPECS.smg.startReserve },
    shotgun: { mag: WEAPON_SPECS.shotgun.magSize, reserve: WEAPON_SPECS.shotgun.startReserve },
  };
  private fireCooldown = 0;
  private reloading = false;
  private reloadTimer = 0;
  private switchTimer = 0;
  private pendingWeapon: WeaponId | null = null;
  private muzzleFlashTimer = 0;
  private gunKickZ = 0;
  private gunKickPitch = 0;
  private slideKick = 0;
  private pumpProgress = 0;
  private bobPhase = 0;
  private adsBlend = 0;

  // Player state
  private phase: GamePhase = 'title';
  private playerX = 0;
  private playerY = 0;
  private playerZ = 6;
  private playerVy = 0;
  private grounded = true;
  private yaw = 0;
  private pitch = 0;
  private recoilPitchOffset = 0;
  private recoilYawOffset = 0;
  private shakeIntensity = 0;
  private health = 100;
  private readonly maxHealth = 100;
  private isAds = false;
  private sensitivity = 1.0;

  // Input state
  private keys: Record<string, boolean> = {};
  private pointerLocked = false;
  private firing = false;
  private triggerPressed = false; // for semi-auto click edge
  private dragAiming = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private dragMoved = false;

  // Game progression & feedback
  private nextId = 1;
  private wave = 1;
  private zombiesToSpawn = 0;
  private spawnTimer = 0;
  private waveCountdown = 0;
  private waveBanner: string | null = null;
  private waveBannerTimer = 0;
  private score = 0;
  private combo = 0;
  private comboTimer = 0;
  private kills = 0;
  private headshots = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private hitmarkerSeq = 0;
  private hitmarkerKind: 'normal' | 'headshot' | 'kill' = 'normal';
  private damageSeq = 0;
  private damageAngleDeg: number | null = null;
  private pickupNotice: string | null = null;
  private pickupSeq = 0;
  private pickupNoticeTimer = 0;
  private killFeed: KillEvent[] = [];
  private raycaster = new THREE.Raycaster();
  private webglError: string | null = null;

  // Spawn points around perimeter gates
  private readonly spawnPoints: Array<[number, number]> = [
    [-25, -24],
    [0, -26],
    [25, -24],
    [-26, 0],
    [26, 0],
    [-24, 25],
    [0, 26],
    [24, 25],
  ];

  // Barrel layout
  private readonly barrelSpots: Array<[number, number]> = [
    [-8.5, -6.5],
    [9.2, -5.5],
    [-12.5, 9.5],
    [11.8, 10.2],
    [0.5, -15.5],
    [-1.2, 16.5],
  ];

  private boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
  private boundKeyUp = (e: KeyboardEvent) => this.handleKeyUp(e);
  private boundMouseDown = (e: MouseEvent) => this.handleMouseDown(e);
  private boundMouseUp = (e: MouseEvent) => this.handleMouseUp(e);
  private boundMouseMove = (e: MouseEvent) => this.handleMouseMove(e);
  private boundWheel = (e: WheelEvent) => this.handleWheel(e);
  private boundContextMenu = (e: MouseEvent) => {
    if (this.phase === 'playing') e.preventDefault();
  };
  private boundPointerLockChange = () => this.handlePointerLockChange();
  private boundResize = () => this.handleResize();
  private boundBlur = () => {
    this.keys = {};
    this.firing = false;
    this.dragAiming = false;
  };
  private boundContextLost = (e: Event) => {
    e.preventDefault();
    this.webglError = 'WebGL rendering context was lost. Please refresh the page.';
    this.emitSnapshot();
  };

  constructor(container: HTMLElement, onSnapshot: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.init();
  }

  private init(): void {
    this.isSoftwareGl = detectSoftwareWebGL();
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.webglError = 'WebGL is unavailable on this device or browser.';
      this.emitSnapshot();
      return;
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      Math.max(1, this.container.clientWidth),
      Math.max(1, this.container.clientHeight),
    );
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x16202c);
    this.scene.fog = new THREE.FogExp2(0x16202c, 0.021);

    // Studio environment IBL for crisp metallic gun & barrel reflections
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);

    this.camera = new THREE.PerspectiveCamera(
      BASE_FOV,
      Math.max(1, this.container.clientWidth) / Math.max(1, this.container.clientHeight),
      0.08,
      200,
    );
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Weapon viewmodel rig + tactical flashlight mounted on camera
    this.camera.add(this.weaponRoot);
    const built = buildWeaponViewModels(this.textures);
    this.weaponModels = built.models;
    this.weaponDispose = built.dispose;
    for (const id of WEAPON_ORDER) {
      const m = this.weaponModels[id];
      m.group.visible = id === this.activeWeapon;
      m.group.position.copy(m.restPos);
      this.weaponRoot.add(m.group);
    }

    this.muzzleLight = new THREE.PointLight(0xffb55c, 0, 12, 2);
    this.muzzleLight.position.set(0.15, -0.05, -0.9);
    this.camera.add(this.muzzleLight);

    // Tactical flashlight beam from camera for dark-corner depth & crisp zombie rims
    const flashlight = new THREE.SpotLight(0xdcebff, 18, 28, Math.PI / 5.4, 0.62, 1.35);
    flashlight.position.set(0.16, -0.14, -0.1);
    flashlight.target.position.set(0, -0.25, -12);
    this.camera.add(flashlight);
    this.camera.add(flashlight.target);

    this.explosionLight = new THREE.PointLight(0xff7e2b, 0, 26, 1.5);
    this.scene.add(this.explosionLight);

    this.buildLightingAndSky();
    this.buildArena();
    this.buildAmbientDust();
    this.spawnBarrels();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitSnapshot();
    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private buildLightingAndSky(): void {
    // Sky dome
    const skyGeo = new THREE.SphereGeometry(130, 28, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.textures.skyMap,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(skyDome);

    // Cool moonlight sky / damp asphalt ground fill
    const hemi = new THREE.HemisphereLight(0x6e8fb5, 0x2a2f36, 1.05);
    this.scene.add(hemi);

    // Directional moonlight key light with tight shadows
    const moon = new THREE.DirectionalLight(0xb8d1f5, 1.55);
    moon.position.set(22, 34, -26);
    moon.castShadow = true;
    moon.shadow.mapSize.width = 1024;
    moon.shadow.mapSize.height = 1024;
    const d = 34;
    moon.shadow.camera.left = -d;
    moon.shadow.camera.right = d;
    moon.shadow.camera.top = d;
    moon.shadow.camera.bottom = -d;
    moon.shadow.camera.near = 6;
    moon.shadow.camera.far = 96;
    moon.shadow.bias = -0.0005;
    moon.shadow.normalBias = 0.025;
    this.scene.add(moon);

    // Subtle warm rim from opposite horizon so silhouettes always separate
    const rim = new THREE.DirectionalLight(0x8a6f5a, 0.45);
    rim.position.set(-28, 16, 26);
    this.scene.add(rim);

    // Emergency rotating red beacon on the north quarantine barricade
    const beacon = new THREE.PointLight(0xff3824, 14, 18, 1.7);
    beacon.position.set(0, 2.35, -18.5);
    this.scene.add(beacon);
    this.beaconLight = beacon;

    const beaconOrb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.16, 0.28, 10),
      new THREE.MeshBasicMaterial({ color: 0xff4936 }),
    );
    beaconOrb.position.set(0, 2.15, -18.5);
    this.scene.add(beaconOrb);
  }

  private addSolidCollider(x: number, z: number, w: number, d: number, height: number): void {
    this.colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      height,
    });
  }

  private buildArena(): void {
    // Extended ground asphalt beyond fence so horizon fades naturally into fog
    const groundGeo = new THREE.PlaneGeometry(200, 200);
    const groundMat = new THREE.MeshStandardMaterial({
      map: this.textures.asphaltMap,
      roughnessMap: this.textures.asphaltRoughness,
      roughness: 0.85,
      metalness: 0.08,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.worldHitMeshes.push(ground);

    // Subtle faded yellow road lane markings across the courtyard (polygonOffset prevents z-fighting)
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xb8963e,
      roughness: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    for (let i = -24; i <= 24; i += 8) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 3.6), stripeMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.02, i);
      dash.receiveShadow = true;
      this.scene.add(dash);

      const dashX = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.24), stripeMat);
      dashX.rotation.x = -Math.PI / 2;
      dashX.position.set(i, 0.02, 0);
      dashX.receiveShadow = true;
      this.scene.add(dashX);
    }

    // Center raised helipad/quarantine painted ring for strong spatial orientation
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x6f7a85,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const centerRing = new THREE.Mesh(new THREE.RingGeometry(4.2, 4.55, 36), ringMat);
    centerRing.rotation.x = -Math.PI / 2;
    centerRing.position.y = 0.022;
    this.scene.add(centerRing);

    // Cargo Containers (creating tactical sightlines & flanking lanes)
    const containers: Array<{
      x: number;
      z: number;
      w: number;
      h: number;
      d: number;
      tex: THREE.Texture;
    }> = [
      { x: -14.5, z: -11.5, w: 6.4, h: 2.8, d: 2.6, tex: this.textures.containerOlive },
      { x: 14.5, z: -10.5, w: 2.6, h: 2.8, d: 6.6, tex: this.textures.containerRust },
      { x: -15.5, z: 12.5, w: 2.6, h: 2.8, d: 6.4, tex: this.textures.containerSlate },
      { x: 15.0, z: 13.0, w: 6.4, h: 2.8, d: 2.6, tex: this.textures.containerOlive },
    ];
    for (const c of containers) {
      const obj = buildCargoContainer(c.w, c.h, c.d, c.tex, this.textures.containerRoughness);
      obj.position.set(c.x, 0, c.z);
      this.scene.add(obj);
      this.addSolidCollider(c.x, c.z, c.w, c.d, c.h);
      obj.traverse((m) => {
        if ((m as THREE.Mesh).isMesh) this.worldHitMeshes.push(m);
      });
    }

    // Concrete Jersey Barriers (chest-high cover you can shoot over)
    const barriers: Array<{ x: number; z: number; len: number; rotY: number }> = [
      { x: 0, z: -18.5, len: 5.2, rotY: 0 },
      { x: -7.5, z: 3.5, len: 3.8, rotY: Math.PI / 2 },
      { x: 8.5, z: -1.5, len: 3.8, rotY: 0.35 },
      { x: 1.5, z: 13.5, len: 4.4, rotY: 0 },
    ];
    for (const b of barriers) {
      const bar = buildJerseyBarrier(b.len, this.textures);
      bar.position.set(b.x, 0, b.z);
      bar.rotation.y = b.rotY;
      this.scene.add(bar);
      const isRotated = Math.abs(Math.sin(b.rotY)) > 0.5;
      this.addSolidCollider(
        b.x,
        b.z,
        isRotated ? 0.95 : b.len,
        isRotated ? b.len : 0.95,
        1.0,
      );
      bar.traverse((m) => {
        if ((m as THREE.Mesh).isMesh) this.worldHitMeshes.push(m);
      });
    }

    // Wood supply crate clusters
    const crateClusters: Array<{ x: number; z: number; size: number; double?: boolean }> = [
      { x: -6.2, z: -13.0, size: 1.35, double: true },
      { x: 10.0, z: 5.8, size: 1.3 },
      { x: -10.5, z: 4.0, size: 1.15 },
      { x: 6.2, z: -16.8, size: 1.25 },
    ];
    for (const cr of crateClusters) {
      const box = buildWoodCrate(cr.size, this.textures);
      box.position.set(cr.x, 0, cr.z);
      this.scene.add(box);
      this.addSolidCollider(cr.x, cr.z, cr.size, cr.size, cr.size);
      box.traverse((m) => {
        if ((m as THREE.Mesh).isMesh) this.worldHitMeshes.push(m);
      });

      if (cr.double) {
        const top = buildWoodCrate(cr.size * 0.72, this.textures);
        top.position.set(cr.x + 0.1, cr.size, cr.z - 0.08);
        top.rotation.y = 0.28;
        this.scene.add(top);
      }
    }

    // Sodium-vapor streetlamps framing the courtyard
    const lampDefs: Array<{ x: number; z: number; rotY: number; light: boolean }> = [
      { x: -11.5, z: -18.5, rotY: 0, light: true },
      { x: 11.5, z: 18.5, rotY: Math.PI, light: true },
      { x: -20.5, z: 1.5, rotY: Math.PI / 2, light: true },
      { x: 20.5, z: -1.5, rotY: -Math.PI / 2, light: false },
    ];
    lampDefs.forEach((ld, idx) => {
      const { group, light } = buildStreetLamp(this.textures, ld.light);
      group.position.set(ld.x, 0, ld.z);
      group.rotation.y = ld.rotY;
      this.scene.add(group);
      this.addSolidCollider(ld.x, ld.z, 0.55, 0.55, 6.2);
      if (idx === 2 && light) {
        this.flickeringLight = light;
      }
    });

    // Chain-link perimeter fence around the playable yard
    const fenceDist = ARENA_HALF + 1.4;
    const fenceLen = fenceDist * 2;
    const northFence = buildFenceLine(fenceLen, this.textures);
    northFence.position.set(0, 0, -fenceDist);
    const southFence = buildFenceLine(fenceLen, this.textures);
    southFence.position.set(0, 0, fenceDist);
    const westFence = buildFenceLine(fenceLen, this.textures);
    westFence.position.set(-fenceDist, 0, 0);
    westFence.rotation.y = Math.PI / 2;
    const eastFence = buildFenceLine(fenceLen, this.textures);
    eastFence.position.set(fenceDist, 0, 0);
    eastFence.rotation.y = Math.PI / 2;
    this.scene.add(northFence, southFence, westFence, eastFence);

    // Natural silhouetted pine grove outside the fence so world feels continuous
    const treeCount = 34;
    for (let i = 0; i < treeCount; i++) {
      const angle = (i / treeCount) * Math.PI * 2 + Math.sin(i * 3.1) * 0.1;
      const dist = 38 + (i % 4) * 6.5 + Math.cos(i * 2.3) * 3;
      const tx = Math.cos(angle) * dist;
      const tz = Math.sin(angle) * dist;
      const tree = buildPineTree();
      const s = 0.85 + ((i * 37) % 10) * 0.055;
      tree.scale.setScalar(s);
      tree.position.set(tx, 0, tz);
      tree.rotation.y = i * 1.1;
      this.scene.add(tree);
    }

    // Distant shadowed warehouse silhouettes behind fence for city skyline depth
    const bldgMat = new THREE.MeshStandardMaterial({
      color: 0x1a222d,
      roughness: 0.94,
      metalness: 0.1,
    });
    const bldgs: Array<[number, number, number, number, number]> = [
      [-32, -48, 22, 16, 14],
      [20, -52, 26, 20, 16],
      [-52, 16, 16, 14, 24],
      [50, -14, 14, 18, 20],
      [18, 52, 28, 12, 15],
    ];
    for (const [bx, bz, bw, bh, bd] of bldgs) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bldgMat);
      b.position.set(bx, bh / 2, bz);
      this.scene.add(b);
    }
  }

  private buildAmbientDust(): void {
    const count = 180;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 64;
      positions[i * 3 + 1] = 0.4 + Math.random() * 8.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 64;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xc2d1e5,
      size: 0.1,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(geo, mat);
    this.scene.add(this.dustPoints);
  }

  private spawnBarrels(): void {
    // Clear existing barrels
    for (const b of this.barrels) {
      this.scene.remove(b.group);
      const ci = this.colliders.indexOf(b.collider);
      if (ci >= 0) this.colliders.splice(ci, 1);
    }
    this.barrels = [];

    for (const [bx, bz] of this.barrelSpots) {
      const id = this.nextId++;
      const { group, hitMesh } = buildFuelBarrel(id, this.textures);
      group.position.set(bx, 0, bz);
      this.scene.add(group);
      const collider: AabbCollider = {
        minX: bx - 0.42,
        maxX: bx + 0.42,
        minZ: bz - 0.42,
        maxZ: bz + 0.42,
        height: 1.1,
      };
      this.colliders.push(collider);
      this.barrels.push({ id, group, hitMesh, x: bx, z: bz, hp: 28, alive: true, collider });
    }
  }

  private respawnSomeBarrels(): void {
    const aliveSet = new Set(this.barrels.filter((b) => b.alive).map((b) => `${b.x},${b.z}`));
    for (const [bx, bz] of this.barrelSpots) {
      if (aliveSet.has(`${bx},${bz}`)) continue;
      if (Math.hypot(this.playerX - bx, this.playerZ - bz) < 4.5) continue;
      if (Math.random() > 0.55) continue;
      const id = this.nextId++;
      const { group, hitMesh } = buildFuelBarrel(id, this.textures);
      group.position.set(bx, 0, bz);
      this.scene.add(group);
      const collider: AabbCollider = {
        minX: bx - 0.42,
        maxX: bx + 0.42,
        minZ: bz - 0.42,
        maxZ: bz + 0.42,
        height: 1.1,
      };
      this.colliders.push(collider);
      this.barrels.push({ id, group, hitMesh, x: bx, z: bz, hp: 28, alive: true, collider });
    }
  }

  public startGame(): void {
    this.sound.unlock();
    this.clearDynamicEntities();

    this.phase = 'playing';
    this.health = this.maxHealth;
    this.playerX = 0;
    this.playerY = 0;
    this.playerZ = 5.5;
    this.playerVy = 0;
    this.grounded = true;
    this.yaw = 0;
    this.pitch = 0;
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
    this.shakeIntensity = 0;
    this.isAds = false;
    this.adsBlend = 0;

    this.activeWeapon = 'pistol';
    this.pendingWeapon = null;
    this.switchTimer = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.weaponStates = {
      pistol: { mag: WEAPON_SPECS.pistol.magSize, reserve: WEAPON_SPECS.pistol.startReserve },
      smg: { mag: WEAPON_SPECS.smg.magSize, reserve: WEAPON_SPECS.smg.startReserve },
      shotgun: { mag: WEAPON_SPECS.shotgun.magSize, reserve: WEAPON_SPECS.shotgun.startReserve },
    };
    this.updateWeaponVisibility();

    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.kills = 0;
    this.headshots = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.killFeed = [];
    this.damageAngleDeg = null;
    this.pickupNotice = null;
    this.pickupNoticeTimer = 0;

    this.spawnBarrels();
    this.beginWave(1);
    this.requestPointerLockSafe();
    this.emitSnapshot();
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.sound.unlock();
    this.phase = 'playing';
    this.lastTime = performance.now();
    this.requestPointerLockSafe();
    this.emitSnapshot();
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.firing = false;
    this.keys = {};
    this.isAds = false;
    if (document.pointerLockElement === this.renderer?.domElement) {
      document.exitPointerLock?.();
    }
    this.emitSnapshot();
  }

  public toggleMute(): void {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.isMuted());
    this.emitSnapshot();
  }

  public setSensitivity(val: number): void {
    this.sensitivity = THREE.MathUtils.clamp(val, 0.35, 2.5);
    this.emitSnapshot();
  }

  public selectWeapon(id: WeaponId): void {
    if (this.phase !== 'playing') return;
    if (id === this.activeWeapon && !this.pendingWeapon) return;
    if (this.pendingWeapon === id) return;
    this.pendingWeapon = id;
    this.switchTimer = WEAPON_SPECS[id].switchTime;
    this.reloading = false;
    this.reloadTimer = 0;
    this.isAds = false;
    this.emitSnapshot();
  }

  public requestPointerLockSafe(): void {
    try {
      const el = this.renderer?.domElement;
      if (el && el.requestPointerLock && document.pointerLockElement !== el) {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Silently ignore pointer lock rejection inside restricted iframes;
            // drag-to-aim + click fallback works automatically.
          });
        }
      }
    } catch {
      // Fallback active
    }
  }

  private clearDynamicEntities(): void {
    for (const z of this.zombies) {
      this.scene.remove(z.rig.group);
    }
    this.zombies = [];
    for (const p of this.pickups) {
      this.scene.remove(p.mesh);
    }
    this.pickups = [];
    for (const pt of this.particles) {
      this.scene.remove(pt.mesh);
    }
    this.particles = [];
    for (const tr of this.tracers) {
      this.scene.remove(tr.line);
      tr.line.geometry.dispose();
      (tr.line.material as THREE.Material).dispose();
    }
    this.tracers = [];
  }

  private beginWave(waveNum: number): void {
    this.wave = waveNum;
    this.zombiesToSpawn = 5 + waveNum * 3;
    this.spawnTimer = 0.6;
    this.waveCountdown = 0;
    this.waveBanner = `Wave ${waveNum}`;
    this.waveBannerTimer = 2.4;
    this.sound.playWaveHorn();

    if (waveNum > 1) {
      this.spawnPickup('ammo', -2.6, 0.5);
      if (this.health < 80 || waveNum % 2 === 0) {
        this.spawnPickup('health', 2.6, -0.5);
      }
      this.respawnSomeBarrels();
    }
  }

  private pickZombieKind(): ZombieKind {
    const r = Math.random();
    if (this.wave >= 3 && r < Math.min(0.24, 0.08 + this.wave * 0.025)) {
      return 'brute';
    }
    if (this.wave >= 2 && r < Math.min(0.56, 0.25 + this.wave * 0.04)) {
      return 'runner';
    }
    return 'walker';
  }

  private spawnZombie(): void {
    const kind = this.pickZombieKind();
    // Pick a spawn point reasonably far from player
    const sorted = [...this.spawnPoints].sort((a, b) => {
      const da = Math.hypot(a[0] - this.playerX, a[1] - this.playerZ);
      const db = Math.hypot(b[0] - this.playerX, b[1] - this.playerZ);
      return db - da;
    });
    const pickPool = sorted.slice(0, Math.min(5, sorted.length));
    const [sx, sz] = pickPool[Math.floor(Math.random() * pickPool.length)];
    const x = sx + (Math.random() - 0.5) * 3.0;
    const z = sz + (Math.random() - 0.5) * 3.0;

    const id = this.nextId++;
    const rig = buildZombieRig(id, kind, this.textures);
    rig.group.position.set(x, 0, z);
    this.scene.add(rig.group);

    const waveScale = 1 + (this.wave - 1) * 0.14;
    const maxHp =
      kind === 'brute'
        ? Math.round(210 * waveScale)
        : kind === 'runner'
          ? Math.round(62 * waveScale)
          : Math.round(92 * waveScale);
    const speed =
      kind === 'brute'
        ? 1.95 + Math.min(0.7, this.wave * 0.08)
        : kind === 'runner'
          ? 4.45 + Math.min(1.4, this.wave * 0.12)
          : 2.35 + Math.min(1.1, this.wave * 0.1);

    this.zombies.push({
      id,
      kind,
      rig,
      x,
      z,
      vx: 0,
      vz: 0,
      yaw: Math.atan2(this.playerX - x, this.playerZ - z),
      hp: maxHp,
      maxHp,
      speed,
      radius: kind === 'brute' ? 0.58 : 0.42,
      attackDamage: kind === 'brute' ? 24 : kind === 'runner' ? 11 : 14,
      attackRange: kind === 'brute' ? 1.85 : 1.55,
      attackCooldown: 0.4,
      scoreValue: kind === 'brute' ? 250 : kind === 'runner' ? 130 : 100,
      gaitPhase: Math.random() * Math.PI * 2,
      hitFlashTimer: 0,
      headSnapTimer: 0,
      alive: true,
      deathTimer: 0,
      fallDir: Math.random() > 0.5 ? 1 : -1,
      groanTimer: 2 + Math.random() * 6,
      sideBias: Math.random() > 0.5 ? 1 : -1,
    });
  }

  private spawnPickup(kind: 'health' | 'ammo', x: number, z: number): void {
    const cx = THREE.MathUtils.clamp(x, -ARENA_HALF + 2.5, ARENA_HALF - 2.5);
    const cz = THREE.MathUtils.clamp(z, -ARENA_HALF + 2.5, ARENA_HALF - 2.5);
    const mesh = buildPickupMesh(kind, this.textures);
    mesh.position.set(cx, 0, cz);
    this.scene.add(mesh);
    this.pickups.push({
      id: this.nextId++,
      kind,
      mesh,
      x: cx,
      z: cz,
      bobPhase: Math.random() * Math.PI * 2,
      life: 28,
    });
  }

  private updateWeaponVisibility(): void {
    for (const id of WEAPON_ORDER) {
      this.weaponModels[id].group.visible = id === this.activeWeapon;
    }
  }

  private startReload(): void {
    if (this.phase !== 'playing' || this.reloading || this.pendingWeapon) return;
    const spec = WEAPON_SPECS[this.activeWeapon];
    const state = this.weaponStates[this.activeWeapon];
    if (state.mag >= spec.magSize) return;
    if (!spec.infiniteReserve && state.reserve <= 0) {
      this.sound.playDryFire();
      return;
    }
    this.reloading = true;
    this.reloadTimer = spec.reloadTime;
    this.isAds = false;
    this.sound.playReloadStart(this.activeWeapon);
    this.emitSnapshot();
  }

  private finishReload(): void {
    const spec = WEAPON_SPECS[this.activeWeapon];
    const state = this.weaponStates[this.activeWeapon];
    const needed = spec.magSize - state.mag;
    if (spec.infiniteReserve) {
      state.mag = spec.magSize;
    } else {
      const taken = Math.min(needed, state.reserve);
      state.mag += taken;
      state.reserve -= taken;
    }
    this.reloading = false;
    this.reloadTimer = 0;
    this.sound.playReloadEnd(this.activeWeapon);
    this.emitSnapshot();
  }

  private tryShoot(): void {
    if (this.phase !== 'playing' || this.reloading || this.pendingWeapon) return;
    if (this.fireCooldown > 0) return;

    const spec = WEAPON_SPECS[this.activeWeapon];
    const state = this.weaponStates[this.activeWeapon];
    if (state.mag <= 0) {
      if (this.triggerPressed) {
        this.sound.playDryFire();
        this.startReload();
      }
      return;
    }

    state.mag -= 1;
    this.fireCooldown = 1 / spec.fireRate;
    this.shotsFired += 1;
    this.sound.playGunshot(this.activeWeapon);

    // Weapon animation kicks
    this.muzzleFlashTimer = 0.055;
    this.muzzleLight.intensity = spec.id === 'shotgun' ? 28 : 16;
    this.gunKickZ = Math.min(0.22, this.gunKickZ + spec.kickZ);
    this.gunKickPitch = Math.min(0.25, this.gunKickPitch + spec.recoilPitch * 2.2);
    this.slideKick = 1.0;
    if (spec.id === 'shotgun') {
      this.pumpProgress = 1.0;
    }
    this.recoilPitchOffset = Math.min(0.18, this.recoilPitchOffset + spec.recoilPitch);
    this.recoilYawOffset += (Math.random() - 0.5) * spec.recoilYaw;
    this.shakeIntensity = Math.min(0.32, this.shakeIntensity + (spec.id === 'shotgun' ? 0.14 : 0.04));

    const model = this.weaponModels[this.activeWeapon];
    model.muzzleFlash.visible = true;
    model.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    (model.muzzleFlash.material as THREE.MeshBasicMaterial).opacity = 0.95;

    // Eject brass shell casing
    this.spawnShellCasing(model);

    // Collect raycast targets once per shot
    const targets: THREE.Object3D[] = [...this.worldHitMeshes];
    for (const z of this.zombies) {
      if (z.alive) targets.push(...z.rig.hitMeshes);
    }
    for (const b of this.barrels) {
      if (b.alive) targets.push(b.hitMesh);
    }

    const baseSpread = this.isAds ? spec.adsSpreadRad : spec.spreadRad;
    const moveSpread = this.isMoving() ? baseSpread * 0.65 : 0;
    const totalSpread = baseSpread + moveSpread;

    let anyHit = false;
    let bestHitKind: 'normal' | 'headshot' | 'kill' | null = null;
    const muzzleWorld = _v2;
    model.muzzlePoint.getWorldPosition(muzzleWorld);

    this.camera.getWorldDirection(_v3);

    for (let p = 0; p < spec.pellets; p++) {
      _rayOrigin.copy(this.camera.position);
      _rayDir.copy(_v3);

      // Apply cone spread in camera local axes
      const sx = (Math.random() - 0.5) * 2 * totalSpread;
      const sy = (Math.random() - 0.5) * 2 * totalSpread;
      _axis.set(sx, sy, 0).applyQuaternion(this.camera.quaternion);
      _rayDir.add(_axis).normalize();

      this.raycaster.set(_rayOrigin, _rayDir);
      this.raycaster.near = 0.2;
      this.raycaster.far = spec.range;

      const hits = this.raycaster.intersectObjects(targets, false);
      let endPoint = _v1.copy(_rayOrigin).addScaledVector(_rayDir, Math.min(spec.range, 55));

      if (hits.length > 0) {
        const hit = hits[0];
        endPoint = hit.point;
        const { zombieId, hitbox, barrelId } = hit.object.userData as {
          zombieId?: number;
          hitbox?: 'head' | 'body';
          barrelId?: number;
        };

        if (barrelId !== undefined) {
          anyHit = true;
          bestHitKind = bestHitKind ?? 'normal';
          this.damageBarrel(barrelId, spec.damage, hit.point);
        } else if (zombieId !== undefined) {
          anyHit = true;
          const isHead = hitbox === 'head';
          const dmg = spec.damage * (isHead ? spec.headshotMultiplier : 1);
          const killed = this.damageZombie(
            zombieId,
            dmg,
            isHead,
            _rayDir.x,
            _rayDir.z,
            spec.knockback,
            hit.point,
            false,
          );
          if (killed) {
            bestHitKind = isHead ? 'headshot' : 'kill';
          } else if (isHead && bestHitKind !== 'kill') {
            bestHitKind = 'headshot';
          } else if (!bestHitKind) {
            bestHitKind = 'normal';
          }
        } else {
          // Wall/ground spark burst
          this.spawnImpactSparks(hit.point, hit.face?.normal);
        }
      }

      if (p < 3 || spec.pellets === 1) {
        this.spawnTracer(muzzleWorld, endPoint);
      }
    }

    if (anyHit) {
      this.shotsHit += 1;
      if (bestHitKind) {
        this.hitmarkerSeq += 1;
        this.hitmarkerKind = bestHitKind;
        this.sound.playHitmarker(bestHitKind);
      }
    }

    // Auto-reload when magazine hits zero on final shot
    if (state.mag === 0 && (spec.infiniteReserve || state.reserve > 0)) {
      this.startReload();
    }

    this.emitSnapshot();
  }

  private damageZombie(
    id: number,
    damage: number,
    isHeadshot: boolean,
    dirX: number,
    dirZ: number,
    knockback: number,
    hitPoint: THREE.Vector3,
    fromExplosion: boolean,
  ): boolean {
    const z = this.zombies.find((item) => item.id === id && item.alive);
    if (!z) return false;

    z.hp -= damage;
    z.hitFlashTimer = 0.095;
    if (isHeadshot) z.headSnapTimer = 0.16;

    const kbResist = z.kind === 'brute' ? 0.3 : z.kind === 'runner' ? 1.15 : 0.85;
    z.vx += dirX * knockback * kbResist;
    z.vz += dirZ * knockback * kbResist;

    // Flash emissive white-crimson
    for (const mat of z.rig.flashMaterials) {
      mat.emissive.setHex(isHeadshot ? 0x6e2412 : 0x451212);
    }

    // Blood particle burst
    this.spawnBloodBurst(hitPoint, dirX, dirZ, isHeadshot ? 11 : 6, isHeadshot);

    if (z.hp <= 0) {
      z.alive = false;
      z.deathTimer = 0;
      z.rig.eyeMaterial.color.setHex(0x221010);
      z.rig.contactShadow.visible = false;

      this.kills += 1;
      if (isHeadshot) this.headshots += 1;

      this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
      this.comboTimer = COMBO_WINDOW;
      const mult = Math.min(4, 1 + Math.floor((this.combo - 1) / 3) * 0.5);
      const basePts = z.scoreValue + (isHeadshot ? 50 : 0) + (fromExplosion ? 25 : 0);
      const totalPts = Math.round(basePts * mult);
      this.score += totalPts;

      const label =
        z.kind === 'brute'
          ? isHeadshot
            ? 'Brute Headshot'
            : 'Brute Down'
          : isHeadshot
            ? 'Headshot'
            : fromExplosion
              ? 'Blast Kill'
              : z.kind === 'runner'
                ? 'Runner Down'
                : 'Eliminated';

      this.killFeed.unshift({
        id: this.nextId++,
        label,
        points: totalPts,
        headshot: isHeadshot,
        explosion: fromExplosion,
      });
      if (this.killFeed.length > 4) this.killFeed.pop();

      // Occasional pickup drop
      const roll = Math.random();
      if (roll < 0.12 && this.health < 75) {
        this.spawnPickup('health', z.x, z.z);
      } else if (roll < 0.24) {
        this.spawnPickup('ammo', z.x, z.z);
      }
      return true;
    }
    return false;
  }

  private damageBarrel(id: number, dmg: number, hitPoint: THREE.Vector3): void {
    const barrel = this.barrels.find((b) => b.id === id && b.alive);
    if (!barrel) return;
    barrel.hp -= dmg;
    this.spawnImpactSparks(hitPoint);
    if (barrel.hp <= 0) {
      this.detonateBarrel(barrel);
    }
  }

  private detonateBarrel(barrel: BarrelEntity): void {
    if (!barrel.alive) return;
    barrel.alive = false;
    this.scene.remove(barrel.group);
    const ci = this.colliders.indexOf(barrel.collider);
    if (ci >= 0) this.colliders.splice(ci, 1);

    this.sound.playExplosion();
    this.shakeIntensity = Math.min(0.45, this.shakeIntensity + 0.34);

    // Bright orange explosion light flash
    this.explosionLight.position.set(barrel.x, 1.8, barrel.z);
    this.explosionLight.intensity = 90;
    this.explosionLightTimer = 0.42;

    // Expanding shockwave ring on the ground
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffa842,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(barrel.x, 0.08, barrel.z);
    this.scene.add(ring);
    this.particles.push({
      mesh: ring,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 0.45,
      gravity: 0,
      scaleStart: 0.8,
      scaleEnd: 14,
      spin: 0,
      fadeOpacity: true,
    });

    // Fire & smoke burst
    for (let i = 0; i < 24; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 8.5;
      const isFire = i < 14;
      const mat = new THREE.MeshBasicMaterial({
        map: isFire ? this.textures.glowSpriteMap : this.textures.smokeSpriteMap,
        color: isFire ? (Math.random() > 0.4 ? 0xff7b24 : 0xffd15c) : 0x2c2e33,
        transparent: true,
        opacity: isFire ? 0.92 : 0.72,
        blending: isFire ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.smokeGeo, mat);
      mesh.position.set(barrel.x, 0.5 + Math.random() * 0.9, barrel.z);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 1.8 + Math.random() * 6.5,
        vz: Math.sin(ang) * spd,
        age: 0,
        maxAge: isFire ? 0.48 + Math.random() * 0.25 : 0.95 + Math.random() * 0.4,
        gravity: isFire ? 3.5 : -1.2,
        scaleStart: isFire ? 0.9 : 1.1,
        scaleEnd: isFire ? 2.6 : 3.8,
        spin: (Math.random() - 0.5) * 4,
        fadeOpacity: true,
      });
    }

    // Blast damage radius
    const blastRadius = 7.8;
    for (const z of [...this.zombies]) {
      if (!z.alive) continue;
      const dx = z.x - barrel.x;
      const dz = z.z - barrel.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= blastRadius) {
        const falloff = 1 - dist / blastRadius;
        const dmg = 260 * (0.4 + 0.6 * falloff);
        const nx = dist > 0.01 ? dx / dist : 1;
        const nz = dist > 0.01 ? dz / dist : 0;
        const pos = _v1.set(z.x, 1.1, z.z);
        this.damageZombie(z.id, dmg, false, nx, nz, 8.5 * falloff, pos, true);
      }
    }

    // Mild player self-damage if very close
    const pDist = Math.hypot(this.playerX - barrel.x, this.playerZ - barrel.z);
    if (pDist < 5.2) {
      const dmg = Math.round(24 * (1 - pDist / 5.2));
      if (dmg > 2) this.damagePlayer(dmg, barrel.x, barrel.z);
    }
  }

  private damagePlayer(amount: number, sourceX: number, sourceZ: number): void {
    if (this.phase !== 'playing') return;
    this.health = Math.max(0, this.health - amount);
    this.shakeIntensity = Math.min(0.42, this.shakeIntensity + 0.2);
    this.sound.playPlayerHurt();

    // Directional hit angle relative to camera forward
    const dx = sourceX - this.playerX;
    const dz = sourceZ - this.playerZ;
    const worldAngle = Math.atan2(-dx, -dz);
    const rel = worldAngle - this.yaw;
    this.damageAngleDeg = THREE.MathUtils.radToDeg(rel);
    this.damageSeq += 1;

    if (this.health <= 0) {
      this.phase = 'gameover';
      this.firing = false;
      this.keys = {};
      if (document.pointerLockElement === this.renderer?.domElement) {
        document.exitPointerLock?.();
      }
    }
    this.emitSnapshot();
  }

  private spawnBloodBurst(
    pos: THREE.Vector3,
    dirX: number,
    dirZ: number,
    count: number,
    isHeadshot: boolean,
  ): void {
    const mat = isHeadshot ? this.headBloodMat : this.bloodMat;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.bloodGeo, mat);
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: dirX * (2 + Math.random() * 4) + (Math.random() - 0.5) * 4.5,
        vy: 1.5 + Math.random() * 3.8,
        vz: dirZ * (2 + Math.random() * 4) + (Math.random() - 0.5) * 4.5,
        age: 0,
        maxAge: 0.35 + Math.random() * 0.28,
        gravity: 13.5,
        scaleStart: isHeadshot ? 1.15 : 0.85,
        scaleEnd: 0.15,
        spin: (Math.random() - 0.5) * 8,
        fadeOpacity: false,
      });
    }
  }

  private spawnImpactSparks(pos: THREE.Vector3, normal?: THREE.Vector3): void {
    const nx = normal?.x ?? 0;
    const ny = normal?.y ?? 1;
    const nz = normal?.z ?? 0;
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, this.sparkMat);
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: nx * 3.5 + (Math.random() - 0.5) * 4,
        vy: ny * 3.5 + Math.random() * 2.5,
        vz: nz * 3.5 + (Math.random() - 0.5) * 4,
        age: 0,
        maxAge: 0.16 + Math.random() * 0.1,
        gravity: 11,
        scaleStart: 0.8,
        scaleEnd: 0.1,
        spin: 8,
        fadeOpacity: false,
      });
    }
  }

  private spawnShellCasing(model: WeaponViewModel): void {
    const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
    const origin = _v1.set(0.06, 0.02, -0.05);
    model.group.localToWorld(origin);
    mesh.position.copy(origin);
    this.scene.add(mesh);

    const right = _v2.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.particles.push({
      mesh,
      vx: right.x * (2.2 + Math.random() * 1.1),
      vy: 1.9 + Math.random() * 1.0,
      vz: right.z * (2.2 + Math.random() * 1.1),
      age: 0,
      maxAge: 0.55,
      gravity: 12.5,
      scaleStart: 1,
      scaleEnd: 0.8,
      spin: 18,
      fadeOpacity: false,
    });
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({
      color: 0xffe49e,
      transparent: true,
      opacity: 0.78,
    });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, age: 0, maxAge: 0.065 });
  }

  private resolveCircleAabb(
    x: number,
    z: number,
    radius: number,
  ): { x: number; z: number; blocked: boolean } {
    let rx = THREE.MathUtils.clamp(x, -ARENA_HALF + radius, ARENA_HALF - radius);
    let rz = THREE.MathUtils.clamp(z, -ARENA_HALF + radius, ARENA_HALF - radius);
    let blocked = rx !== x || rz !== z;

    for (const c of this.colliders) {
      const closestX = Math.max(c.minX, Math.min(rx, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(rz, c.maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        blocked = true;
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          // Inside box edge fallback: push out nearest side
          const left = Math.abs(rx - c.minX);
          const right = Math.abs(c.maxX - rx);
          const top = Math.abs(rz - c.minZ);
          const bottom = Math.abs(c.maxZ - rz);
          const minSide = Math.min(left, right, top, bottom);
          if (minSide === left) rx = c.minX - radius;
          else if (minSide === right) rx = c.maxX + radius;
          else if (minSide === top) rz = c.minZ - radius;
          else rz = c.maxZ + radius;
        }
      }
    }
    return { x: rx, z: rz, blocked };
  }

  private isMoving(): boolean {
    return Boolean(
      this.keys['KeyW'] ||
        this.keys['KeyA'] ||
        this.keys['KeyS'] ||
        this.keys['KeyD'] ||
        this.keys['ArrowUp'] ||
        this.keys['ArrowDown'],
    );
  }

  private stepSimulation(dt: number): void {
    this.elapsed += dt;

    // Atmosphere animations (run even on title screen)
    if (this.flickeringLight) {
      const f = Math.sin(this.elapsed * 19.0) * Math.sin(this.elapsed * 7.3);
      this.flickeringLight.intensity = f > 0.65 ? 6 : 21;
    }
    if (this.beaconLight) {
      this.beaconLight.intensity = 10 + Math.sin(this.elapsed * 5.2) * 8;
    }
    if (this.explosionLightTimer > 0) {
      this.explosionLightTimer -= dt;
      this.explosionLight.intensity = Math.max(0, (this.explosionLightTimer / 0.42) * 90);
    }
    if (this.dustPoints) {
      this.dustPoints.rotation.y += dt * 0.015;
    }

    if (this.phase === 'title') {
      // Cinematic slow orbit overlooking the foggy quarantine courtyard
      const orbitAngle = this.elapsed * 0.14;
      const dist = 21;
      this.camera.position.set(
        Math.sin(orbitAngle) * dist,
        6.2 + Math.sin(this.elapsed * 0.3) * 0.6,
        Math.cos(orbitAngle) * dist,
      );
      this.camera.lookAt(0, 1.4, -2);
      this.weaponRoot.visible = false;
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.weaponRoot.visible = this.phase === 'playing' || this.phase === 'paused';

    if (this.phase !== 'playing') {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    // Optional arrow key turn fallback for trackpads
    const turnSpeed = 2.2;
    if (this.keys['ArrowLeft'] || this.keys['KeyJ']) this.yaw += turnSpeed * dt;
    if (this.keys['ArrowRight'] || this.keys['KeyL']) this.yaw -= turnSpeed * dt;

    // Movement
    const forwardInput =
      (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
      (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0);
    const strafeInput =
      (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);

    const spec = WEAPON_SPECS[this.activeWeapon];
    const sprinting =
      Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']) &&
      forwardInput > 0 &&
      !this.isAds &&
      !this.reloading;
    const baseSpeed = sprinting ? 8.6 : this.isAds ? 4.0 : 6.1;
    const moveSpeed = baseSpeed * spec.moveSpeedMultiplier;

    let moveX = 0;
    let moveZ = 0;
    if (forwardInput !== 0 || strafeInput !== 0) {
      const len = Math.hypot(forwardInput, strafeInput);
      const nf = forwardInput / len;
      const ns = strafeInput / len;
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      moveX = (-sinY * nf + cosY * ns) * moveSpeed;
      moveZ = (-cosY * nf - sinY * ns) * moveSpeed;
    }

    const res = this.resolveCircleAabb(
      this.playerX + moveX * dt,
      this.playerZ + moveZ * dt,
      PLAYER_RADIUS,
    );
    this.playerX = res.x;
    this.playerZ = res.z;

    // Jump & gravity
    if (this.keys['Space'] && this.grounded) {
      this.playerVy = JUMP_SPEED;
      this.grounded = false;
    }
    this.playerVy -= GRAVITY * dt;
    this.playerY += this.playerVy * dt;
    if (this.playerY <= 0) {
      this.playerY = 0;
      this.playerVy = 0;
      this.grounded = true;
    }

    // Recoil recovery & shake decay
    this.recoilPitchOffset = THREE.MathUtils.damp(this.recoilPitchOffset, 0, 11, dt);
    this.recoilYawOffset = THREE.MathUtils.damp(this.recoilYawOffset, 0, 12, dt);
    this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 9.5, dt);

    // Subtle walk bob
    const horizSpeed = Math.hypot(moveX, moveZ);
    if (horizSpeed > 0.4 && this.grounded) {
      this.bobPhase += dt * (sprinting ? 13 : 9.2);
    } else {
      this.bobPhase += dt * 1.4;
    }
    const bobAmp = horizSpeed > 0.4 && this.grounded ? (sprinting ? 0.065 : 0.038) : 0.004;
    const bobY = Math.sin(this.bobPhase) * bobAmp;

    // Camera transform
    const shakeX = (Math.random() - 0.5) * this.shakeIntensity * 0.25;
    const shakeY = (Math.random() - 0.5) * this.shakeIntensity * 0.25;
    this.camera.position.set(this.playerX, this.playerY + PLAYER_EYE_HEIGHT + bobY, this.playerZ);
    this.camera.rotation.y = this.yaw + this.recoilYawOffset + shakeX * 0.2;
    this.camera.rotation.x = THREE.MathUtils.clamp(
      this.pitch + this.recoilPitchOffset + shakeY * 0.2,
      -1.42,
      1.42,
    );
    this.camera.rotation.z = -strafeInput * 0.018;

    // Smooth ADS & sprint FOV
    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, this.isAds ? 1 : 0, 14, dt);
    const targetFov = this.isAds ? spec.adsFov : sprinting ? SPRINT_FOV : BASE_FOV;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 11, dt);
      this.camera.updateProjectionMatrix();
    }

    // Weapon timers & firing
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.pendingWeapon) {
      this.switchTimer -= dt;
      if (this.switchTimer <= 0) {
        this.activeWeapon = this.pendingWeapon;
        this.pendingWeapon = null;
        this.updateWeaponVisibility();
      }
    } else if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.finishReload();
      }
    } else if (this.firing) {
      if (spec.automatic || this.triggerPressed) {
        this.tryShoot();
        this.triggerPressed = false;
      }
    }

    // Update viewmodel animation
    this.updateWeaponModel(dt, horizSpeed, sprinting);

    // Wave timers & spawning
    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer -= dt;
      if (this.waveBannerTimer <= 0) this.waveBanner = null;
    }
    if (this.pickupNoticeTimer > 0) {
      this.pickupNoticeTimer -= dt;
      if (this.pickupNoticeTimer <= 0) this.pickupNotice = null;
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    const aliveZombies = this.zombies.filter((z) => z.alive).length;
    if (this.waveCountdown > 0) {
      this.waveCountdown -= dt;
      if (this.waveCountdown <= 0) {
        this.beginWave(this.wave + 1);
      }
    } else if (this.zombiesToSpawn > 0) {
      this.spawnTimer -= dt;
      const maxConcurrent = Math.min(20, 6 + this.wave * 2);
      if (this.spawnTimer <= 0 && aliveZombies < maxConcurrent) {
        this.spawnZombie();
        this.zombiesToSpawn -= 1;
        this.spawnTimer = Math.max(0.55, 1.85 - this.wave * 0.14);
      }
    } else if (aliveZombies === 0) {
      this.waveCountdown = 4.0;
      this.waveBanner = `Wave ${this.wave} Cleared`;
      this.waveBannerTimer = 2.6;
      this.score += 150 * this.wave;
    }

    this.updateZombies(dt);
    this.updatePickups(dt);
    this.updateParticles(dt);
    this.updateTracers(dt);

    // Throttled HUD updates (~20 Hz)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitSnapshot();
    }

    this.renderer.render(this.scene, this.camera);
  }

  private updateWeaponModel(dt: number, horizSpeed: number, sprinting: boolean): void {
    const model = this.weaponModels[this.activeWeapon];
    this.gunKickZ = THREE.MathUtils.damp(this.gunKickZ, 0, 14, dt);
    this.gunKickPitch = THREE.MathUtils.damp(this.gunKickPitch, 0, 13, dt);
    this.slideKick = THREE.MathUtils.damp(this.slideKick, 0, 22, dt);
    this.pumpProgress = Math.max(0, this.pumpProgress - dt * 2.1);

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        model.muzzleFlash.visible = false;
      }
    }
    this.muzzleLight.intensity = THREE.MathUtils.damp(this.muzzleLight.intensity, 0, 26, dt);

    const base = _v1.copy(model.restPos).lerp(model.adsPos, this.adsBlend);
    const swayAmt = this.adsBlend > 0.5 ? 0.002 : horizSpeed > 0.4 ? 0.014 : 0.004;
    const swayX = Math.cos(this.bobPhase * 0.5) * swayAmt;
    const swayY = Math.sin(this.bobPhase) * swayAmt;

    let dropY = 0;
    let tiltX = this.gunKickPitch;
    let tiltZ = 0;

    if (this.pendingWeapon) {
      dropY = -0.26;
      tiltX = -0.45;
    } else if (this.reloading) {
      const p = 1 - this.reloadTimer / WEAPON_SPECS[this.activeWeapon].reloadTime;
      const curve = Math.sin(p * Math.PI);
      dropY = -curve * 0.14;
      tiltX = -curve * 0.38;
      tiltZ = curve * 0.25;
      if (model.magazine) {
        model.magazine.position.y = -curve * 0.16;
      }
    } else {
      if (model.magazine) model.magazine.position.y = 0;
      if (sprinting) {
        dropY = -0.055;
        tiltZ = 0.22;
        tiltX = -0.18;
      }
    }

    model.group.position.set(base.x + swayX, base.y + swayY + dropY, base.z + this.gunKickZ);
    model.group.rotation.set(tiltX, 0, tiltZ);

    // Slide blowback / pump rack
    if (model.slideOrPump) {
      if (this.activeWeapon === 'shotgun') {
        const pumpWave = Math.sin(this.pumpProgress * Math.PI);
        model.slideOrPump.position.z = pumpWave * 0.1;
      } else {
        model.slideOrPump.position.z = this.slideKick * 0.055;
      }
    }
  }

  private updateZombies(dt: number): void {
    const aliveList = this.zombies.filter((z) => z.alive);

    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const z = this.zombies[i];

      if (!z.alive) {
        z.deathTimer += dt;
        const fallT = Math.min(1, z.deathTimer / 0.45);
        const eased = 1 - (1 - fallT) * (1 - fallT);
        z.rig.bodyPivot.rotation.x = -eased * (Math.PI / 2 - 0.1);
        z.rig.bodyPivot.rotation.z = z.fallDir * eased * 0.22;
        if (z.deathTimer > 3.2) {
          z.rig.group.position.y -= dt * 0.7;
        }
        if (z.deathTimer > 4.6) {
          this.scene.remove(z.rig.group);
          this.zombies.splice(i, 1);
        }
        continue;
      }

      if (z.hitFlashTimer > 0) {
        z.hitFlashTimer -= dt;
        if (z.hitFlashTimer <= 0) {
          z.rig.flashMaterials.forEach((m, idx) => m.emissive.copy(z.rig.baseEmissives[idx]));
        }
      }
      if (z.headSnapTimer > 0) {
        z.headSnapTimer -= dt;
        z.rig.headPivot.rotation.x = -(z.headSnapTimer / 0.16) * 0.55;
      } else {
        z.rig.headPivot.rotation.x = THREE.MathUtils.damp(z.rig.headPivot.rotation.x, 0, 12, dt);
      }

      const toX = this.playerX - z.x;
      const toZ = this.playerZ - z.z;
      const dist = Math.hypot(toX, toZ);
      const dirX = dist > 0.001 ? toX / dist : 0;
      const dirZ = dist > 0.001 ? toZ / dist : 1;

      // Ambient distance-attenuated groan
      z.groanTimer -= dt;
      if (z.groanTimer <= 0) {
        z.groanTimer = 4.5 + Math.random() * 8;
        if (dist < 28) this.sound.playZombieGroan(dist);
      }

      // Separation force so horde spreads organically
      let sepX = 0;
      let sepZ = 0;
      for (const other of aliveList) {
        if (other.id === z.id) continue;
        const dx = z.x - other.x;
        const dz = z.z - other.z;
        const dSq = dx * dx + dz * dz;
        const minSep = z.radius + other.radius + 0.35;
        if (dSq > 0.0001 && dSq < minSep * minSep) {
          const d = Math.sqrt(dSq);
          const push = (minSep - d) * 3.5;
          sepX += (dx / d) * push;
          sepZ += (dz / d) * push;
        }
      }

      // Damp knockback velocity
      z.vx = THREE.MathUtils.damp(z.vx, 0, 7.5, dt);
      z.vz = THREE.MathUtils.damp(z.vz, 0, 7.5, dt);

      const moveSpeed = dist > z.attackRange * 0.85 ? z.speed : 0;
      const stepX = (dirX * moveSpeed + sepX + z.vx) * dt;
      const stepZ = (dirZ * moveSpeed + sepZ + z.vz) * dt;

      let res = this.resolveCircleAabb(z.x + stepX, z.z + stepZ, z.radius);
      // If blocked by a container/barrier, gently flank around it
      if (res.blocked && moveSpeed > 0) {
        const flankX = -dirZ * z.sideBias * moveSpeed * dt * 1.15;
        const flankZ = dirX * z.sideBias * moveSpeed * dt * 1.15;
        res = this.resolveCircleAabb(res.x + flankX, res.z + flankZ, z.radius);
      }
      z.x = res.x;
      z.z = res.z;

      const targetYaw = Math.atan2(dirX, dirZ);
      let diff = targetYaw - z.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      z.yaw += diff * Math.min(1, dt * 7);

      z.rig.group.position.set(z.x, 0, z.z);
      z.rig.group.rotation.y = z.yaw;

      // Gait animation
      const speedRatio = z.kind === 'runner' ? 12.5 : z.kind === 'brute' ? 5.2 : 6.6;
      z.gaitPhase += dt * speedRatio;
      const legSwing = Math.sin(z.gaitPhase) * (z.kind === 'runner' ? 0.65 : 0.44);
      z.rig.leftLeg.rotation.x = legSwing;
      z.rig.rightLeg.rotation.x = -legSwing;
      z.rig.leftArm.rotation.x = -1.2 + Math.sin(z.gaitPhase + 0.5) * 0.22;
      z.rig.rightArm.rotation.x = -1.25 - Math.sin(z.gaitPhase) * 0.22;
      z.rig.bodyPivot.rotation.z = Math.sin(z.gaitPhase) * 0.055;

      // Melee attack
      if (z.attackCooldown > 0) z.attackCooldown -= dt;
      if (dist <= z.attackRange && z.attackCooldown <= 0) {
        z.attackCooldown = z.kind === 'runner' ? 0.85 : z.kind === 'brute' ? 1.35 : 1.05;
        z.rig.leftArm.rotation.x = -2.0;
        z.rig.rightArm.rotation.x = -2.0;
        this.damagePlayer(z.attackDamage, z.x, z.z);
      }
    }
  }

  private updatePickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.bobPhase += dt * 3.2;
      p.life -= dt;
      p.mesh.position.y = 0.08 + Math.sin(p.bobPhase) * 0.09;
      p.mesh.rotation.y += dt * 1.4;

      const dist = Math.hypot(this.playerX - p.x, this.playerZ - p.z);
      if (dist < 1.65) {
        if (p.kind === 'health' && this.health < this.maxHealth) {
          this.health = Math.min(this.maxHealth, this.health + 35);
          this.pickupNotice = '+35 Health';
          this.pickupSeq += 1;
          this.pickupNoticeTimer = 1.6;
          this.sound.playPickup();
          this.scene.remove(p.mesh);
          this.pickups.splice(i, 1);
          this.emitSnapshot();
          continue;
        } else if (p.kind === 'ammo') {
          this.weaponStates.smg.reserve = Math.min(
            WEAPON_SPECS.smg.maxReserve,
            this.weaponStates.smg.reserve + 64,
          );
          this.weaponStates.shotgun.reserve = Math.min(
            WEAPON_SPECS.shotgun.maxReserve,
            this.weaponStates.shotgun.reserve + 12,
          );
          this.pickupNotice = 'Ammo Restocked';
          this.pickupSeq += 1;
          this.pickupNoticeTimer = 1.6;
          this.sound.playPickup();
          this.scene.remove(p.mesh);
          this.pickups.splice(i, 1);
          this.emitSnapshot();
          continue;
        }
      }

      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.scene.remove(p.mesh);
        if (p.fadeOpacity) {
          (p.mesh.material as THREE.Material).dispose();
        }
        this.particles.splice(i, 1);
        continue;
      }

      const t = p.age / p.maxAge;
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < 0.04) {
        p.mesh.position.y = 0.04;
        p.vy = Math.abs(p.vy) * 0.25;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }

      const s = THREE.MathUtils.lerp(p.scaleStart, p.scaleEnd, t);
      p.mesh.scale.setScalar(s);
      if (p.fadeOpacity) {
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
        if (p.mesh.geometry === this.smokeGeo) {
          p.mesh.lookAt(this.camera.position);
        }
      } else if (p.spin !== 0) {
        p.mesh.rotation.x += p.spin * dt;
        p.mesh.rotation.z += p.spin * dt * 0.7;
      }
    }
  }

  private updateTracers(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.age += dt;
      if (tr.age >= tr.maxAge) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (tr.line.material as THREE.LineBasicMaterial).opacity = 0.78 * (1 - tr.age / tr.maxAge);
      }
    }
  }

  private emitSnapshot(): void {
    const spec = WEAPON_SPECS[this.activeWeapon];
    const state = this.weaponStates[this.activeWeapon];
    const aliveCount = this.zombies.filter((z) => z.alive).length;
    const baseSpreadPx = this.isAds ? 5 : spec.id === 'shotgun' ? 22 : spec.id === 'smg' ? 12 : 9;
    const dynSpreadPx =
      baseSpreadPx + (this.isMoving() ? 6 : 0) + this.gunKickZ * 95;

    this.onSnapshot({
      phase: this.phase,
      pointerLocked: this.pointerLocked,
      health: Math.ceil(this.health),
      maxHealth: this.maxHealth,
      wave: this.wave,
      zombiesRemaining: aliveCount + this.zombiesToSpawn,
      waveCountdown: Math.max(0, this.waveCountdown),
      waveBanner: this.waveBanner,
      score: this.score,
      combo: this.combo,
      comboTimerRatio: Math.max(0, Math.min(1, this.comboTimer / COMBO_WINDOW)),
      kills: this.kills,
      headshots: this.headshots,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      weaponId: this.activeWeapon,
      ammoInMag: state.mag,
      magSize: spec.magSize,
      reserveAmmo: state.reserve,
      infiniteReserve: spec.infiniteReserve,
      weaponStates: {
        pistol: { ...this.weaponStates.pistol },
        smg: { ...this.weaponStates.smg },
        shotgun: { ...this.weaponStates.shotgun },
      },
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - this.reloadTimer / spec.reloadTime : 0,
      isAds: this.isAds,
      isSprinting:
        Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']) &&
        Boolean(this.keys['KeyW'] || this.keys['ArrowUp']) &&
        !this.isAds,
      crosshairSpread: Math.round(dynSpreadPx),
      hitmarkerSeq: this.hitmarkerSeq,
      hitmarkerKind: this.hitmarkerKind,
      damageSeq: this.damageSeq,
      damageAngleDeg: this.damageAngleDeg,
      pickupNotice: this.pickupNotice,
      pickupSeq: this.pickupSeq,
      killFeed: [...this.killFeed],
      muted: this.sound.isMuted(),
      sensitivity: this.sensitivity,
      webglError: this.webglError,
    });
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (sync && status === gl.UNSIGNALED) {
          this.timeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.timeoutId = window.setTimeout(() => this.tick(), 80);
        }
      };
      this.timeoutId = window.setTimeout(poll, 5);
    } else {
      this.rafId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.stepSimulation(dt);
    this.scheduleNextFrame();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('resize', this.boundResize);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('pointerlockchange', this.boundPointerLockChange);
    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    window.addEventListener('mousemove', this.boundMouseMove);
    canvas.addEventListener('wheel', this.boundWheel, { passive: true });
    canvas.addEventListener('contextmenu', this.boundContextMenu);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.keys[e.code] = true;
    if (e.code === 'Space' && this.phase === 'playing') {
      e.preventDefault();
    }
    if (e.code === 'KeyM') {
      this.toggleMute();
      return;
    }
    if (e.code === 'KeyP') {
      if (this.phase === 'playing') this.pauseGame();
      else if (this.phase === 'paused') this.resumeGame();
      return;
    }
    if (e.code === 'Escape' && this.phase === 'playing' && !this.pointerLocked) {
      this.pauseGame();
      return;
    }
    if (this.phase !== 'playing') return;

    if (e.code === 'KeyR') this.startReload();
    if (e.code === 'Digit1') this.selectWeapon('pistol');
    if (e.code === 'Digit2') this.selectWeapon('smg');
    if (e.code === 'Digit3') this.selectWeapon('shotgun');
    if (e.code === 'KeyQ') this.isAds = !this.isAds;
    if (e.code === 'KeyF') {
      this.sound.unlock();
      this.firing = true;
      this.triggerPressed = true;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys[e.code] = false;
    if (e.code === 'KeyF') this.firing = false;
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();

    if (e.button === 2) {
      this.isAds = true;
      return;
    }
    if (e.button === 0) {
      if (!this.pointerLocked) {
        this.requestPointerLockSafe();
        this.dragAiming = true;
        this.dragMoved = false;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
      this.firing = true;
      this.triggerPressed = true;
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 2) {
      this.isAds = false;
      return;
    }
    if (e.button === 0) {
      this.firing = false;
      this.dragAiming = false;
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.phase !== 'playing') return;
    const sens = 0.0022 * this.sensitivity * (this.isAds ? 0.58 : 1.0);
    if (this.pointerLocked) {
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.42, 1.42);
    } else if (this.dragAiming) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      if (Math.abs(dx) + Math.abs(dy) > 2) this.dragMoved = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.yaw -= dx * sens * 1.3;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens * 1.3, -1.42, 1.42);
      if (this.dragMoved) this.firing = false;
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (this.phase !== 'playing') return;
    const idx = WEAPON_ORDER.indexOf(this.pendingWeapon ?? this.activeWeapon);
    const nextIdx = (idx + (e.deltaY > 0 ? 1 : -1) + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    this.selectWeapon(WEAPON_ORDER[nextIdx]);
  }

  private handlePointerLockChange(): void {
    const locked = document.pointerLockElement === this.renderer?.domElement;
    this.pointerLocked = locked;
    if (!locked && this.phase === 'playing') {
      this.firing = false;
    }
    this.emitSnapshot();
  }

  private handleResize(): void {
    if (!this.renderer || !this.camera) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timeoutId);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
    window.removeEventListener('mouseup', this.boundMouseUp);
    window.removeEventListener('mousemove', this.boundMouseMove);

    if (this.renderer?.domElement) {
      this.renderer.domElement.removeEventListener('mousedown', this.boundMouseDown);
      this.renderer.domElement.removeEventListener('wheel', this.boundWheel);
      this.renderer.domElement.removeEventListener('contextmenu', this.boundContextMenu);
      this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);
    }

    this.sound.dispose();
    this.weaponDispose?.();
    this.textures?.dispose();
    this.bloodGeo.dispose();
    this.sparkGeo.dispose();
    this.shellGeo.dispose();
    this.smokeGeo.dispose();
    this.ringGeo.dispose();
    this.bloodMat.dispose();
    this.headBloodMat.dispose();
    this.sparkMat.dispose();
    this.shellMat.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement?.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
