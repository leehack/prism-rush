import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AudioEngine } from './audio.js';

const LANE_POSITIONS = [-3, 0, 3];
const PLAYER_Z = 2;
const SEGMENT_DEPTH = 8;
const TRACK_SEGMENTS = 26;
const START_SPEED = 16;
const MAX_SPEED = 35;

const DANGER_COLORS = [0xff4d5c, 0xff7a43, 0xff2f6f, 0xff334a];
const CRYSTAL_COLORS = [0x5ef5ff, 0x7bffd7, 0x77d7ff];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const randRange = (min, max) => min + Math.random() * (max - min);
const pick = (items) => items[Math.floor(Math.random() * items.length)];

const formatScore = (value) => Math.floor(value).toLocaleString('en-US');

class BurstParticles {
  constructor(scene, maxParticles = 1000) {
    this.maxParticles = maxParticles;
    this.positions = new Float32Array(maxParticles * 3);
    this.colors = new Float32Array(maxParticles * 3);
    this.velocities = new Float32Array(maxParticles * 3);
    this.lifes = new Float32Array(maxParticles);
    this.maxLifes = new Float32Array(maxParticles);
    this.cursor = 0;

    for (let index = 0; index < maxParticles; index += 1) {
      this.positions[index * 3 + 1] = -9999;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    this.material = new THREE.PointsMaterial({
      size: 0.18,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexColors: true,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  spawnBurst(position, color, count = 20, speed = 6.5) {
    const baseColor = new THREE.Color(color);

    for (let index = 0; index < count; index += 1) {
      const slot = this.cursor;
      this.cursor = (this.cursor + 1) % this.maxParticles;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const spread = 0.2 + Math.random() * 0.8;

      const vx = Math.sin(phi) * Math.cos(theta) * speed * spread;
      const vy = (Math.cos(phi) * 0.55 + 0.45) * speed * spread;
      const vz = Math.sin(phi) * Math.sin(theta) * speed * spread;

      this.positions[slot * 3] = position.x;
      this.positions[slot * 3 + 1] = position.y;
      this.positions[slot * 3 + 2] = position.z;

      this.velocities[slot * 3] = vx;
      this.velocities[slot * 3 + 1] = vy;
      this.velocities[slot * 3 + 2] = vz;

      const tint = 0.7 + Math.random() * 0.5;
      this.colors[slot * 3] = clamp(baseColor.r * tint, 0, 1);
      this.colors[slot * 3 + 1] = clamp(baseColor.g * tint, 0, 1);
      this.colors[slot * 3 + 2] = clamp(baseColor.b * tint, 0, 1);

      this.maxLifes[slot] = 0.3 + Math.random() * 0.45;
      this.lifes[slot] = this.maxLifes[slot];
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
  }

  update(delta) {
    let hasUpdates = false;

    for (let index = 0; index < this.maxParticles; index += 1) {
      if (this.lifes[index] <= 0) {
        continue;
      }

      hasUpdates = true;
      this.lifes[index] -= delta;

      if (this.lifes[index] <= 0) {
        this.positions[index * 3 + 1] = -9999;
        continue;
      }

      this.positions[index * 3] += this.velocities[index * 3] * delta;
      this.positions[index * 3 + 1] += this.velocities[index * 3 + 1] * delta;
      this.positions[index * 3 + 2] += this.velocities[index * 3 + 2] * delta;

      this.velocities[index * 3] *= 0.97;
      this.velocities[index * 3 + 2] *= 0.97;
      this.velocities[index * 3 + 1] -= 7.5 * delta;

      const lifeRatio = this.lifes[index] / this.maxLifes[index];
      this.colors[index * 3] *= 0.985 + lifeRatio * 0.01;
      this.colors[index * 3 + 1] *= 0.985 + lifeRatio * 0.01;
      this.colors[index * 3 + 2] *= 0.985 + lifeRatio * 0.01;
    }

    if (hasUpdates) {
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.color.needsUpdate = true;
    }
  }
}

class PlayerTrail {
  constructor(scene, pointCount = 24) {
    this.pointCount = pointCount;
    this.points = Array.from({ length: pointCount }, () => new THREE.Vector3(0, 0.8, PLAYER_Z - 0.5));
    this.positions = new Float32Array(pointCount * 3);
    this.tempColor = new THREE.Color();

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));

    this.material = new THREE.LineBasicMaterial({
      color: 0x66f4ff,
      transparent: true,
      opacity: 0.75,
    });

    this.line = new THREE.Line(this.geometry, this.material);
    scene.add(this.line);
  }

  update(position, elapsed) {
    for (let index = this.pointCount - 1; index > 0; index -= 1) {
      this.points[index].copy(this.points[index - 1]);
    }

    this.points[0].copy(position);

    for (let index = 0; index < this.pointCount; index += 1) {
      this.positions[index * 3] = this.points[index].x;
      this.positions[index * 3 + 1] = this.points[index].y;
      this.positions[index * 3 + 2] = this.points[index].z;
    }

    this.geometry.attributes.position.needsUpdate = true;

    const hueShift = 0.5 + Math.sin(elapsed * 1.7) * 0.2;
    this.tempColor.setHSL(hueShift, 0.9, 0.6);
    this.material.color.copy(this.tempColor);
    this.material.opacity = 0.38 + Math.sin(elapsed * 5.8) * 0.14;
  }
}

export class PrismRushGame {
  constructor({ canvas, ui }) {
    this.canvas = canvas;
    this.ui = ui;
    this.audio = new AudioEngine();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x08021a);
    this.scene.fog = new THREE.Fog(0x08021a, 28, 150);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 320);
    this.camera.position.set(0, 4.6, 10.8);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.86;

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.5,
      0.45,
      0.26,
    );
    this.composer.addPass(this.bloomPass);

    this.clock = new THREE.Clock();
    this.elapsed = 0;

    this.state = 'menu';
    this.speed = START_SPEED;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.multiplier = 1;
    this.spawnTimer = 0;
    this.boostTimer = 0;
    this.flash = 0;
    this.shake = 0;

    this.bestScore = this.loadBestScore();
    this.targetLane = 1;
    this.playerX = LANE_POSITIONS[this.targetLane];
    this.dragging = false;
    this.pointerStartX = 0;
    this.dragThreshold = 36;
    this.difficulty = 0;
    this.flowLane = 1;
    this.flowLaneCooldown = 0;

    this.playerTarget = new THREE.Vector3();
    this.trailAnchor = new THREE.Vector3();
    this.cameraTargetPos = new THREE.Vector3();
    this.cameraLookTarget = new THREE.Vector3();

    this.obstacles = [];
    this.collectibles = [];
    this.rings = [];
    this.trackSegments = [];

    this.setupLights();
    this.setupSky();
    this.setupTrack();
    this.setupPlayer();
    this.setupAssets();

    this.particles = new BurstParticles(this.scene, 1200);
    this.trail = new PlayerTrail(this.scene, 26);

    this.updateBestUi();
    this.showOverlay('start');
    this.bindEvents();
    this.onResize();

    this.animate();
  }

  setupLights() {
    const hemi = new THREE.HemisphereLight(0x4a8ad9, 0x110022, 0.52);
    this.scene.add(hemi);

    this.mainLight = new THREE.DirectionalLight(0xfff1d4, 0.92);
    this.mainLight.position.set(7, 14, 6);
    this.scene.add(this.mainLight);

    this.leftLight = new THREE.PointLight(0x2ec5ff, 1.35, 65, 2);
    this.leftLight.position.set(-9, 2.8, -18);
    this.scene.add(this.leftLight);

    this.rightLight = new THREE.PointLight(0xff548f, 1.35, 65, 2);
    this.rightLight.position.set(9, 2.8, -18);
    this.scene.add(this.rightLight);
  }

  setupSky() {
    const skyGeometry = new THREE.SphereGeometry(190, 36, 36);
    const skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vPos;

        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vPos = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vPos;

        vec3 palette(float t) {
          vec3 a = vec3(0.08, 0.04, 0.18);
          vec3 b = vec3(0.15, 0.18, 0.42);
          vec3 c = vec3(0.55, 0.18, 0.42);
          vec3 d = vec3(0.08, 0.74, 0.82);
          return a + b * cos(6.28318 * (c * t + d));
        }

        void main() {
          vec3 dir = normalize(vPos);
          float horizon = pow(1.0 - abs(dir.y), 2.0);
          float wave = sin((dir.x * 3.0 + dir.z * 2.5) * 2.8 + uTime * 0.28) * 0.5 + 0.5;
          float aurora = sin((dir.z * 4.0 - dir.x * 3.0) * 1.9 - uTime * 0.22) * 0.5 + 0.5;
          float blend = clamp(0.22 + horizon * 0.55 + wave * 0.12 + aurora * 0.11, 0.0, 1.0);
          vec3 color = palette(blend + uTime * 0.012);
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });

    this.sky = new THREE.Mesh(skyGeometry, skyMaterial);
    this.scene.add(this.sky);

    const starCount = 1200;
    const starGeometry = new THREE.BufferGeometry();
    const positions = new Float32Array(starCount * 3);

    for (let index = 0; index < starCount; index += 1) {
      const radius = randRange(35, 155);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;

      positions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[index * 3 + 1] = radius * Math.cos(phi);
      positions[index * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }

    starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const starMaterial = new THREE.PointsMaterial({
      size: 0.28,
      color: 0x8df2ff,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.stars = new THREE.Points(starGeometry, starMaterial);
    this.scene.add(this.stars);
  }

  setupTrack() {
    const trackGeometry = new THREE.BoxGeometry(11.5, 0.34, SEGMENT_DEPTH);
    const markerGeometry = new THREE.BoxGeometry(0.35, 0.05, 2.5);
    const railGeometry = new THREE.BoxGeometry(0.2, 0.16, SEGMENT_DEPTH * 0.92);

    for (let index = 0; index < TRACK_SEGMENTS; index += 1) {
      const hue = (index / TRACK_SEGMENTS) * 0.9;

      const segmentMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(hue, 0.66, 0.19),
        emissive: new THREE.Color().setHSL((hue + 0.04) % 1, 0.78, 0.15),
        emissiveIntensity: 0.3,
        roughness: 0.45,
        metalness: 0.12,
      });

      const segment = new THREE.Mesh(trackGeometry, segmentMaterial);
      segment.position.set(0, -1.35, -index * SEGMENT_DEPTH);
      segment.userData.hue = hue;

      const markerMaterials = [];
      for (const laneX of LANE_POSITIONS) {
        const markerMaterial = new THREE.MeshStandardMaterial({
          color: 0x7fd9ff,
          emissive: 0x37a8ff,
          emissiveIntensity: 0.52,
          roughness: 0.25,
          metalness: 0.1,
        });

        markerMaterials.push(markerMaterial);

        const marker = new THREE.Mesh(markerGeometry, markerMaterial);
        marker.position.set(laneX, 0.22, 0);
        segment.add(marker);
      }

      const leftRailMaterial = new THREE.MeshStandardMaterial({
        color: 0x27307f,
        emissive: 0x2f5cc8,
        emissiveIntensity: 0.34,
      });
      const rightRailMaterial = new THREE.MeshStandardMaterial({
        color: 0x4a256e,
        emissive: 0xc5367b,
        emissiveIntensity: 0.34,
      });

      const leftRail = new THREE.Mesh(railGeometry, leftRailMaterial);
      leftRail.position.set(-5.7, 0.45, 0);
      segment.add(leftRail);

      const rightRail = new THREE.Mesh(railGeometry, rightRailMaterial);
      rightRail.position.set(5.7, 0.45, 0);
      segment.add(rightRail);

      segment.userData.markerMaterials = markerMaterials;
      segment.userData.railMaterials = [leftRailMaterial, rightRailMaterial];

      this.scene.add(segment);
      this.trackSegments.push(segment);
    }
  }

  setupPlayer() {
    this.player = new THREE.Group();
    this.player.position.set(0, 0.9, PLAYER_Z);

    const bodyMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x7ff3ff,
      emissive: 0x5de7ff,
      emissiveIntensity: 0.46,
      roughness: 0.18,
      metalness: 0.35,
      clearcoat: 1,
      clearcoatRoughness: 0.2,
    });

    this.playerBody = new THREE.Mesh(new THREE.OctahedronGeometry(0.86, 1), bodyMaterial);
    this.player.add(this.playerBody);

    this.playerShell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.22, 0),
      new THREE.MeshBasicMaterial({
        color: 0xff6ccc,
        wireframe: true,
        transparent: true,
        opacity: 0.45,
      }),
    );
    this.player.add(this.playerShell);

    this.playerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.05, 0.08, 12, 54),
      new THREE.MeshStandardMaterial({
        color: 0x7cf8ff,
        emissive: 0x4ef6ff,
        emissiveIntensity: 0.6,
        roughness: 0.2,
        metalness: 0.2,
      }),
    );
    this.playerRing.rotation.x = Math.PI / 2;
    this.player.add(this.playerRing);

    this.playerLight = new THREE.PointLight(0x62efff, 1.55, 22, 2);
    this.playerLight.position.set(0, 0.3, -0.7);
    this.player.add(this.playerLight);

    this.scene.add(this.player);
  }

  setupAssets() {
    this.obstacleGeometries = [
      new THREE.ConeGeometry(1, 2.05, 7),
      new THREE.TetrahedronGeometry(1.08),
      new THREE.OctahedronGeometry(1.03, 0),
      new THREE.DodecahedronGeometry(0.92, 0),
    ];

    this.obstacleMaterials = DANGER_COLORS.map((color) => {
      const c = new THREE.Color(color);
      return new THREE.MeshStandardMaterial({
        color: c,
        emissive: c.clone().multiplyScalar(0.34),
        emissiveIntensity: 0.45,
        roughness: 0.42,
        metalness: 0.28,
      });
    });

    this.obstacleOutlineMaterial = new THREE.MeshBasicMaterial({
      color: 0xff8f96,
      wireframe: true,
      transparent: true,
      opacity: 0.26,
    });

    this.warningRingGeometry = new THREE.TorusGeometry(0.96, 0.06, 8, 24);
    this.warningRingMaterial = new THREE.MeshBasicMaterial({
      color: 0xff646d,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.crystalGeometry = new THREE.IcosahedronGeometry(0.48, 0);
    this.crystalMaterials = CRYSTAL_COLORS.map((color) => {
      const c = new THREE.Color(color);
      return new THREE.MeshStandardMaterial({
        color: c,
        emissive: c.clone().multiplyScalar(0.55),
        emissiveIntensity: 0.62,
        roughness: 0.14,
        metalness: 0.08,
      });
    });

    this.crystalHaloGeometry = new THREE.RingGeometry(0.42, 0.64, 32);
    this.crystalHaloMaterial = new THREE.MeshBasicMaterial({
      color: 0x73f8ff,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.crystalBeaconGeometry = new THREE.CylinderGeometry(0.05, 0.1, 1.5, 10, 1, true);
    this.crystalBeaconMaterial = new THREE.MeshBasicMaterial({
      color: 0x73f8ff,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.ringGeometry = new THREE.TorusGeometry(1.06, 0.18, 12, 40);
    this.ringMaterials = [0x5ef8ff, 0xff5bb4].map((color) => {
      const c = new THREE.Color(color);
      return new THREE.MeshStandardMaterial({
        color: c,
        emissive: c.clone().multiplyScalar(0.55),
        emissiveIntensity: 0.62,
        roughness: 0.16,
        metalness: 0.2,
      });
    });
  }

  bindEvents() {
    this.onResizeHandler = () => this.onResize();
    window.addEventListener('resize', this.onResizeHandler);

    this.onKeyDownHandler = (event) => {
      if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
        this.moveLane(-1);
      }

      if (event.code === 'ArrowRight' || event.code === 'KeyD') {
        this.moveLane(1);
      }

      if (event.code === 'Space' || event.code === 'Enter') {
        if (this.state !== 'running') {
          this.startRun();
        }
      }
    };
    window.addEventListener('keydown', this.onKeyDownHandler);

    this.onPointerDownHandler = (event) => {
      if (this.state !== 'running') {
        return;
      }
      this.dragging = true;
      this.pointerStartX = event.clientX;
    };

    this.onPointerMoveHandler = (event) => {
      if (!this.dragging || this.state !== 'running') {
        return;
      }

      const deltaX = event.clientX - this.pointerStartX;
      if (Math.abs(deltaX) < this.dragThreshold) {
        return;
      }

      this.moveLane(deltaX > 0 ? 1 : -1);
      this.pointerStartX = event.clientX;
      event.preventDefault();
    };

    this.onPointerUpHandler = () => {
      this.dragging = false;
    };

    window.addEventListener('pointerdown', this.onPointerDownHandler);
    window.addEventListener('pointermove', this.onPointerMoveHandler, { passive: false });
    window.addEventListener('pointerup', this.onPointerUpHandler);
    window.addEventListener('pointercancel', this.onPointerUpHandler);

    this.ui.startButton.addEventListener('click', () => {
      this.startRun();
    });

    this.ui.restartButton.addEventListener('click', () => {
      this.startRun();
    });
  }

  onResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  }

  showOverlay(type) {
    this.ui.startScreen.classList.toggle('visible', type === 'start');
    this.ui.gameOver.classList.toggle('visible', type === 'gameover');
    this.ui.gameOver.setAttribute('aria-hidden', type !== 'gameover');
  }

  clearDynamicObjects() {
    for (const obstacle of this.obstacles) {
      this.scene.remove(obstacle);
    }
    for (const collectible of this.collectibles) {
      this.scene.remove(collectible);
    }
    for (const ring of this.rings) {
      this.scene.remove(ring);
    }

    this.obstacles.length = 0;
    this.collectibles.length = 0;
    this.rings.length = 0;
  }

  startRun() {
    this.state = 'running';
    this.showOverlay(null);

    this.elapsed = 0;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.multiplier = 1;
    this.spawnTimer = 0;
    this.boostTimer = 0;
    this.speed = START_SPEED;
    this.flash = 0;
    this.difficulty = 0;

    this.targetLane = 1;
    this.playerX = LANE_POSITIONS[this.targetLane];
    this.player.position.set(this.playerX, 0.9, PLAYER_Z);
    this.flowLane = 1;
    this.flowLaneCooldown = 0;

    this.clearDynamicObjects();

    for (let index = 0; index < 11; index += 1) {
      this.spawnChunk(-64 - index * 10);
    }

    this.ui.comboBadge.textContent = 'Flow x1.0';
    this.ui.comboBadge.classList.remove('pop');

    this.updateHud();

    this.audio.startMusic();
    this.audio.playStart();
    this.audio.setIntensity(0.25);
  }

  endRun() {
    if (this.state !== 'running') {
      return;
    }

    this.state = 'gameover';
    this.showOverlay('gameover');
    this.audio.playCrash();
    this.audio.setIntensity(0.15);

    this.shake = Math.max(this.shake, 0.5);
    this.flash = 0.42;

    if (this.score > this.bestScore) {
      this.bestScore = Math.floor(this.score);
      this.storeBestScore(this.bestScore);
      this.updateBestUi();
    }

    this.ui.gameOverCopy.textContent = `Final score ${formatScore(this.score)} - best ${formatScore(this.bestScore)}.`;
  }

  moveLane(direction) {
    if (this.state !== 'running') {
      return;
    }

    const nextLane = clamp(this.targetLane + direction, 0, LANE_POSITIONS.length - 1);
    if (nextLane === this.targetLane) {
      return;
    }

    this.targetLane = nextLane;
    this.shake = Math.max(this.shake, 0.07);
    this.audio.playLaneShift();
  }

  laneHasObject(objects, lane, z, spacing) {
    for (const object of objects) {
      if (object.userData.lane !== lane) {
        continue;
      }
      if (Math.abs(object.position.z - z) < spacing) {
        return true;
      }
    }
    return false;
  }

  canPlaceObstacle(lane, z) {
    const nearBand = 2.4;
    const blockedLanes = new Set([lane]);

    if (this.laneHasObject(this.obstacles, lane, z, 1.55)) {
      return false;
    }

    if (this.laneHasObject(this.collectibles, lane, z, 2.1)) {
      return false;
    }

    if (this.laneHasObject(this.rings, lane, z, 2.6)) {
      return false;
    }

    for (const obstacle of this.obstacles) {
      if (Math.abs(obstacle.position.z - z) > nearBand) {
        continue;
      }
      blockedLanes.add(obstacle.userData.lane);
      if (blockedLanes.size >= LANE_POSITIONS.length) {
        return false;
      }
    }

    return true;
  }

  canPlaceCollectible(lane, z) {
    if (this.laneHasObject(this.obstacles, lane, z, 2.2)) {
      return false;
    }

    if (this.laneHasObject(this.collectibles, lane, z, 1.2)) {
      return false;
    }

    if (this.laneHasObject(this.rings, lane, z, 1.8)) {
      return false;
    }

    return true;
  }

  canPlaceRing(lane, z) {
    if (this.laneHasObject(this.obstacles, lane, z, 2.8)) {
      return false;
    }

    if (this.laneHasObject(this.collectibles, lane, z, 2.2)) {
      return false;
    }

    if (this.laneHasObject(this.rings, lane, z, 3.2)) {
      return false;
    }

    return true;
  }

  spawnObstacle(lane, z) {
    if (!this.canPlaceObstacle(lane, z)) {
      return false;
    }

    const obstacle = new THREE.Group();
    const body = new THREE.Mesh(pick(this.obstacleGeometries), pick(this.obstacleMaterials));

    const scale = randRange(0.84, 1.12) * (1 + this.difficulty * 0.12);
    body.scale.setScalar(scale);

    const outline = new THREE.Mesh(body.geometry, this.obstacleOutlineMaterial);
    outline.scale.setScalar(1.14);
    body.add(outline);

    const warningRing = new THREE.Mesh(this.warningRingGeometry, this.warningRingMaterial);
    warningRing.rotation.x = Math.PI / 2;
    warningRing.position.y = -0.76;
    body.add(warningRing);

    obstacle.add(body);
    obstacle.position.set(LANE_POSITIONS[lane], randRange(0.1, 0.34), z);

    obstacle.userData = {
      lane,
      spinX: randRange(-2.4, 2.4),
      spinY: randRange(-2.4, 2.4),
      nearMissAwarded: false,
      pulseOffset: Math.random() * Math.PI * 2,
      body,
      warningRing,
    };

    this.obstacles.push(obstacle);
    this.scene.add(obstacle);
    return true;
  }

  spawnCollectible(lane, z) {
    if (!this.canPlaceCollectible(lane, z)) {
      return false;
    }

    const crystal = new THREE.Group();

    const core = new THREE.Mesh(this.crystalGeometry, pick(this.crystalMaterials));
    crystal.add(core);

    const halo = new THREE.Mesh(this.crystalHaloGeometry, this.crystalHaloMaterial);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = -0.08;
    crystal.add(halo);

    const beacon = new THREE.Mesh(this.crystalBeaconGeometry, this.crystalBeaconMaterial);
    beacon.position.y = 0.72;
    crystal.add(beacon);

    crystal.position.set(LANE_POSITIONS[lane], randRange(0.92, 1.2), z);
    crystal.userData = {
      lane,
      bobOffset: Math.random() * Math.PI * 2,
      pulseOffset: Math.random() * Math.PI * 2,
      core,
      halo,
      beacon,
    };

    this.collectibles.push(crystal);
    this.scene.add(crystal);
    return true;
  }

  spawnRing(lane, z) {
    if (!this.canPlaceRing(lane, z)) {
      return false;
    }

    const ring = new THREE.Mesh(this.ringGeometry, pick(this.ringMaterials));
    ring.position.set(LANE_POSITIONS[lane], 0.95, z);
    ring.rotation.x = Math.PI / 2;
    ring.userData = {
      lane,
      pulseOffset: Math.random() * Math.PI * 2,
    };
    this.rings.push(ring);
    this.scene.add(ring);
    return true;
  }

  spawnCollectibleWithFallback(lane, z) {
    if (this.spawnCollectible(lane, z)) {
      return true;
    }

    const offsets = [-0.8, 0.8, -1.4, 1.4];
    for (const offset of offsets) {
      if (this.spawnCollectible(lane, z + offset)) {
        return true;
      }
    }

    return false;
  }

  spawnCollectibleLine(lane, startZ, count, gap = 2.9) {
    for (let index = 0; index < count; index += 1) {
      this.spawnCollectibleWithFallback(lane, startZ - index * gap);
    }
  }

  chooseFlowLane() {
    if (this.flowLaneCooldown > 0) {
      this.flowLaneCooldown -= 1;
      return this.flowLane;
    }

    const shiftChance = 0.18 + this.difficulty * 0.5;
    if (Math.random() < shiftChance) {
      const options = [];
      if (this.flowLane > 0) {
        options.push(this.flowLane - 1);
      }
      if (this.flowLane < LANE_POSITIONS.length - 1) {
        options.push(this.flowLane + 1);
      }

      if (options.length > 0) {
        this.flowLane = pick(options);

        if (this.difficulty < 0.4) {
          this.flowLaneCooldown = 2;
        } else if (this.difficulty < 0.78) {
          this.flowLaneCooldown = 1;
        } else {
          this.flowLaneCooldown = Math.random() < 0.5 ? 1 : 0;
        }
      }
    }

    return this.flowLane;
  }

  spawnChunk(baseZ = -112) {
    const lanes = [0, 1, 2];
    const previousFlowLane = this.flowLane;
    const safeLane = this.chooseFlowLane();
    const laneChanged = safeLane !== previousFlowLane;
    const dangerLanes = lanes.filter((lane) => lane !== safeLane);
    const pattern = Math.random();
    const hardness = this.difficulty;
    const longLineCount = 4 - Math.floor(hardness * 2) + (Math.random() < 0.45 ? 1 : 0);
    const shortLineCount = 2 + (Math.random() < (0.7 - hardness * 0.35) ? 1 : 0);

    if (laneChanged) {
      const transitionBlockOptions = dangerLanes.filter((lane) => lane !== previousFlowLane);
      const transitionBlockLane = transitionBlockOptions.length > 0
        ? pick(transitionBlockOptions)
        : pick(dangerLanes);

      this.spawnObstacle(transitionBlockLane, baseZ + randRange(-1.1, 1.1));

      if (hardness > 0.45 && Math.random() < 0.45 + hardness * 0.25) {
        this.spawnObstacle(pick(dangerLanes), baseZ - (3.8 - hardness * 1.4) + randRange(-0.5, 0.5));
      }

      this.spawnCollectibleWithFallback(previousFlowLane, baseZ - (2.05 - hardness * 0.35));
      this.spawnCollectibleWithFallback(safeLane, baseZ - (3.9 - hardness * 1.1));
      this.spawnCollectibleLine(
        safeLane,
        baseZ - (6.6 - hardness * 1.3),
        Math.max(2, shortLineCount),
        2.55,
      );
    } else if (pattern < 0.35 + hardness * 0.18) {
      for (const lane of dangerLanes) {
        this.spawnObstacle(lane, baseZ + randRange(-1.1, 1.1));
      }

      if (hardness > 0.55 && Math.random() < 0.48) {
        this.spawnObstacle(pick(dangerLanes), baseZ - (3.9 - hardness * 1.2));
      }

      this.spawnCollectibleLine(safeLane, baseZ - 2.4, Math.max(2, shortLineCount), 2.6);
    } else if (pattern < 0.76) {
      this.spawnObstacle(dangerLanes[0], baseZ + randRange(-1.2, 1.2));
      this.spawnObstacle(dangerLanes[1], baseZ - (4.6 - hardness * 1.35) + randRange(-0.6, 0.6));

      if (hardness > 0.62 && Math.random() < 0.46) {
        this.spawnObstacle(pick(dangerLanes), baseZ - (7.2 - hardness * 1.7) + randRange(-0.4, 0.4));
      }

      this.spawnCollectibleLine(safeLane, baseZ - 1.9, Math.max(2, shortLineCount), 2.5);
    } else {
      this.spawnObstacle(pick(dangerLanes), baseZ + randRange(-1.4, 1.4));

      if (hardness > 0.5 && Math.random() < 0.42) {
        this.spawnObstacle(pick(dangerLanes), baseZ - (3.7 - hardness * 1.1));
      }

      this.spawnCollectibleLine(safeLane, baseZ - 1.3, Math.max(3, longLineCount), 2.48);
      if (Math.random() < 0.35 - hardness * 0.12) {
        this.spawnCollectibleWithFallback(safeLane, baseZ - 8.9);
      }
    }

    const ringChance = 0.3 - hardness * 0.12;
    if (Math.random() < ringChance) {
      this.spawnRing(safeLane, baseZ - 8.6);
    }
  }

  addCombo(amount, scoreBonus, label, color) {
    this.combo += amount;
    this.comboTimer = 2.2;
    this.multiplier = clamp(1 + Math.floor(this.combo / 4) * 0.25, 1, 5);
    this.score += scoreBonus * this.multiplier;

    this.ui.comboBadge.textContent = `${label} x${this.multiplier.toFixed(2)}`;
    this.ui.comboBadge.style.setProperty('--badge', color);
    this.ui.comboBadge.classList.remove('pop');
    void this.ui.comboBadge.offsetWidth;
    this.ui.comboBadge.classList.add('pop');
  }

  collectCrystal(crystal, index) {
    const position = crystal.position.clone();
    const color = crystal.userData.core.material.color;

    this.scene.remove(crystal);
    this.collectibles.splice(index, 1);

    this.addCombo(1, 26, 'Crystal', '#6cf7ff');
    this.particles.spawnBurst(position, color, 24, 7.2);
    this.flash = Math.min(0.7, this.flash + 0.1);
    this.shake = Math.max(this.shake, 0.11);
    this.audio.playCollect();
  }

  collectRing(ring, index) {
    const position = ring.position.clone();
    const color = ring.material.color;

    this.scene.remove(ring);
    this.rings.splice(index, 1);

    this.addCombo(4, 92, 'Hyper Gate', '#ff6fc6');
    this.boostTimer = Math.max(this.boostTimer, 2.3);
    this.particles.spawnBurst(position, color, 40, 9.4);
    this.flash = Math.min(0.9, this.flash + 0.2);
    this.shake = Math.max(this.shake, 0.22);
    this.audio.playNearMiss();
  }

  registerNearMiss(obstacle) {
    obstacle.userData.nearMissAwarded = true;
    const color = obstacle.userData.body.material.color;
    this.addCombo(2, 45, 'Near Miss', '#ffad4e');
    this.particles.spawnBurst(obstacle.position, color, 18, 5.9);
    this.flash = Math.min(0.8, this.flash + 0.08);
    this.shake = Math.max(this.shake, 0.14);
    this.audio.playNearMiss();
  }

  updateTrack(delta, travelSpeed) {
    const loopDistance = TRACK_SEGMENTS * SEGMENT_DEPTH;

    for (const segment of this.trackSegments) {
      segment.position.z += travelSpeed * delta;
      if (segment.position.z > SEGMENT_DEPTH) {
        segment.position.z -= loopDistance;
      }

      const localHue = (segment.userData.hue + this.elapsed * 0.05) % 1;
      segment.material.color.setHSL(localHue, 0.66, 0.18);
      segment.material.emissive.setHSL((localHue + 0.05) % 1, 0.78, 0.14 + Math.sin(this.elapsed * 2.7) * 0.03);

      const markerPulse = 0.45 + Math.sin(this.elapsed * 8 + segment.position.z * 0.14) * 0.12;
      for (const markerMaterial of segment.userData.markerMaterials) {
        markerMaterial.emissiveIntensity = markerPulse;
      }

      const railPulse = 0.28 + Math.sin(this.elapsed * 5 + segment.position.z * 0.1) * 0.08;
      segment.userData.railMaterials[0].emissiveIntensity = railPulse;
      segment.userData.railMaterials[1].emissiveIntensity = railPulse;
    }
  }

  updatePlayer(delta) {
    const targetX = LANE_POSITIONS[this.targetLane];
    this.playerX += (targetX - this.playerX) * Math.min(1, delta * 11.5);

    const bob = this.state === 'running' ? Math.sin(this.elapsed * 12) * 0.08 : Math.sin(this.elapsed * 4) * 0.05;
    this.player.position.set(this.playerX, 0.9 + bob, PLAYER_Z);

    this.playerBody.rotation.y += delta * (2 + this.speed * 0.03);
    this.playerBody.rotation.x += delta * 1.4;
    this.playerShell.rotation.y -= delta * 1.8;
    this.playerShell.rotation.z += delta * 1.5;
    this.playerRing.rotation.z += delta * 3.8;

    const playerHue = 0.53 + Math.sin(this.elapsed * 1.9) * 0.13;
    this.playerBody.material.emissive.setHSL(playerHue, 0.9, 0.36);
    this.playerRing.material.emissive.setHSL((playerHue + 0.2) % 1, 0.9, 0.34);
    this.playerShell.material.color.setHSL((playerHue + 0.35) % 1, 0.85, 0.7);

    this.playerLight.intensity = 1.2 + Math.sin(this.elapsed * 7.2) * 0.28 + this.multiplier * 0.11;
    this.playerLight.color.setHSL(playerHue, 0.9, 0.65);

    this.trailAnchor.set(this.player.position.x, this.player.position.y, PLAYER_Z - 0.65);
    this.trail.update(this.trailAnchor, this.elapsed);
  }

  updateCamera(delta) {
    const shakeAmount = this.shake;
    this.shake = Math.max(0, this.shake - delta * 2.8);

    this.cameraTargetPos.set(this.player.position.x * 0.28, 4.6, 10.8);
    this.camera.position.lerp(this.cameraTargetPos, 1 - Math.exp(-delta * 7));

    if (shakeAmount > 0) {
      this.camera.position.x += randRange(-shakeAmount, shakeAmount);
      this.camera.position.y += randRange(-shakeAmount, shakeAmount);
      this.camera.position.z += randRange(-shakeAmount, shakeAmount);
    }

    this.cameraLookTarget.set(this.player.position.x * 0.16, 0.8, -7.4);
    this.camera.lookAt(this.cameraLookTarget);
  }

  updateDynamicObjects(delta) {
    const speed = this.speed;

    for (let index = this.obstacles.length - 1; index >= 0; index -= 1) {
      const obstacle = this.obstacles[index];
      obstacle.position.z += speed * delta;
      obstacle.rotation.x += obstacle.userData.spinX * delta;
      obstacle.rotation.y += obstacle.userData.spinY * delta;

      const warningPulse = 0.92 + Math.sin(this.elapsed * 9 + obstacle.userData.pulseOffset) * 0.18;
      obstacle.userData.warningRing.scale.setScalar(warningPulse);

      const dz = Math.abs(obstacle.position.z - PLAYER_Z);
      const dx = Math.abs(obstacle.position.x - this.player.position.x);

      if (dz < 0.86 && dx < 0.92) {
        this.endRun();
        return;
      }

      if (!obstacle.userData.nearMissAwarded) {
        const passedPlayer = obstacle.position.z > PLAYER_Z + 0.15;
        if (passedPlayer && dx > 1.08 && dx < 3.35) {
          this.registerNearMiss(obstacle);
        }
      }

      if (obstacle.position.z > 22) {
        this.scene.remove(obstacle);
        this.obstacles.splice(index, 1);
      }
    }

    for (let index = this.collectibles.length - 1; index >= 0; index -= 1) {
      const crystal = this.collectibles[index];
      crystal.position.z += speed * delta;
      crystal.userData.core.rotation.y += delta * 3.6;
      crystal.userData.core.rotation.x += delta * 2.3;
      crystal.rotation.y += delta * 0.85;
      crystal.position.y += Math.sin(this.elapsed * 8 + crystal.userData.bobOffset) * 0.003;

      const crystalPulse = 0.9 + Math.sin(this.elapsed * 10 + crystal.userData.pulseOffset) * 0.15;
      crystal.userData.halo.scale.setScalar(crystalPulse);

      const dz = Math.abs(crystal.position.z - PLAYER_Z);
      const dx = Math.abs(crystal.position.x - this.player.position.x);
      if (dz < 0.9 && dx < 0.95) {
        this.collectCrystal(crystal, index);
        continue;
      }

      if (crystal.position.z > 22) {
        this.scene.remove(crystal);
        this.collectibles.splice(index, 1);
      }
    }

    for (let index = this.rings.length - 1; index >= 0; index -= 1) {
      const ring = this.rings[index];
      ring.position.z += speed * delta;
      ring.rotation.y += delta * 2.8;
      ring.rotation.z += delta * 0.9;

      const pulse = 0.92 + Math.sin(this.elapsed * 8 + ring.userData.pulseOffset) * 0.1;
      ring.scale.setScalar(pulse);

      const dz = Math.abs(ring.position.z - PLAYER_Z);
      const dx = Math.abs(ring.position.x - this.player.position.x);

      if (dz < 1.05 && dx < 1.08) {
        this.collectRing(ring, index);
        continue;
      }

      if (ring.position.z > 22) {
        this.scene.remove(ring);
        this.rings.splice(index, 1);
      }
    }
  }

  updateGameplay(delta) {
    this.elapsed += delta;

    if (this.comboTimer > 0) {
      this.comboTimer -= delta;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.multiplier = 1;
        this.ui.comboBadge.textContent = 'Flow x1.0';
      }
    }

    if (this.boostTimer > 0) {
      this.boostTimer -= delta;
    }

    const timePressure = clamp((this.elapsed - 6) / 95, 0, 1);
    const scorePressure = clamp(this.score / 18000, 0, 1);
    this.difficulty = clamp(timePressure * 0.7 + scorePressure * 0.3, 0, 1);

    const baseSpeed = START_SPEED + 6.8 * timePressure + 5.7 * this.difficulty;
    const comboSpeed = Math.min(7.2, this.combo * (0.12 + this.difficulty * 0.05));
    const boostSpeed = this.boostTimer > 0 ? 5.6 + this.difficulty * 1.4 : 0;
    this.speed = clamp(baseSpeed + comboSpeed + boostSpeed, START_SPEED, MAX_SPEED);

    const spawnInterval = clamp(0.72 - this.speed * 0.011 - this.difficulty * 0.17, 0.24, 0.66);
    this.spawnTimer += delta;
    while (this.spawnTimer > spawnInterval) {
      this.spawnTimer -= spawnInterval;
      this.spawnChunk(-112);
    }

    this.score += delta * (this.speed * 5.2) * this.multiplier;

    const intensity = clamp(
      0.24 + (this.speed - START_SPEED) / (MAX_SPEED - START_SPEED) * 0.46 + this.multiplier * 0.08 + this.difficulty * 0.08,
      0.2,
      1,
    );
    this.audio.setIntensity(intensity);

    this.updateDynamicObjects(delta);
  }

  updateWorld(delta) {
    const travelSpeed = this.state === 'running' ? this.speed : 7.2;
    this.updateTrack(delta, travelSpeed);

    this.updatePlayer(delta);
    this.updateCamera(delta);

    this.flash = Math.max(0, this.flash - delta * 1.9);
    this.renderer.toneMappingExposure = 0.82 + this.flash * 0.2;
    this.bloomPass.strength = 0.42 + this.flash * 0.42 + this.multiplier * 0.05;

    this.leftLight.position.z = -18 + Math.sin(this.elapsed * 1.8) * 6;
    this.rightLight.position.z = -17 + Math.cos(this.elapsed * 1.6) * 6;
    this.leftLight.intensity = 1.1 + Math.sin(this.elapsed * 6.2) * 0.2;
    this.rightLight.intensity = 1.1 + Math.cos(this.elapsed * 5.8) * 0.2;

    this.stars.rotation.y += delta * 0.01;
    this.sky.material.uniforms.uTime.value = this.elapsed;
    this.particles.update(delta);
  }

  updateHud() {
    this.ui.scoreValue.textContent = formatScore(this.score);
    this.ui.comboValue.textContent = `x${this.multiplier.toFixed(2)}`;
    this.ui.speedValue.textContent = this.speed.toFixed(1);
  }

  updateBestUi() {
    this.ui.bestValue.textContent = formatScore(this.bestScore);
  }

  loadBestScore() {
    try {
      return Number(window.localStorage.getItem('prism-rush-best') || 0);
    } catch {
      return 0;
    }
  }

  storeBestScore(value) {
    try {
      window.localStorage.setItem('prism-rush-best', String(Math.floor(value)));
    } catch {
      // Ignore storage errors.
    }
  }

  animate = () => {
    requestAnimationFrame(this.animate);

    const delta = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += this.state === 'running' ? 0 : delta * 0.75;

    if (this.state === 'running') {
      this.updateGameplay(delta);
    }

    if (this.state === 'gameover') {
      this.speed = Math.max(5, this.speed - delta * 20);
    }

    this.updateWorld(delta);
    this.updateHud();
    this.composer.render();
  };
}
