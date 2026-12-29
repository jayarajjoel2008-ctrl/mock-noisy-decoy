'use strict';

// Logical canvas dimensions (16:9). Exact 32x18 grid at 40px per tile.
const GAME_CONFIG = {
  width: 1280,
  height: 720,
  tileSize: 40,
  cols: 32,
  rows: 18,
  maxDelta: 0.05,
  maxDpr: 2,
};

const PLAYER_CONFIG = {
  spawnTileX: 3.5,
  spawnTileY: 14.5,
  radius: 13,
  walkSpeed: 185,
  sneakSpeed: 105,
  turnSpeed: 16,
  response: 22,
};

const GUARD_CONFIG = {
  radius: 14,
  turnSpeed: 6.5,
  alertTurnDuration: 0.28,
  investigateSpeed: 96,
  inspectDuration: 2.8,
  hearingRadius: 56, // ~1.4m base noise detection radius around each guard
  coneRange: 175,
  coneHalfAngle: 0.45, // ~26 degrees each side (~52° FOV)
  coneRays: 28,
  sightCatchTime: 0.65, // Seconds exposed in flashlight cone before checkpoint reset
  sightDrainRate: 1.4,
};

const NOISE_CONFIG = {
  hiddenMultiplier: 0.5,
  footstepRadiusByTier: {
    low: { sneak: 16, walk: 34 },    // Carpet footsteps stay quiet
    medium: { sneak: 28, walk: 74 }, // Standard tile/concrete footsteps
    high: { sneak: 68, walk: 136 },  // Metal grate footsteps carry loudly
  },
  priorityBySource: {
    footstep: 1,
    bounce: 2,
    pulse: 3,
    decoy: 3,
  },
};

const DECOY_CONFIG = {
  maxCharges: 3,
  rechargeTime: 5.0,
  throwCooldown: 0.45,
  maxThrowRange: 360,
  minThrowRange: 32,
  defaultKeyDist: 160,
  throwSpeed: 480,
  startHeight: 12,
  minArcLift: 16,
  maxArcLift: 64,
  minFlightTime: 0.18,
  maxFlightTime: 0.72,
  chargeSpeed: 280,
  simStep: 1 / 120,
  trailLength: 16,
  radius: 5,
  restitution: 0.48,
  hopVelocity: 92,
  hopGravity: 940,
  activeDuration: 2.6,
  pulseCount: 3,
  pulseInterval: 0.52,
  wallBounceNoise: 55,
  // Paired with guard.hearingRadius (56px) for exact circle-overlap detection.
  noiseRadiusByTier: {
    low: 105,    // Carpet base
    medium: 175, // Standard base
    high: 255,   // Metal grate base
  },
};

// Selectable decoy noise strengths (cycle with Q or mouse wheel).
const NOISE_STRENGTHS = [
  {
    id: 'whisper',
    label: 'WHISPER',
    shortLabel: 'SHORT',
    cost: 1,
    maxThrowRange: 140, // 3.5m precision short lure
    defaultKeyDist: 108,
    radiusMultiplier: 0.55,
    colorHex: '#7dd3fc',
    colorRgb: '125, 211, 252',
    landLabel: 'WHISPER',
  },
  {
    id: 'chime',
    label: 'CHIME',
    shortLabel: 'MED',
    cost: 1,
    maxThrowRange: 260, // 6.5m balanced corner throw
    defaultKeyDist: 180,
    radiusMultiplier: 1.0,
    colorHex: '#fbbf24',
    colorRgb: '251, 191, 36',
    landLabel: null, // Uses floor acoustic label (SOFT THUD / CLANG / LOUD CLANG)
  },
  {
    id: 'claxon',
    label: 'CLAXON',
    shortLabel: 'LONG',
    cost: 2,
    maxThrowRange: 360, // 9.0m long-distance multi-guard pull
    defaultKeyDist: 280,
    radiusMultiplier: 1.55,
    colorHex: '#fb7185',
    colorRgb: '251, 113, 133',
    landLabel: 'CLAXON BLAST!',
  },
];

const FLOOR_TYPES = {
  carpet: {
    label: 'Carpet (Quiet)',
    base: '#20293d',
    alt: '#242e45',
    seam: 'rgba(148, 163, 184, 0.05)',
    noise: 'low',
  },
  concrete: {
    label: 'Concrete (Standard)',
    base: '#1b2432',
    alt: '#1f2938',
    seam: 'rgba(148, 163, 184, 0.08)',
    noise: 'medium',
  },
  corridor: {
    label: 'Hallway Tile (Standard)',
    base: '#1d2736',
    alt: '#212c3d',
    seam: 'rgba(148, 163, 184, 0.07)',
    noise: 'medium',
  },
  slate: {
    label: 'Atrium Slate (Standard)',
    base: '#222d3e',
    alt: '#1e2838',
    seam: 'rgba(148, 163, 184, 0.08)',
    noise: 'medium',
  },
  grate: {
    label: 'Metal Grate (Loud)',
    base: '#17202d',
    alt: '#1a2433',
    seam: 'rgba(245, 158, 11, 0.08)',
    noise: 'high',
  },
  server: {
    label: 'Raised Server Floor',
    base: '#182332',
    alt: '#1b2738',
    seam: 'rgba(56, 189, 248, 0.08)',
    noise: 'medium',
  },
  vault: {
    label: 'Vault Floor (High Security)',
    base: '#1a212e',
    alt: '#1f2636',
    seam: 'rgba(245, 158, 11, 0.09)',
    noise: 'medium',
  },
  utility: {
    label: 'Utility Concrete',
    base: '#192230',
    alt: '#1c2636',
    seam: 'rgba(148, 163, 184, 0.07)',
    noise: 'medium',
  },
};

// Stage 01: Beginner Training Facility
// Beat 1 (West): Pressure-free throwing practice & target gate
// Beat 2 (Center): Moving blockers on visible floor rail tracks
// Beat 3 (East): Tighter opposing shutters, grate choke & timing-synced guards
const LEVEL_TRAINING = {
  id: 'stage-01',
  title: 'STAGE 01  //  TRAINING FACILITY',
  spawn: { tx: 2.5, ty: 13.5, angle: 0 },
  vaultDecor: false,
  exitZone: { x: 29, y: 8, w: 2, h: 2, label: 'EXIT' },
  checkpoints: [
    { minTileX: 1, tx: 2.5, ty: 13.5, label: '01: Throw Range' },
    { minTileX: 10.5, tx: 11.5, ty: 8.5, label: '02: Moving Blockers' },
    { minTileX: 21.5, tx: 22.5, ty: 8.5, label: '03: Timing Gauntlet' },
  ],
  floors: [
    { x: 1, y: 1, w: 9, h: 16, type: 'carpet', zone: '01: Throw Range' },
    { x: 10, y: 1, w: 11, h: 16, type: 'slate', zone: '02: Moving Blockers' },
    { x: 21, y: 1, w: 3, h: 16, type: 'concrete', zone: '03: Entry Cover' },
    { x: 24, y: 1, w: 3, h: 16, type: 'grate', zone: '03: Grate Choke' },
    { x: 27, y: 1, w: 4, h: 16, type: 'utility', zone: '03: Exit Zone' },
  ],
  walls: [
    // Outer perimeter
    { x: 0, y: 0, w: 32, h: 1 },
    { x: 0, y: 17, w: 32, h: 1 },
    { x: 0, y: 1, w: 1, h: 16 },
    { x: 31, y: 1, w: 1, h: 16 },

    // Partition 1 (Room 1 -> Room 2; locked Gate 01 at y=8..9)
    { x: 10, y: 1, w: 1, h: 7 },
    { x: 10, y: 10, w: 1, h: 7 },

    // Training baffle wall in Room 1 (low wall — throw over or bank off side wall)
    { x: 5, y: 6, w: 1, h: 5, low: true },

    // Safe center median pillar in Room 2 between moving blockers
    { x: 16, y: 7, w: 1, h: 3 },

    // Partition 2 (Room 2 -> Room 3; open doorway at y=8..9)
    { x: 21, y: 1, w: 1, h: 7 },
    { x: 21, y: 10, w: 1, h: 7 },
  ],
  doors: [
    { x: 10, y: 8, w: 1, h: 2, orientation: 'v' },
    { x: 21, y: 8, w: 1, h: 2, orientation: 'v' },
  ],
  gates: [
    {
      id: 'gate-throw-1',
      x: 10,
      y: 8,
      w: 1,
      h: 2,
      targetId: 'target-throw-1',
      label: 'Gate 01',
    },
  ],
  targets: [
    {
      id: 'target-throw-1',
      tx: 7.5,
      ty: 8.5,
      radius: 28,
      gateId: 'gate-throw-1',
      label: 'Decoy Target',
    },
  ],
  blockers: [
    // Beat 2: calm rhythmic moving barriers with generous open lanes
    {
      id: 'blocker-a',
      col: 14,
      w: 1,
      h: 4,
      minTileY: 1.0,
      maxTileY: 12.0,
      freq: 0.65,
      phase: 0,
      label: 'Blocker A',
      tier: 'standard',
    },
    {
      id: 'blocker-b',
      col: 18,
      w: 1,
      h: 4,
      minTileY: 1.0,
      maxTileY: 12.0,
      freq: 0.92,
      phase: Math.PI,
      label: 'Blocker B',
      tier: 'standard',
    },
    // Beat 3: tighter opposing shutter pair across the loud metal grate
    {
      id: 'blocker-3a',
      col: 25,
      w: 1,
      h: 3,
      minTileY: 1.0,
      maxTileY: 5.0,
      freq: 1.45,
      phase: 0,
      label: 'Shutter N',
      tier: 'fast',
    },
    {
      id: 'blocker-3b',
      col: 25,
      w: 1,
      h: 3,
      minTileY: 9.0,
      maxTileY: 13.0,
      freq: 1.45,
      phase: Math.PI,
      label: 'Shutter S',
      tier: 'fast',
    },
  ],
  hidingSpots: [
    // Room 1 (safe practice cover)
    { id: 't1-r1-lockers', type: 'locker', label: 'Gear Lockers', x: 1, y: 1, w: 1, h: 2 },
    { id: 't1-r1-crates', type: 'crates', label: 'Crate Stack', x: 1, y: 6, w: 2, h: 1 },
    { id: 't1-entry-shadow', type: 'shadow', label: 'Shadow Alcove', x: 1, y: 15, w: 2, h: 2 },

    // Room 2 (rest spots between moving blockers)
    { id: 't1-r2-planter-n', type: 'foliage', label: 'Planter Cover', x: 12, y: 5, w: 1, h: 1 },
    { id: 't1-r2-planter-s', type: 'foliage', label: 'Planter Cover', x: 12, y: 12, w: 1, h: 1 },
    { id: 't1-r2-shadow-n', type: 'shadow', label: 'Shadow Alcove', x: 15, y: 1, w: 2, h: 1 },
    { id: 't1-r2-shadow-s', type: 'shadow', label: 'Shadow Alcove', x: 15, y: 16, w: 2, h: 1 },
    { id: 't1-r2-crates', type: 'crates', label: 'Cover Crates', x: 11, y: 16, w: 2, h: 1 },

    // Room 3 (tight timing cover before and after shutters)
    { id: 't1-r3-shadow-nw', type: 'shadow', label: 'Shadow Alcove', x: 22, y: 5, w: 2, h: 1 },
    { id: 't1-r3-shadow-sw', type: 'shadow', label: 'Shadow Alcove', x: 22, y: 11, w: 2, h: 1 },
    { id: 't1-r3-shadow-ne', type: 'shadow', label: 'Shadow Alcove', x: 28, y: 1, w: 2, h: 1 },
    { id: 't1-r3-shadow-se', type: 'shadow', label: 'Shadow Alcove', x: 28, y: 16, w: 2, h: 1 },
    { id: 't1-r3-lockers', type: 'locker', label: 'Exit Lockers', x: 30, y: 14, w: 1, h: 2 },
  ],
  guards: [
    // Beat 3 only — Room 1 and Room 2 stay calm and pressure-free.
    {
      id: 't1-east-north',
      label: 'Gate Watch N',
      speed: 82,
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 27.5, ty: 4.5, pause: 0.9, lookAngles: [Math.PI * 0.5, Math.PI * 0.92] },
        { tx: 29.5, ty: 4.5, pause: 0.85, lookAngles: [Math.PI * 0.5, Math.PI * 0.72] },
      ],
    },
    {
      id: 't1-east-south',
      label: 'Gate Watch S',
      speed: 84,
      loop: false,
      startIndex: 1,
      waypoints: [
        { tx: 27.5, ty: 12.5, pause: 0.85, lookAngles: [-Math.PI * 0.5, -Math.PI * 0.92] },
        { tx: 29.5, ty: 12.5, pause: 0.9, lookAngles: [-Math.PI * 0.5, -Math.PI * 0.72] },
      ],
    },
  ],
  stencils: [
    { text: '01: THROW', x: 5.5, y: 2.3 },
    { text: 'NO TIME LIMIT', x: 5.5, y: 3.1 },
    { text: 'THROW OVER WALL', x: 3.2, y: 8.5 },
    { text: 'TARGET', x: 7.5, y: 10.6 },
    { text: '02: BLOCKERS', x: 15.5, y: 2.7 },
    { text: '03: TIMING', x: 25.5, y: 2.7 },
  ],
  lights: [
    { x: 240, y: 360, radius: 290, color: '148, 197, 255', alpha: 0.08 },
    { x: 300, y: 340, radius: 130, color: '245, 158, 11', alpha: 0.1 },
    { x: 640, y: 360, radius: 320, color: '186, 230, 253', alpha: 0.08 },
    { x: 1020, y: 360, radius: 250, color: '245, 158, 11', alpha: 0.08 },
    { x: 1200, y: 360, radius: 180, color: '52, 211, 153', alpha: 0.11 },
  ],
};

// Stage 02: Full Vault Wing sandbox map (preserved from earlier build)
const LEVEL_VAULT_WING = {
  id: 'stage-02',
  title: 'STAGE 02  //  VAULT WING',
  spawn: { tx: 3.5, ty: 14.5, angle: 0 },
  vaultDecor: true,
  exitZone: { x: 27, y: 15, w: 2, h: 1, label: 'EXIT' },
  checkpoints: [
    { minTileX: 1, tx: 3.5, ty: 14.5, label: 'Loading Bay' },
  ],
  gates: [],
  targets: [],
  blockers: [],
  guards: [
    {
      id: 'guard-atrium',
      label: 'Atrium Sentinel',
      speed: 74,
      loop: true,
      startIndex: 0,
      waypoints: [
        { tx: 11.5, ty: 6.5, pause: 1.1, lookAngles: [Math.PI * 0.5, 0] },
        { tx: 21.5, ty: 6.5, pause: 1.0, lookAngles: [Math.PI * 0.5, Math.PI] },
        { tx: 21.5, ty: 11.5, pause: 1.2, lookAngles: [Math.PI, -Math.PI * 0.5] },
        { tx: 11.5, ty: 11.5, pause: 1.0, lookAngles: [-Math.PI * 0.5, 0] },
      ],
    },
    {
      id: 'guard-north',
      label: 'North Hall Patrol',
      speed: 68,
      loop: false,
      startIndex: 1,
      waypoints: [
        { tx: 10.5, ty: 2.5, pause: 1.3, lookAngles: [Math.PI, Math.PI * 0.45] },
        { tx: 16.5, ty: 2.5, pause: 0.9, lookAngles: [-Math.PI * 0.5, 0] },
        { tx: 22.0, ty: 2.5, pause: 1.3, lookAngles: [0, Math.PI * 0.55] },
      ],
    },
    {
      id: 'guard-south',
      label: 'Maintenance Patrol',
      speed: 72,
      loop: false,
      startIndex: 2,
      waypoints: [
        { tx: 10.5, ty: 14.5, pause: 1.4, lookAngles: [Math.PI, -Math.PI * 0.2] },
        { tx: 16.5, ty: 14.5, pause: 0.8, lookAngles: [Math.PI * 0.5, 0] },
        { tx: 22.0, ty: 14.5, pause: 1.2, lookAngles: [0, -Math.PI * 0.5] },
      ],
    },
    {
      id: 'guard-vault',
      label: 'Vault Wing Patrol',
      speed: 70,
      loop: false,
      startIndex: 3,
      waypoints: [
        { tx: 25.5, ty: 3.5, pause: 1.2, lookAngles: [Math.PI, -Math.PI * 0.4] },
        { tx: 28.5, ty: 3.5, pause: 0.25, lookAngles: [] },
        { tx: 28.5, ty: 9.5, pause: 0.35, lookAngles: [] },
        { tx: 26.5, ty: 9.5, pause: 1.4, lookAngles: [Math.PI, Math.PI * 0.5] },
        { tx: 26.5, ty: 14.5, pause: 1.4, lookAngles: [Math.PI, 0.2] },
      ],
    },
  ],
  floors: [
    { x: 1, y: 1, w: 8, h: 5, type: 'carpet', zone: 'Security Office' },
    { x: 1, y: 6, w: 8, h: 11, type: 'concrete', zone: 'Loading & Storage' },
    { x: 9, y: 1, w: 15, h: 4, type: 'corridor', zone: 'North Corridor' },
    { x: 9, y: 5, w: 15, h: 8, type: 'slate', zone: 'Central Atrium' },
    { x: 9, y: 13, w: 15, h: 4, type: 'grate', zone: 'Maintenance Grate' },
    { x: 24, y: 1, w: 7, h: 5, type: 'server', zone: 'Server Room' },
    { x: 24, y: 6, w: 7, h: 6, type: 'vault', zone: 'Vault Core' },
    { x: 24, y: 12, w: 7, h: 5, type: 'utility', zone: 'Utility Exit' },
  ],
  walls: [
    { x: 0, y: 0, w: 32, h: 1 },
    { x: 0, y: 17, w: 32, h: 1 },
    { x: 0, y: 1, w: 1, h: 16 },
    { x: 31, y: 1, w: 1, h: 16 },
    { x: 9, y: 1, w: 1, h: 1 },
    { x: 9, y: 4, w: 1, h: 4 },
    { x: 9, y: 10, w: 1, h: 4 },
    { x: 9, y: 16, w: 1, h: 1 },
    { x: 23, y: 1, w: 1, h: 1 },
    { x: 23, y: 4, w: 1, h: 4 },
    { x: 23, y: 10, w: 1, h: 4 },
    { x: 23, y: 16, w: 1, h: 1 },
    { x: 1, y: 6, w: 4, h: 1 },
    { x: 7, y: 6, w: 2, h: 1 },
    { x: 3, y: 11, w: 2, h: 1 },
    { x: 10, y: 4, w: 1, h: 1 },
    { x: 13, y: 4, w: 7, h: 1 },
    { x: 22, y: 4, w: 1, h: 1 },
    { x: 12, y: 7, w: 1, h: 3 },
    { x: 20, y: 7, w: 1, h: 3 },
    { x: 15, y: 8, w: 3, h: 2 },
    { x: 10, y: 13, w: 2, h: 1 },
    { x: 14, y: 13, w: 5, h: 1 },
    { x: 21, y: 13, w: 2, h: 1 },
    { x: 24, y: 6, w: 4, h: 1 },
    { x: 30, y: 6, w: 1, h: 1 },
    { x: 24, y: 12, w: 2, h: 1 },
    { x: 28, y: 12, w: 3, h: 1 },
  ],
  doors: [
    { x: 9, y: 2, w: 1, h: 2, orientation: 'v' },
    { x: 9, y: 8, w: 1, h: 2, orientation: 'v' },
    { x: 9, y: 14, w: 1, h: 2, orientation: 'v' },
    { x: 23, y: 2, w: 1, h: 2, orientation: 'v' },
    { x: 23, y: 8, w: 1, h: 2, orientation: 'v' },
    { x: 23, y: 14, w: 1, h: 2, orientation: 'v' },
    { x: 5, y: 6, w: 2, h: 1, orientation: 'h' },
    { x: 11, y: 4, w: 2, h: 1, orientation: 'h' },
    { x: 20, y: 4, w: 2, h: 1, orientation: 'h' },
    { x: 12, y: 13, w: 2, h: 1, orientation: 'h' },
    { x: 19, y: 13, w: 2, h: 1, orientation: 'h' },
    { x: 28, y: 6, w: 2, h: 1, orientation: 'h' },
    { x: 26, y: 12, w: 2, h: 1, orientation: 'h' },
  ],
  hidingSpots: [
    { id: 'hide-office-lockers', type: 'locker', label: 'Locker Bank', x: 1, y: 2, w: 1, h: 2 },
    { id: 'hide-office-curtain', type: 'curtain', label: 'Privacy Alcove', x: 6, y: 1, w: 2, h: 1 },
    { id: 'hide-storage-crates', type: 'crates', label: 'Crate Stack', x: 1, y: 7, w: 2, h: 1 },
    { id: 'hide-storage-lockers', type: 'locker', label: 'Storage Lockers', x: 7, y: 7, w: 2, h: 1 },
    { id: 'hide-entry-shadow', type: 'shadow', label: 'Shadow Alcove', x: 1, y: 15, w: 2, h: 2 },
    { id: 'hide-north-shadow', type: 'shadow', label: 'Shadow Alcove', x: 15, y: 1, w: 3, h: 1 },
    { id: 'hide-south-crates', type: 'crates', label: 'Service Crates', x: 10, y: 16, w: 2, h: 1 },
    { id: 'hide-south-shadow', type: 'shadow', label: 'Shadow Alcove', x: 15, y: 16, w: 3, h: 1 },
    { id: 'hide-atrium-nw', type: 'foliage', label: 'Planter Cover', x: 10, y: 5, w: 1, h: 1 },
    { id: 'hide-atrium-ne', type: 'foliage', label: 'Planter Cover', x: 22, y: 5, w: 1, h: 1 },
    { id: 'hide-atrium-sw', type: 'foliage', label: 'Planter Cover', x: 10, y: 12, w: 1, h: 1 },
    { id: 'hide-atrium-se', type: 'foliage', label: 'Planter Cover', x: 22, y: 12, w: 1, h: 1 },
    { id: 'hide-server-west', type: 'server_rack', label: 'Server Rack Bay', x: 25, y: 1, w: 2, h: 1 },
    { id: 'hide-server-east', type: 'server_rack', label: 'Server Rack Bay', x: 28, y: 1, w: 2, h: 1 },
    { id: 'hide-vault-nw', type: 'shadow', label: 'Shadow Alcove', x: 24, y: 7, w: 2, h: 1 },
    { id: 'hide-vault-sw', type: 'shadow', label: 'Shadow Alcove', x: 24, y: 11, w: 2, h: 1 },
    { id: 'hide-utility-lockers', type: 'locker', label: 'Utility Lockers', x: 30, y: 13, w: 1, h: 2 },
  ],
  stencils: [
    { text: 'OFFICE', x: 5.0, y: 4.1 },
    { text: 'LOADING BAY', x: 6.2, y: 14.8 },
    { text: 'NORTH HALL', x: 16.5, y: 2.9 },
    { text: 'ATRIUM', x: 16.5, y: 6.35 },
    { text: 'MAINTENANCE', x: 16.5, y: 15.1 },
    { text: 'SERVERS', x: 27.5, y: 4.6 },
    { text: 'VAULT CORE', x: 27.5, y: 7.4 },
    { text: 'UTILITY', x: 26.8, y: 14.0 },
  ],
  lights: [
    { x: 200, y: 140, radius: 220, color: '148, 197, 255', alpha: 0.08 },
    { x: 220, y: 460, radius: 260, color: '148, 163, 184', alpha: 0.06 },
    { x: 660, y: 100, radius: 250, color: '125, 211, 252', alpha: 0.07 },
    { x: 660, y: 360, radius: 340, color: '186, 230, 253', alpha: 0.09 },
    { x: 660, y: 600, radius: 240, color: '251, 191, 36', alpha: 0.05 },
    { x: 1100, y: 130, radius: 220, color: '56, 189, 248', alpha: 0.09 },
    { x: 1110, y: 380, radius: 210, color: '245, 158, 11', alpha: 0.11 },
    { x: 1120, y: 620, radius: 170, color: '52, 211, 153', alpha: 0.08 },
  ],
};

// Stage 03: Relay Complex — 6 guards, strategic distractions, short & long throw lanes
const LEVEL_RELAY_COMPLEX = {
  id: 'stage-03',
  title: 'STAGE 03  //  RELAY COMPLEX',
  spawn: { tx: 2.5, ty: 13.5, angle: 0 },
  vaultDecor: false,
  exitZone: { x: 29, y: 8, w: 2, h: 2, label: 'EXIT' },
  checkpoints: [
    { minTileX: 1, tx: 2.5, ty: 13.5, label: 'West Entry' },
    { minTileX: 8.5, tx: 9.5, ty: 8.5, label: 'Relay Hall' },
    { minTileX: 20.5, tx: 21.5, ty: 8.5, label: 'East Sector' },
  ],
  floors: [
    { x: 1, y: 1, w: 7, h: 16, type: 'carpet', zone: 'West Quiet Zone' },
    { x: 8, y: 1, w: 12, h: 4, type: 'corridor', zone: 'North Long Lane' },
    { x: 8, y: 5, w: 12, h: 8, type: 'slate', zone: 'Central Atrium' },
    { x: 8, y: 13, w: 12, h: 4, type: 'concrete', zone: 'South Quiet Flank' },
    { x: 20, y: 1, w: 7, h: 5, type: 'grate', zone: 'NE Grate Amplifier' },
    { x: 20, y: 6, w: 7, h: 6, type: 'server', zone: 'East Guard Floor' },
    { x: 20, y: 12, w: 7, h: 5, type: 'grate', zone: 'SE Grate Lure Pit' },
    { x: 27, y: 1, w: 4, h: 16, type: 'vault', zone: 'Extraction Vault' },
  ],
  walls: [
    // Perimeter
    { x: 0, y: 0, w: 32, h: 1 },
    { x: 0, y: 17, w: 32, h: 1 },
    { x: 0, y: 1, w: 1, h: 16 },
    { x: 31, y: 1, w: 1, h: 16 },

    // West / Center partition (doors at y=2..3, 8..9, 14..15)
    { x: 8, y: 1, w: 1, h: 1 },
    { x: 8, y: 4, w: 1, h: 4 },
    { x: 8, y: 10, w: 1, h: 4 },
    { x: 8, y: 16, w: 1, h: 1 },

    // West low baffle wall for short Whisper throw-over lures
    { x: 4, y: 6, w: 1, h: 5, low: true },

    // Center sightline dividers & low courtyard throw-over island
    { x: 11, y: 4, w: 4, h: 1 },
    { x: 13, y: 7, w: 2, h: 4, low: true },
    { x: 11, y: 13, w: 4, h: 1 },

    // Center / East partition (doors at y=2..3, 8..9, 14..15)
    { x: 20, y: 1, w: 1, h: 1 },
    { x: 20, y: 4, w: 1, h: 4 },
    { x: 20, y: 10, w: 1, h: 4 },
    { x: 20, y: 16, w: 1, h: 1 },

    // Extraction Vault partition (locked Vault Gate at y=8..9)
    { x: 27, y: 1, w: 1, h: 7 },
    { x: 27, y: 10, w: 1, h: 7 },
  ],
  doors: [
    { x: 8, y: 2, w: 1, h: 2, orientation: 'v' },
    { x: 8, y: 8, w: 1, h: 2, orientation: 'v' },
    { x: 8, y: 14, w: 1, h: 2, orientation: 'v' },
    { x: 20, y: 2, w: 1, h: 2, orientation: 'v' },
    { x: 20, y: 8, w: 1, h: 2, orientation: 'v' },
    { x: 20, y: 14, w: 1, h: 2, orientation: 'v' },
    { x: 27, y: 8, w: 1, h: 2, orientation: 'v' },
  ],
  gates: [
    {
      id: 'gate-l3-exit',
      x: 27,
      y: 8,
      w: 1,
      h: 2,
      targetId: 'target-l3-relay',
      label: 'Vault Gate',
    },
  ],
  targets: [
    // Hit via long Claxon throw from North Lane (or sneak into NE Grate) to unlock Vault Gate
    {
      id: 'target-l3-relay',
      tx: 23.5,
      ty: 3.0,
      radius: 26,
      gateId: 'gate-l3-exit',
      label: 'Relay Node',
    },
  ],
  blockers: [],
  hidingSpots: [
    // West Wing
    { id: 'l3-w-lockers', type: 'locker', label: 'West Lockers', x: 1, y: 1, w: 1, h: 2 },
    { id: 'l3-w-crates', type: 'crates', label: 'West Crates', x: 1, y: 6, w: 2, h: 1 },
    { id: 'l3-w-shadow-n', type: 'shadow', label: 'Shadow Alcove', x: 6, y: 1, w: 2, h: 1 },
    { id: 'l3-w-shadow-s', type: 'shadow', label: 'Shadow Alcove', x: 1, y: 15, w: 2, h: 2 },

    // Central Wing
    { id: 'l3-m-planter-nw', type: 'foliage', label: 'Planter Cover', x: 9, y: 5, w: 1, h: 1 },
    { id: 'l3-m-planter-sw', type: 'foliage', label: 'Planter Cover', x: 9, y: 12, w: 1, h: 1 },
    { id: 'l3-m-shadow-n', type: 'shadow', label: 'Shadow Alcove', x: 16, y: 1, w: 2, h: 1 },
    { id: 'l3-m-shadow-s', type: 'shadow', label: 'Shadow Alcove', x: 16, y: 16, w: 2, h: 1 },
    { id: 'l3-m-crates', type: 'crates', label: 'Relay Crates', x: 18, y: 5, w: 1, h: 1 },
    { id: 'l3-m-planter-se', type: 'foliage', label: 'Planter Cover', x: 18, y: 12, w: 1, h: 1 },

    // East Wing
    { id: 'l3-e-servers', type: 'server_rack', label: 'Server Rack Bay', x: 25, y: 1, w: 2, h: 1 },
    { id: 'l3-e-shadow-nw', type: 'shadow', label: 'Shadow Alcove', x: 21, y: 6, w: 2, h: 1 },
    { id: 'l3-e-shadow-sw', type: 'shadow', label: 'Shadow Alcove', x: 21, y: 11, w: 2, h: 1 },
    { id: 'l3-e-lockers', type: 'locker', label: 'Security Lockers', x: 25, y: 16, w: 2, h: 1 },

    // Extraction Vault
    { id: 'l3-v-shadow-n', type: 'shadow', label: 'Shadow Alcove', x: 29, y: 1, w: 2, h: 1 },
    { id: 'l3-v-shadow-s', type: 'shadow', label: 'Shadow Alcove', x: 29, y: 16, w: 2, h: 1 },
  ],
  guards: [
    // West flank guard (peel with a short Whisper lure)
    {
      id: 'l3-west',
      label: 'West Patrol',
      speed: 74,
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 6.5, ty: 4.0, pause: 1.0, lookAngles: [Math.PI * 0.5, 0] },
        { tx: 6.5, ty: 13.0, pause: 1.0, lookAngles: [-Math.PI * 0.5, Math.PI] },
      ],
    },
    // North long-throw lane watcher
    {
      id: 'l3-mid-north',
      label: 'North Lane Watch',
      speed: 76,
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 11.5, ty: 2.5, pause: 0.9, lookAngles: [0, Math.PI] },
        { tx: 18.5, ty: 2.5, pause: 1.0, lookAngles: [0, Math.PI * 0.5] },
      ],
    },
    // Central courtyard ring guard around the low island
    {
      id: 'l3-mid-center',
      label: 'Courtyard Ring',
      speed: 78,
      loop: true,
      startIndex: 0,
      waypoints: [
        { tx: 11.5, ty: 6.0, pause: 0.8, lookAngles: [0, Math.PI * 0.5] },
        { tx: 17.5, ty: 6.0, pause: 0.8, lookAngles: [Math.PI * 0.5, 0] },
        { tx: 17.5, ty: 11.5, pause: 0.8, lookAngles: [Math.PI, -Math.PI * 0.5] },
        { tx: 11.5, ty: 11.5, pause: 0.8, lookAngles: [-Math.PI * 0.5, Math.PI] },
      ],
    },
    // South quiet-flank guard
    {
      id: 'l3-mid-south',
      label: 'South Flank Watch',
      speed: 74,
      loop: false,
      startIndex: 1,
      waypoints: [
        { tx: 10.5, ty: 14.5, pause: 1.0, lookAngles: [Math.PI, -Math.PI * 0.25] },
        { tx: 18.5, ty: 14.5, pause: 1.0, lookAngles: [0, -Math.PI * 0.5] },
      ],
    },
    // Interlocking East Vault Gate pair (draw away with loud NE/SE grate distraction!)
    {
      id: 'l3-east-north',
      label: 'Vault Guard N',
      speed: 82,
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 22.5, ty: 7.5, pause: 0.85, lookAngles: [Math.PI, Math.PI * 0.5] },
        { tx: 25.5, ty: 7.5, pause: 0.85, lookAngles: [0, Math.PI * 0.65] },
      ],
    },
    {
      id: 'l3-east-south',
      label: 'Vault Guard S',
      speed: 84,
      loop: false,
      startIndex: 1,
      waypoints: [
        { tx: 25.5, ty: 10.5, pause: 0.85, lookAngles: [0, -Math.PI * 0.65] },
        { tx: 22.5, ty: 10.5, pause: 0.85, lookAngles: [Math.PI, -Math.PI * 0.5] },
      ],
    },
  ],
  stencils: [
    { text: 'SHORT LURE', x: 3.0, y: 8.5 },
    { text: 'Q: NOISE LEVEL', x: 4.5, y: 2.3 },
    { text: 'LONG THROW ->', x: 14.0, y: 2.1 },
    { text: 'RELAY NODE', x: 23.5, y: 4.5 },
    { text: 'AMPLIFIER', x: 23.5, y: 14.6 },
    { text: 'VAULT', x: 29.0, y: 5.5 },
  ],
  lights: [
    { x: 180, y: 360, radius: 260, color: '148, 197, 255', alpha: 0.08 },
    { x: 560, y: 120, radius: 240, color: '125, 211, 252', alpha: 0.08 },
    { x: 580, y: 360, radius: 300, color: '186, 230, 253', alpha: 0.08 },
    { x: 940, y: 120, radius: 210, color: '251, 113, 133', alpha: 0.1 },
    { x: 940, y: 360, radius: 210, color: '245, 158, 11', alpha: 0.09 },
    { x: 940, y: 580, radius: 210, color: '251, 113, 133', alpha: 0.08 },
    { x: 1180, y: 360, radius: 190, color: '52, 211, 153', alpha: 0.1 },
  ],
};

// Distinct guard reaction profiles by sound type.
const SOUND_RESPONSES = {
  footstep: {
    priority: 1,
    speed: 84,
    inspectDuration: 2.0,
    sweepAmp: 0.55,
    badge: '?',
    badgeColor: '#fbbf24',
  },
  whisper: {
    priority: 1,
    speed: 72,
    inspectDuration: 1.8,
    sweepAmp: 0.45,
    badge: '?',
    badgeColor: '#7dd3fc',
  },
  bounce: {
    priority: 2,
    speed: 88,
    inspectDuration: 2.2,
    sweepAmp: 0.55,
    badge: '?',
    badgeColor: '#cbd5e1',
  },
  chime: {
    priority: 3,
    speed: 96,
    inspectDuration: 2.8,
    sweepAmp: 0.65,
    badge: '?',
    badgeColor: '#fb923c',
  },
  decoy: {
    priority: 3,
    speed: 96,
    inspectDuration: 2.8,
    sweepAmp: 0.65,
    badge: '?',
    badgeColor: '#fb923c',
  },
  pulse: {
    priority: 3,
    speed: 96,
    inspectDuration: 2.8,
    sweepAmp: 0.65,
    badge: '?',
    badgeColor: '#fb923c',
  },
  steam: {
    priority: 3,
    speed: 90,
    inspectDuration: 2.6,
    sweepAmp: 0.6,
    badge: '~',
    badgeColor: '#67e8f9',
  },
  speaker: {
    priority: 4,
    speed: 112,
    inspectDuration: 3.6,
    sweepAmp: 0.78,
    badge: '♪',
    badgeColor: '#c084fc',
  },
  bell: {
    priority: 4,
    speed: 122,
    inspectDuration: 3.8,
    sweepAmp: 0.85,
    badge: '!',
    badgeColor: '#fde047',
  },
  claxon: {
    priority: 5,
    speed: 132,
    inspectDuration: 4.2,
    sweepAmp: 0.95,
    badge: '!!',
    badgeColor: '#fb7185',
  },
};

// Stage 04: Acoustics Lab — horizontal + vertical moving obstacles, timed dual-switch throw,
// interactive distraction locations (Bell / Steam Valve / PA Speaker), & sound-sensitive guards
const LEVEL_ACOUSTICS_LAB = {
  id: 'stage-04',
  title: 'STAGE 04  //  ACOUSTICS LAB',
  spawn: { tx: 2.5, ty: 13.5, angle: 0 },
  vaultDecor: false,
  decoyRechargeTime: 3.5,
  exitZone: { x: 29, y: 8, w: 2, h: 2, label: 'EXIT' },
  checkpoints: [
    { minTileX: 1, tx: 2.5, ty: 13.5, label: 'West Entry' },
    { minTileX: 7.5, tx: 8.2, ty: 8.5, label: 'Acoustics Floor' },
    { minTileX: 19.5, tx: 20.5, ty: 8.5, label: 'Timed Shutter Lane' },
  ],
  floors: [
    { x: 1, y: 1, w: 6, h: 16, type: 'carpet', zone: 'Entry Quiet Bay' },
    { x: 7, y: 1, w: 12, h: 16, type: 'slate', zone: 'Acoustics Floor' },
    { x: 19, y: 1, w: 6, h: 5, type: 'grate', zone: 'NE Grate Bay' },
    { x: 19, y: 6, w: 6, h: 6, type: 'server', zone: 'Timed Shutter Lane' },
    { x: 19, y: 12, w: 6, h: 5, type: 'concrete', zone: 'South Steam Bay' },
    { x: 25, y: 1, w: 6, h: 16, type: 'vault', zone: 'Extraction Lab' },
  ],
  walls: [
    // Perimeter
    { x: 0, y: 0, w: 32, h: 1 },
    { x: 0, y: 17, w: 32, h: 1 },
    { x: 0, y: 1, w: 1, h: 16 },
    { x: 31, y: 1, w: 1, h: 16 },

    // West / Center partition (doors at y=2..3, 8..9, 14..15)
    { x: 7, y: 1, w: 1, h: 1 },
    { x: 7, y: 4, w: 1, h: 4 },
    { x: 7, y: 10, w: 1, h: 4 },
    { x: 7, y: 16, w: 1, h: 1 },

    // Low throw-over baffles in Acoustics Floor
    { x: 9, y: 7, w: 1, h: 4, low: true },
    { x: 14, y: 7, w: 1, h: 4, low: true },

    // Center / East partition (open doors y=2..3, wide timed shutter window y=7..10, door y=14..15)
    { x: 19, y: 1, w: 1, h: 1 },
    { x: 19, y: 4, w: 1, h: 3 },
    { x: 19, y: 11, w: 1, h: 3 },
    { x: 19, y: 16, w: 1, h: 1 },

    // Extraction Lab partition (locked Lab Gate at y=8..9)
    { x: 25, y: 1, w: 1, h: 7 },
    { x: 25, y: 10, w: 1, h: 7 },
  ],
  doors: [
    { x: 7, y: 2, w: 1, h: 2, orientation: 'v' },
    { x: 7, y: 8, w: 1, h: 2, orientation: 'v' },
    { x: 7, y: 14, w: 1, h: 2, orientation: 'v' },
    { x: 19, y: 2, w: 1, h: 2, orientation: 'v' },
    { x: 19, y: 7, w: 1, h: 4, orientation: 'v' },
    { x: 19, y: 14, w: 1, h: 2, orientation: 'v' },
    { x: 25, y: 8, w: 1, h: 2, orientation: 'v' },
  ],
  gates: [
    {
      id: 'gate-l4-exit',
      x: 25,
      y: 8,
      w: 1,
      h: 2,
      targetId: 'l4-target-a',
      label: 'Lab Gate',
    },
  ],
  // Timed pair: hit Switch A and Switch B within 10s of each other to unlock Lab Gate!
  targets: [
    {
      id: 'l4-target-a',
      tx: 11.5,
      ty: 8.5,
      radius: 26,
      gateId: 'gate-l4-exit',
      pairGroup: 'lab-pair',
      timeLimit: 10.0,
      label: 'Switch A',
    },
    {
      id: 'l4-target-b',
      tx: 21.5,
      ty: 8.5,
      radius: 26,
      gateId: 'gate-l4-exit',
      pairGroup: 'lab-pair',
      timeLimit: 10.0,
      label: 'Switch B',
    },
  ],
  // 2 horizontal moving bulkheads + 2 vertical moving shutters
  blockers: [
    {
      id: 'l4-horiz-n',
      axis: 'h',
      row: 4,
      w: 3,
      h: 1,
      minTileX: 9.0,
      maxTileX: 15.0,
      freq: 0.95,
      phase: 0,
      label: 'Bulkhead N',
      tier: 'standard',
    },
    {
      id: 'l4-horiz-s',
      axis: 'h',
      row: 13,
      w: 3,
      h: 1,
      minTileX: 9.0,
      maxTileX: 15.0,
      freq: 1.05,
      phase: Math.PI,
      label: 'Bulkhead S',
      tier: 'standard',
    },
    {
      id: 'l4-vert-mid',
      axis: 'v',
      col: 17,
      w: 1,
      h: 3,
      minTileY: 5.5,
      maxTileY: 9.5,
      freq: 1.35,
      phase: 0.5,
      label: 'Mid Shield',
      tier: 'fast',
    },
    {
      id: 'l4-vert-gate',
      axis: 'v',
      col: 19,
      w: 1,
      h: 2,
      minTileY: 7.0,
      maxTileY: 9.0,
      freq: 1.55,
      phase: Math.PI,
      label: 'Fast Shutter',
      tier: 'fast',
    },
  ],
  // Interactive distraction fixtures triggered by throwing decoys at them
  distractionNodes: [
    {
      id: 'node-bell',
      type: 'bell',
      label: 'Alarm Bell',
      tx: 12.0,
      ty: 2.5,
      triggerRadius: 34,
      noiseRadius: 300,
      tier: 'high',
      soundId: 'bell',
      cooldown: 4.0,
    },
    {
      id: 'node-steam',
      type: 'steam',
      label: 'Steam Valve',
      tx: 21.5,
      ty: 14.5,
      triggerRadius: 34,
      noiseRadius: 235,
      tier: 'medium',
      soundId: 'steam',
      cooldown: 4.5,
    },
    {
      id: 'node-speaker',
      type: 'speaker',
      label: 'PA Speaker',
      tx: 23.5,
      ty: 2.5,
      triggerRadius: 34,
      noiseRadius: 290,
      tier: 'high',
      soundId: 'speaker',
      cooldown: 4.0,
    },
  ],
  hidingSpots: [
    { id: 'l4-w-lockers', type: 'locker', label: 'Entry Lockers', x: 1, y: 1, w: 1, h: 2 },
    { id: 'l4-w-crates', type: 'crates', label: 'Entry Crates', x: 1, y: 7, w: 2, h: 1 },
    { id: 'l4-w-shadow', type: 'shadow', label: 'Shadow Alcove', x: 1, y: 15, w: 2, h: 2 },
    { id: 'l4-m-shadow-n', type: 'shadow', label: 'Shadow Alcove', x: 13, y: 1, w: 2, h: 1 },
    { id: 'l4-m-shadow-s', type: 'shadow', label: 'Shadow Alcove', x: 13, y: 16, w: 2, h: 1 },
    { id: 'l4-m-planter-nw', type: 'foliage', label: 'Planter Cover', x: 8, y: 5, w: 1, h: 1 },
    { id: 'l4-m-planter-sw', type: 'foliage', label: 'Planter Cover', x: 8, y: 12, w: 1, h: 1 },
    { id: 'l4-e-servers', type: 'server_rack', label: 'Lab Servers', x: 20, y: 1, w: 2, h: 1 },
    { id: 'l4-e-shadow-s', type: 'shadow', label: 'Shadow Alcove', x: 20, y: 16, w: 2, h: 1 },
    { id: 'l4-e-lockers', type: 'locker', label: 'Pipe Lockers', x: 24, y: 15, w: 1, h: 2 },
    { id: 'l4-v-planter-n', type: 'foliage', label: 'Planter Cover', x: 26, y: 6, w: 1, h: 1 },
    { id: 'l4-v-planter-s', type: 'foliage', label: 'Planter Cover', x: 26, y: 11, w: 1, h: 1 },
    { id: 'l4-v-shadow-n', type: 'shadow', label: 'Shadow Alcove', x: 29, y: 1, w: 2, h: 1 },
    { id: 'l4-v-shadow-s', type: 'shadow', label: 'Shadow Alcove', x: 29, y: 16, w: 2, h: 1 },
  ],
  guards: [
    {
      id: 'l4-west',
      label: 'Entry Patrol',
      speed: 74,
      hearingRadius: 56,
      sensitivity: 'normal',
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 5.5, ty: 4.0, pause: 1.0, lookAngles: [Math.PI * 0.5, 0] },
        { tx: 5.5, ty: 13.0, pause: 1.0, lookAngles: [-Math.PI * 0.5, Math.PI] },
      ],
    },
    {
      id: 'l4-mid-north',
      label: 'Acoustic Sentry N',
      speed: 78,
      hearingRadius: 72,
      sensitivity: 'acoustic',
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 10.5, ty: 2.5, pause: 0.9, lookAngles: [0, Math.PI * 0.5] },
        { tx: 16.5, ty: 2.5, pause: 0.9, lookAngles: [Math.PI, Math.PI * 0.5] },
      ],
    },
    {
      id: 'l4-mid-south',
      label: 'Steam Watch S',
      speed: 76,
      hearingRadius: 64,
      sensitivity: 'curious',
      loop: false,
      startIndex: 1,
      waypoints: [
        { tx: 10.5, ty: 14.5, pause: 0.9, lookAngles: [0, -Math.PI * 0.5] },
        { tx: 16.5, ty: 14.5, pause: 0.9, lookAngles: [Math.PI, -Math.PI * 0.5] },
      ],
    },
    {
      id: 'l4-east-north',
      label: 'Shutter Guard N',
      speed: 82,
      hearingRadius: 60,
      sensitivity: 'acoustic',
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 21.5, ty: 5.0, pause: 0.85, lookAngles: [Math.PI * 0.5, 0] },
        { tx: 23.5, ty: 5.0, pause: 0.85, lookAngles: [Math.PI * 0.5, Math.PI] },
      ],
    },
    {
      id: 'l4-east-south',
      label: 'Shutter Guard S',
      speed: 80,
      hearingRadius: 60,
      sensitivity: 'curious',
      loop: false,
      startIndex: 1,
      waypoints: [
        { tx: 23.5, ty: 12.0, pause: 0.85, lookAngles: [-Math.PI * 0.5, Math.PI] },
        { tx: 21.5, ty: 12.0, pause: 0.85, lookAngles: [-Math.PI * 0.5, 0] },
      ],
    },
  ],
  stencils: [
    { text: 'TIMED PAIR (10s)', x: 11.5, y: 10.6 },
    { text: 'SWITCH B', x: 21.5, y: 10.6 },
    { text: 'BELL', x: 12.0, y: 1.55 },
    { text: 'SPEAKER', x: 23.5, y: 1.55 },
    { text: 'STEAM', x: 21.5, y: 15.65 },
    { text: 'LAB EXIT', x: 28.0, y: 6.2 },
  ],
  lights: [
    { x: 160, y: 360, radius: 240, color: '148, 197, 255', alpha: 0.08 },
    { x: 480, y: 110, radius: 170, color: '253, 224, 71', alpha: 0.1 },
    { x: 520, y: 360, radius: 280, color: '186, 230, 253', alpha: 0.08 },
    { x: 940, y: 110, radius: 170, color: '192, 132, 252', alpha: 0.1 },
    { x: 860, y: 580, radius: 170, color: '103, 232, 249', alpha: 0.1 },
    { x: 1160, y: 360, radius: 190, color: '52, 211, 153', alpha: 0.1 },
  ],
};

// Stage 05: The Citadel — restricted non-regenerating ammo, retrievable decoys & field caches,
// 6 faster guard patrols, and 6 synchronized moving blockers (vertical + horizontal)
const LEVEL_CITADEL = {
  id: 'stage-05',
  title: 'STAGE 05  //  THE CITADEL',
  spawn: { tx: 2.0, ty: 15.5, angle: 0 },
  vaultDecor: false,
  noAutoRecharge: true,
  retrievableDecoys: true,
  initialCharges: 2,
  maxDecoyCharges: 4,
  exitZone: { x: 29, y: 8, w: 2, h: 2, label: 'EXIT' },
  checkpoints: [
    { minTileX: 1, tx: 2.0, ty: 15.5, label: 'Entry Staging' },
    { minTileX: 9.0, tx: 9.8, ty: 8.5, label: 'Citadel Crossing' },
    { minTileX: 20.8, tx: 21.3, ty: 8.5, label: 'Vault Approach' },
  ],
  floors: [
    { x: 1, y: 1, w: 7, h: 16, type: 'carpet', zone: 'Entry Staging' },
    { x: 8, y: 1, w: 12, h: 16, type: 'slate', zone: 'Citadel Crossing' },
    { x: 20, y: 1, w: 6, h: 5, type: 'grate', zone: 'NE Alarm Grate' },
    { x: 20, y: 6, w: 6, h: 6, type: 'server', zone: 'Vault Approach' },
    { x: 20, y: 12, w: 6, h: 5, type: 'grate', zone: 'SE Alarm Grate' },
    { x: 26, y: 1, w: 5, h: 16, type: 'vault', zone: 'The Citadel Exit' },
  ],
  walls: [
    // Perimeter
    { x: 0, y: 0, w: 32, h: 1 },
    { x: 0, y: 17, w: 32, h: 1 },
    { x: 0, y: 1, w: 1, h: 16 },
    { x: 31, y: 1, w: 1, h: 16 },

    // West low throw-over baffle
    { x: 4, y: 7, w: 1, h: 4, low: true },

    // Mid crossing anchor pier (flanked by moving blockers l5-b1 & l5-b2)
    { x: 8, y: 8, w: 1, h: 2 },

    // Center low throw-over courtyard island
    { x: 13, y: 7, w: 2, h: 4, low: true },

    // East partition (doors at y=2..3, wide shutter window y=7..10, door at y=14..15)
    { x: 20, y: 1, w: 1, h: 1 },
    { x: 20, y: 4, w: 1, h: 3 },
    { x: 20, y: 11, w: 1, h: 3 },
    { x: 20, y: 16, w: 1, h: 1 },
  ],
  doors: [
    { x: 20, y: 2, w: 1, h: 2, orientation: 'v' },
    { x: 20, y: 7, w: 1, h: 4, orientation: 'v' },
    { x: 20, y: 14, w: 1, h: 2, orientation: 'v' },
  ],
  gates: [],
  targets: [],
  // 6 synchronized moving blockers (4 vertical + 2 horizontal)
  blockers: [
    {
      id: 'l5-b1',
      axis: 'v',
      col: 8,
      w: 1,
      h: 3,
      minTileY: 1.0,
      maxTileY: 5.0,
      freq: 1.25,
      phase: 0,
      label: 'Gate N',
      tier: 'standard',
    },
    {
      id: 'l5-b2',
      axis: 'v',
      col: 8,
      w: 1,
      h: 3,
      minTileY: 11.0,
      maxTileY: 14.0,
      freq: 1.35,
      phase: Math.PI,
      label: 'Gate S',
      tier: 'standard',
    },
    {
      id: 'l5-b3',
      axis: 'h',
      row: 4,
      w: 3,
      h: 1,
      minTileX: 11.0,
      maxTileX: 17.0,
      freq: 1.15,
      phase: 0,
      label: 'Sweep N',
      tier: 'fast',
    },
    {
      id: 'l5-b4',
      axis: 'h',
      row: 13,
      w: 3,
      h: 1,
      minTileX: 11.0,
      maxTileX: 17.0,
      freq: 1.25,
      phase: Math.PI,
      label: 'Sweep S',
      tier: 'fast',
    },
    {
      id: 'l5-b5',
      axis: 'v',
      col: 20,
      w: 1,
      h: 2,
      minTileY: 7.0,
      maxTileY: 9.0,
      freq: 1.6,
      phase: 0,
      label: 'East Shutter',
      tier: 'fast',
    },
    {
      id: 'l5-b6',
      axis: 'v',
      col: 26,
      w: 1,
      h: 3,
      minTileY: 2.0,
      maxTileY: 13.0,
      freq: 1.5,
      phase: Math.PI * 0.5,
      label: 'Blast Door',
      tier: 'fast',
    },
  ],
  // Reusable environmental distraction fixtures stretch scarce decoy charges
  distractionNodes: [
    {
      id: 'l5-bell',
      type: 'bell',
      label: 'Alarm Bell',
      tx: 22.5,
      ty: 2.5,
      triggerRadius: 34,
      noiseRadius: 310,
      tier: 'high',
      soundId: 'bell',
      cooldown: 5.0,
    },
    {
      id: 'l5-steam',
      type: 'steam',
      label: 'Steam Valve',
      tx: 22.5,
      ty: 14.5,
      triggerRadius: 34,
      noiseRadius: 245,
      tier: 'medium',
      soundId: 'steam',
      cooldown: 5.0,
    },
  ],
  // Field decoy caches rewarding bold stealth flanks
  ammoPickups: [
    { id: 'l5-pickup-1', tx: 14.5, ty: 2.0, amount: 1, label: 'Spare Decoy' },
    { id: 'l5-pickup-2', tx: 24.5, ty: 15.5, amount: 1, label: 'Spare Decoy' },
  ],
  hidingSpots: [
    { id: 'l5-w-lockers', type: 'locker', label: 'Staging Lockers', x: 1, y: 1, w: 1, h: 2 },
    { id: 'l5-w-crates', type: 'crates', label: 'Staging Crates', x: 1, y: 7, w: 2, h: 1 },
    { id: 'l5-w-shadow', type: 'shadow', label: 'Shadow Alcove', x: 1, y: 15, w: 2, h: 2 },
    { id: 'l5-m-shadow-nw', type: 'shadow', label: 'Shadow Alcove', x: 11, y: 1, w: 2, h: 1 },
    { id: 'l5-m-shadow-ne', type: 'shadow', label: 'Shadow Alcove', x: 16, y: 1, w: 2, h: 1 },
    { id: 'l5-m-shadow-sw', type: 'shadow', label: 'Shadow Alcove', x: 11, y: 16, w: 2, h: 1 },
    { id: 'l5-m-shadow-se', type: 'shadow', label: 'Shadow Alcove', x: 16, y: 16, w: 2, h: 1 },
    { id: 'l5-m-planter-n', type: 'foliage', label: 'Planter Cover', x: 9, y: 5, w: 1, h: 1 },
    { id: 'l5-m-planter-s', type: 'foliage', label: 'Planter Cover', x: 9, y: 12, w: 1, h: 1 },
    { id: 'l5-e-servers', type: 'server_rack', label: 'Citadel Servers', x: 24, y: 1, w: 2, h: 1 },
    { id: 'l5-e-shadow-s', type: 'shadow', label: 'Shadow Alcove', x: 21, y: 16, w: 2, h: 1 },
    { id: 'l5-v-shadow-n', type: 'shadow', label: 'Shadow Alcove', x: 29, y: 1, w: 2, h: 1 },
    { id: 'l5-v-shadow-s', type: 'shadow', label: 'Shadow Alcove', x: 29, y: 16, w: 2, h: 1 },
    { id: 'l5-v-planter-n', type: 'foliage', label: 'Planter Cover', x: 29, y: 6, w: 1, h: 1 },
    { id: 'l5-v-planter-s', type: 'foliage', label: 'Planter Cover', x: 29, y: 11, w: 1, h: 1 },
  ],
  // 6 noticeably faster patrols (102-118 px/s, short pauses, sharp hearing)
  guards: [
    {
      id: 'l5-west-n',
      label: 'Citadel Guard NW',
      speed: 102,
      hearingRadius: 64,
      sensitivity: 'normal',
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 6.0, ty: 2.5, pause: 0.6, lookAngles: [0, Math.PI * 0.5] },
        { tx: 6.0, ty: 6.5, pause: 0.55, lookAngles: [Math.PI, 0] },
      ],
    },
    {
      id: 'l5-west-s',
      label: 'Citadel Guard SW',
      speed: 104,
      hearingRadius: 64,
      sensitivity: 'curious',
      loop: false,
      startIndex: 1,
      waypoints: [
        { tx: 6.0, ty: 14.5, pause: 0.6, lookAngles: [0, -Math.PI * 0.5] },
        { tx: 6.0, ty: 10.5, pause: 0.55, lookAngles: [Math.PI, 0] },
      ],
    },
    {
      id: 'l5-mid-ring',
      label: 'Crossing Runner',
      speed: 110,
      hearingRadius: 68,
      sensitivity: 'acoustic',
      loop: true,
      startIndex: 0,
      waypoints: [
        { tx: 10.5, ty: 6.0, pause: 0.5, lookAngles: [0, Math.PI * 0.5] },
        { tx: 18.0, ty: 6.0, pause: 0.5, lookAngles: [Math.PI * 0.5, 0] },
        { tx: 18.0, ty: 11.5, pause: 0.5, lookAngles: [Math.PI, -Math.PI * 0.5] },
        { tx: 10.5, ty: 11.5, pause: 0.5, lookAngles: [-Math.PI * 0.5, Math.PI] },
      ],
    },
    {
      id: 'l5-east-n',
      label: 'Vault Watch N',
      speed: 114,
      hearingRadius: 74,
      sensitivity: 'acoustic',
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 21.5, ty: 5.0, pause: 0.55, lookAngles: [Math.PI * 0.5, 0] },
        { tx: 24.5, ty: 5.0, pause: 0.55, lookAngles: [Math.PI * 0.5, Math.PI] },
      ],
    },
    {
      id: 'l5-east-s',
      label: 'Vault Watch S',
      speed: 112,
      hearingRadius: 70,
      sensitivity: 'curious',
      loop: false,
      startIndex: 1,
      waypoints: [
        { tx: 24.5, ty: 12.0, pause: 0.55, lookAngles: [-Math.PI * 0.5, Math.PI] },
        { tx: 21.5, ty: 12.0, pause: 0.55, lookAngles: [-Math.PI * 0.5, 0] },
      ],
    },
    {
      id: 'l5-vault-guard',
      label: 'Citadel Warden',
      speed: 118,
      hearingRadius: 72,
      sensitivity: 'acoustic',
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 27.8, ty: 3.0, pause: 0.5, lookAngles: [Math.PI * 0.5, Math.PI] },
        { tx: 27.8, ty: 14.5, pause: 0.5, lookAngles: [-Math.PI * 0.5, Math.PI] },
      ],
    },
  ],
  stencils: [
    { text: 'NO REGEN', x: 3.0, y: 2.3 },
    { text: 'RECOVER DECOYS', x: 3.0, y: 3.1 },
    { text: 'SPARE', x: 14.5, y: 3.0 },
    { text: 'BELL', x: 22.5, y: 1.55 },
    { text: 'STEAM', x: 22.5, y: 15.65 },
    { text: 'EXIT', x: 29.0, y: 6.2 },
  ],
  lights: [
    { x: 180, y: 360, radius: 240, color: '148, 197, 255', alpha: 0.08 },
    { x: 560, y: 360, radius: 300, color: '248, 113, 113', alpha: 0.08 },
    { x: 920, y: 110, radius: 170, color: '253, 224, 71', alpha: 0.1 },
    { x: 920, y: 580, radius: 170, color: '103, 232, 249', alpha: 0.09 },
    { x: 1170, y: 360, radius: 210, color: '52, 211, 153', alpha: 0.1 },
  ],
};

// Stage 06: Blackout Core — Grand Finale combining every mechanic:
// restricted non-regen retrievable decoys + caches, 3 noise strengths, timed dual-core switch pair,
// Bell + Steam Valve + PA Speaker, 6 moving vertical & horizontal obstacles, and 7 radio-linked guards
const LEVEL_BLACKOUT_CORE = {
  id: 'stage-06',
  title: 'STAGE 06  //  BLACKOUT CORE',
  spawn: { tx: 2.0, ty: 15.5, angle: 0 },
  vaultDecor: false,
  noAutoRecharge: true,
  retrievableDecoys: true,
  initialCharges: 2,
  maxDecoyCharges: 4,
  radioRelayRadius: 195, // Guards radio nearby squadmates on high-priority alarms (bell/speaker/claxon)
  exitZone: { x: 29, y: 8, w: 2, h: 2, label: 'EXIT' },
  checkpoints: [
    { minTileX: 1, tx: 2.0, ty: 15.5, label: 'West Staging' },
    { minTileX: 9.0, tx: 9.8, ty: 8.5, label: 'Blackout Core' },
    { minTileX: 21.0, tx: 21.5, ty: 8.5, label: 'Relay Breach' },
  ],
  floors: [
    { x: 1, y: 1, w: 7, h: 16, type: 'carpet', zone: 'West Staging' },
    { x: 8, y: 1, w: 12, h: 16, type: 'slate', zone: 'Blackout Core' },
    { x: 20, y: 1, w: 7, h: 5, type: 'grate', zone: 'NE Amplifier Grate' },
    { x: 20, y: 6, w: 7, h: 6, type: 'server', zone: 'Relay Breach' },
    { x: 20, y: 12, w: 7, h: 5, type: 'grate', zone: 'SE Alarm Grate' },
    { x: 27, y: 1, w: 4, h: 16, type: 'vault', zone: 'Blackout Exit' },
  ],
  walls: [
    // Perimeter
    { x: 0, y: 0, w: 32, h: 1 },
    { x: 0, y: 17, w: 32, h: 1 },
    { x: 0, y: 1, w: 1, h: 16 },
    { x: 31, y: 1, w: 1, h: 16 },

    // West low throw-over baffle
    { x: 4, y: 7, w: 1, h: 4, low: true },

    // Mid crossing anchor pier (flanked by vertical gates l6-b1 & l6-b2)
    { x: 8, y: 8, w: 1, h: 2 },

    // Center low throw-over courtyard island
    { x: 14, y: 7, w: 2, h: 4, low: true },

    // East Vault locked partition (Core Gate at y=8..9)
    { x: 27, y: 1, w: 1, h: 7 },
    { x: 27, y: 10, w: 1, h: 7 },
  ],
  doors: [
    { x: 27, y: 8, w: 1, h: 2, orientation: 'v' },
  ],
  gates: [
    {
      id: 'gate-l6-core',
      x: 27,
      y: 8,
      w: 1,
      h: 2,
      targetId: 'l6-sw-a',
      label: 'Core Gate',
    },
  ],
  // Cross-sector timed puzzle: activate Core A and Core B within 12s to open Core Gate!
  targets: [
    {
      id: 'l6-sw-a',
      tx: 12.0,
      ty: 8.5,
      radius: 26,
      gateId: 'gate-l6-core',
      pairGroup: 'core-pair',
      timeLimit: 12.0,
      label: 'Core A',
    },
    {
      id: 'l6-sw-b',
      tx: 22.5,
      ty: 8.5,
      radius: 26,
      gateId: 'gate-l6-core',
      pairGroup: 'core-pair',
      timeLimit: 12.0,
      label: 'Core B',
    },
  ],
  // 6 synchronized moving environmental obstacles (vertical gates, horizontal bulkheads, opposing shutters)
  blockers: [
    {
      id: 'l6-b1',
      axis: 'v',
      col: 8,
      w: 1,
      h: 3,
      minTileY: 1.0,
      maxTileY: 5.0,
      freq: 1.2,
      phase: 0,
      label: 'West Gate N',
      tier: 'standard',
    },
    {
      id: 'l6-b2',
      axis: 'v',
      col: 8,
      w: 1,
      h: 3,
      minTileY: 11.0,
      maxTileY: 14.0,
      freq: 1.3,
      phase: Math.PI,
      label: 'West Gate S',
      tier: 'standard',
    },
    {
      id: 'l6-b3',
      axis: 'h',
      row: 4,
      w: 3,
      h: 1,
      minTileX: 11.0,
      maxTileX: 17.0,
      freq: 1.25,
      phase: 0,
      label: 'Core Sweep N',
      tier: 'fast',
    },
    {
      id: 'l6-b4',
      axis: 'h',
      row: 13,
      w: 3,
      h: 1,
      minTileX: 11.0,
      maxTileX: 17.0,
      freq: 1.25,
      phase: Math.PI,
      label: 'Core Sweep S',
      tier: 'fast',
    },
    {
      id: 'l6-b5',
      axis: 'v',
      col: 20,
      w: 1,
      h: 3,
      minTileY: 1.0,
      maxTileY: 5.0,
      freq: 1.55,
      phase: 0,
      label: 'Core Iris N',
      tier: 'fast',
    },
    {
      id: 'l6-b6',
      axis: 'v',
      col: 20,
      w: 1,
      h: 3,
      minTileY: 9.0,
      maxTileY: 13.0,
      freq: 1.55,
      phase: Math.PI,
      label: 'Core Iris S',
      tier: 'fast',
    },
  ],
  // All 3 interactive distraction fixtures combined in one arena
  distractionNodes: [
    {
      id: 'l6-bell',
      type: 'bell',
      label: 'Alarm Bell',
      tx: 14.5,
      ty: 2.0,
      triggerRadius: 34,
      noiseRadius: 320,
      tier: 'high',
      soundId: 'bell',
      cooldown: 5.0,
    },
    {
      id: 'l6-steam',
      type: 'steam',
      label: 'Steam Valve',
      tx: 14.5,
      ty: 15.0,
      triggerRadius: 34,
      noiseRadius: 245,
      tier: 'medium',
      soundId: 'steam',
      cooldown: 5.0,
    },
    {
      id: 'l6-speaker',
      type: 'speaker',
      label: 'PA Speaker',
      tx: 24.0,
      ty: 2.5,
      triggerRadius: 34,
      noiseRadius: 310,
      tier: 'high',
      soundId: 'speaker',
      cooldown: 5.0,
    },
  ],
  ammoPickups: [
    { id: 'l6-pickup-1', tx: 11.5, ty: 1.8, amount: 1, label: 'Spare Decoy' },
    { id: 'l6-pickup-2', tx: 24.5, ty: 15.5, amount: 1, label: 'Spare Decoy' },
  ],
  hidingSpots: [
    { id: 'l6-w-lockers', type: 'locker', label: 'Staging Lockers', x: 1, y: 1, w: 1, h: 2 },
    { id: 'l6-w-crates', type: 'crates', label: 'Staging Crates', x: 1, y: 7, w: 2, h: 1 },
    { id: 'l6-w-shadow', type: 'shadow', label: 'Shadow Alcove', x: 1, y: 15, w: 2, h: 2 },
    { id: 'l6-m-shadow-ne', type: 'shadow', label: 'Shadow Alcove', x: 16, y: 1, w: 2, h: 1 },
    { id: 'l6-m-shadow-sw', type: 'shadow', label: 'Shadow Alcove', x: 11, y: 16, w: 2, h: 1 },
    { id: 'l6-m-shadow-se', type: 'shadow', label: 'Shadow Alcove', x: 16, y: 16, w: 2, h: 1 },
    { id: 'l6-m-planter-n', type: 'foliage', label: 'Planter Cover', x: 9, y: 5, w: 1, h: 1 },
    { id: 'l6-m-planter-s', type: 'foliage', label: 'Planter Cover', x: 9, y: 12, w: 1, h: 1 },
    { id: 'l6-e-servers', type: 'server_rack', label: 'Core Servers', x: 21, y: 1, w: 2, h: 1 },
    { id: 'l6-e-shadow-s', type: 'shadow', label: 'Shadow Alcove', x: 21, y: 16, w: 2, h: 1 },
    { id: 'l6-e-lockers', type: 'locker', label: 'Vault Lockers', x: 26, y: 14, w: 1, h: 2 },
    { id: 'l6-v-shadow-n', type: 'shadow', label: 'Shadow Alcove', x: 29, y: 1, w: 2, h: 1 },
    { id: 'l6-v-shadow-s', type: 'shadow', label: 'Shadow Alcove', x: 29, y: 16, w: 2, h: 1 },
    { id: 'l6-v-planter-n', type: 'foliage', label: 'Planter Cover', x: 29, y: 6, w: 1, h: 1 },
    { id: 'l6-v-planter-s', type: 'foliage', label: 'Planter Cover', x: 29, y: 11, w: 1, h: 1 },
  ],
  // 7 radio-linked guards spanning West, Blackout Core, Relay Breach, and Extraction Vault
  guards: [
    {
      id: 'l6-west',
      label: 'Staging Watch',
      speed: 96,
      hearingRadius: 60,
      sensitivity: 'curious',
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 6.0, ty: 4.0, pause: 0.65, lookAngles: [Math.PI * 0.5, 0] },
        { tx: 6.0, ty: 13.0, pause: 0.65, lookAngles: [-Math.PI * 0.5, Math.PI] },
      ],
    },
    {
      id: 'l6-mid-north',
      label: 'Bell Sentry N',
      speed: 104,
      hearingRadius: 74,
      sensitivity: 'acoustic',
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 11.5, ty: 2.5, pause: 0.55, lookAngles: [0, Math.PI * 0.5] },
        { tx: 17.5, ty: 2.5, pause: 0.55, lookAngles: [Math.PI, Math.PI * 0.5] },
      ],
    },
    {
      id: 'l6-mid-ring',
      label: 'Core Runner',
      speed: 108,
      hearingRadius: 66,
      sensitivity: 'normal',
      loop: true,
      startIndex: 0,
      waypoints: [
        { tx: 10.5, ty: 6.0, pause: 0.5, lookAngles: [0, Math.PI * 0.5] },
        { tx: 18.0, ty: 6.0, pause: 0.5, lookAngles: [Math.PI * 0.5, 0] },
        { tx: 18.0, ty: 11.5, pause: 0.5, lookAngles: [Math.PI, -Math.PI * 0.5] },
        { tx: 10.5, ty: 11.5, pause: 0.5, lookAngles: [-Math.PI * 0.5, Math.PI] },
      ],
    },
    {
      id: 'l6-mid-south',
      label: 'Steam Sentry S',
      speed: 102,
      hearingRadius: 64,
      sensitivity: 'curious',
      loop: false,
      startIndex: 1,
      waypoints: [
        { tx: 17.5, ty: 14.5, pause: 0.55, lookAngles: [Math.PI, -Math.PI * 0.5] },
        { tx: 11.5, ty: 14.5, pause: 0.55, lookAngles: [0, -Math.PI * 0.5] },
      ],
    },
    {
      id: 'l6-east-north',
      label: 'Relay Watch N',
      speed: 114,
      hearingRadius: 72,
      sensitivity: 'acoustic',
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 22.5, ty: 5.0, pause: 0.5, lookAngles: [Math.PI * 0.5, 0] },
        { tx: 25.5, ty: 5.0, pause: 0.5, lookAngles: [Math.PI * 0.5, Math.PI] },
      ],
    },
    {
      id: 'l6-east-south',
      label: 'Relay Watch S',
      speed: 112,
      hearingRadius: 68,
      sensitivity: 'curious',
      loop: false,
      startIndex: 1,
      waypoints: [
        { tx: 25.5, ty: 12.0, pause: 0.5, lookAngles: [-Math.PI * 0.5, Math.PI] },
        { tx: 22.5, ty: 12.0, pause: 0.5, lookAngles: [-Math.PI * 0.5, 0] },
      ],
    },
    {
      id: 'l6-warden',
      label: 'Blackout Warden',
      speed: 118,
      hearingRadius: 76,
      sensitivity: 'acoustic',
      loop: false,
      startIndex: 0,
      waypoints: [
        { tx: 28.2, ty: 3.0, pause: 0.5, lookAngles: [Math.PI * 0.5, Math.PI] },
        { tx: 28.2, ty: 14.5, pause: 0.5, lookAngles: [-Math.PI * 0.5, Math.PI] },
      ],
    },
  ],
  stencils: [
    { text: 'RADIO LINK', x: 3.5, y: 2.3 },
    { text: 'CORE A (12s)', x: 12.0, y: 10.6 },
    { text: 'CORE B', x: 22.5, y: 10.6 },
    { text: 'BELL', x: 14.5, y: 1.2 },
    { text: 'STEAM', x: 14.5, y: 16.05 },
    { text: 'SPEAKER', x: 24.0, y: 1.55 },
    { text: 'FINALE', x: 29.0, y: 6.2 },
  ],
  lights: [
    { x: 160, y: 360, radius: 240, color: '148, 197, 255', alpha: 0.08 },
    { x: 580, y: 90, radius: 180, color: '253, 224, 71', alpha: 0.1 },
    { x: 580, y: 360, radius: 300, color: '248, 113, 113', alpha: 0.07 },
    { x: 580, y: 610, radius: 170, color: '103, 232, 249', alpha: 0.09 },
    { x: 960, y: 110, radius: 180, color: '192, 132, 252', alpha: 0.1 },
    { x: 940, y: 360, radius: 210, color: '245, 158, 11', alpha: 0.09 },
    { x: 1170, y: 360, radius: 210, color: '52, 211, 153', alpha: 0.11 },
  ],
};

const LEVELS = [
  LEVEL_TRAINING,
  LEVEL_VAULT_WING,
  LEVEL_RELAY_COMPLEX,
  LEVEL_ACOUSTICS_LAB,
  LEVEL_CITADEL,
  LEVEL_BLACKOUT_CORE,
];
let currentLevelIndex = 0;
let MAP = LEVELS[0];
let GUARD_ROUTES = MAP.guards;

const canvas = document.getElementById('gameCanvas');
const ctx = canvas ? canvas.getContext('2d') : null;

if (!canvas || !ctx) {
  throw new Error('Could not initialize HTML5 2D Canvas context.');
}

// Offscreen canvas caches the static environment at the current backing resolution.
const staticCanvas = document.createElement('canvas');
const staticCtx = staticCanvas.getContext('2d');

// Lookup grids for O(1) wall queries (rebuilt dynamically on level load).
const wallGrid = new Uint8Array(GAME_CONFIG.cols * GAME_CONFIG.rows);
const lowWallGrid = new Uint8Array(GAME_CONFIG.cols * GAME_CONFIG.rows);

function rebuildWallGrid() {
  wallGrid.fill(0);
  lowWallGrid.fill(0);
  for (const wall of MAP.walls) {
    for (let row = wall.y; row < wall.y + wall.h; row += 1) {
      for (let col = wall.x; col < wall.x + wall.w; col += 1) {
        if (col >= 0 && col < GAME_CONFIG.cols && row >= 0 && row < GAME_CONFIG.rows) {
          wallGrid[row * GAME_CONFIG.cols + col] = 1;
          if (wall.low) {
            lowWallGrid[row * GAME_CONFIG.cols + col] = 1;
          }
        }
      }
    }
  }
}

rebuildWallGrid();

function isWallTile(col, row) {
  if (col < 0 || col >= GAME_CONFIG.cols || row < 0 || row >= GAME_CONFIG.rows) {
    return true;
  }
  return wallGrid[row * GAME_CONFIG.cols + col] === 1;
}

function isLowWallTile(col, row) {
  if (col < 0 || col >= GAME_CONFIG.cols || row < 0 || row >= GAME_CONFIG.rows) {
    return false;
  }
  return lowWallGrid[row * GAME_CONFIG.cols + col] === 1;
}

function isThrowBlockingWall(col, row, z) {
  if (!isWallTile(col, row)) {
    return false;
  }
  // High-arc decoy throws sail cleanly over waist-high training baffle walls.
  if (z >= 18 && isLowWallTile(col, row)) {
    return false;
  }
  return true;
}

function tileRectToPx(rect) {
  const s = GAME_CONFIG.tileSize;
  return {
    x: rect.x * s,
    y: rect.y * s,
    w: rect.w * s,
    h: rect.h * s,
  };
}

// Deterministic pseudo-random helper so surface textures stay stable across resizes.
function seededRand(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

const dustMotes = Array.from({ length: 22 }, (_, i) => ({
  x: 60 + seededRand(i * 3.1) * (GAME_CONFIG.width - 120),
  y: 60 + seededRand(i * 5.7) * (GAME_CONFIG.height - 120),
  radius: 0.9 + seededRand(i * 7.3) * 1.4,
  vx: (seededRand(i * 11.1) - 0.5) * 10,
  vy: (seededRand(i * 13.3) - 0.5) * 8,
  phase: seededRand(i * 17.9) * Math.PI * 2,
}));

function createGuards() {
  const s = GAME_CONFIG.tileSize;
  return GUARD_ROUTES.map((route, idx) => {
    const waypoints = route.waypoints.map((wp) => ({
      x: wp.tx * s,
      y: wp.ty * s,
      pause: wp.pause || 0,
      lookAngles: wp.lookAngles || [],
    }));
    const startIdx = route.startIndex % waypoints.length;
    const nextIdx = (startIdx + 1) % waypoints.length;
    const start = waypoints[startIdx];
    const next = waypoints[nextIdx];
    return {
      id: route.id,
      label: route.label,
      speed: route.speed,
      radius: GUARD_CONFIG.radius,
      loop: route.loop,
      direction: 1,
      waypoints,
      waypointIndex: startIdx,
      x: start.x,
      y: start.y,
      angle: Math.atan2(next.y - start.y, next.x - start.x),
      mode: 'patrol',
      pauseTimer: 0,
      pauseDuration: 0,
      investigatePath: [],
      investigateTarget: null,
      investigateSource: null,
      responseProfile: SOUND_RESPONSES.chime,
      sensitivity: route.sensitivity || 'normal',
      alertTimer: 0,
      inspectTimer: 0,
      inspectDurationCurrent: GUARD_CONFIG.inspectDuration,
      alertPulse: 0,
      hearingRadius: route.hearingRadius || GUARD_CONFIG.hearingRadius,
      hearingFlash: 0,
      heardFrom: null,
      heardLineTimer: 0,
      moving: false,
      walkPhase: idx * 1.3,
      prevStepCycle: 0,
      stepSide: 1,
      ledPhase: idx * 1.9,
      conePolygon: [],
    };
  });
}

const state = {
  running: false,
  elapsed: 0,
  lastTimestamp: 0,
  dpr: 1,
  fps: 0,
  frameCount: 0,
  fpsTimer: 0,
  player: {
    x: PLAYER_CONFIG.spawnTileX * GAME_CONFIG.tileSize,
    y: PLAYER_CONFIG.spawnTileY * GAME_CONFIG.tileSize,
    vx: 0,
    vy: 0,
    radius: PLAYER_CONFIG.radius,
    angle: 0,
    moving: false,
    sneaking: false,
    hiddenSpot: null,
    floor: null,
    walkPhase: 0,
    stepSide: 1,
    prevStepCycle: 0,
    cloakBlend: 0,
  },
  decoyAmmo: {
    charges: DECOY_CONFIG.maxCharges,
    rechargeTimer: 0,
    cooldown: 0,
    strengthIndex: 1, // Default: CHIME
    charging: false,
    chargeKey: null,
    chargeTime: 0,
    chargeDist: DECOY_CONFIG.minThrowRange,
    chargeDir: 1,
  },
  decoys: [],
  noiseEvents: [],
  landingSparks: [],
  contactFlashes: [],
  collisions: {
    wall: false,
    object: null,
    guard: null,
    decoy: null,
    label: '',
    bumpCooldown: 0,
    decoyBumpCooldown: 0,
    lastHitTimer: 0,
  },
  guards: createGuards(),
  ripples: [],
  blockers: [],
  gates: [],
  targets: [],
  distractionNodes: [],
  steamClouds: [],
  ammoPickups: [],
  checkpointIndex: 0,
  sightExposure: 0,
  spottedTimer: 0,
  levelComplete: false,
  bannerText: '',
  bannerColor: '#5eead4',
  bannerTimer: 0,
  input: {
    keys: new Set(),
    pointer: {
      x: GAME_CONFIG.width / 2,
      y: GAME_CONFIG.height / 2,
      inside: false,
      down: false,
    },
  },
};

function getFloorAt(col, row) {
  for (let i = MAP.floors.length - 1; i >= 0; i -= 1) {
    const f = MAP.floors[i];
    if (col >= f.x && col < f.x + f.w && row >= f.y && row < f.y + f.h) {
      return f;
    }
  }
  return null;
}

const SOLID_OBJECT_TYPES = new Set(['locker', 'crates', 'server_rack']);

// Exact pixel bounding boxes for solid prop objects (rebuilt on level load).
let OBJECT_COLLIDERS = [];
const objectGrid = new Uint8Array(GAME_CONFIG.cols * GAME_CONFIG.rows);

function rebuildObjectColliders() {
  OBJECT_COLLIDERS = MAP.hidingSpots
    .filter((spot) => SOLID_OBJECT_TYPES.has(spot.type))
    .map((spot) => {
      const px = tileRectToPx(spot);
      const pad = spot.type === 'server_rack' ? 4 : 5;
      return {
        id: spot.id,
        type: spot.type,
        label: spot.label,
        tileX: spot.x,
        tileY: spot.y,
        tileW: spot.w,
        tileH: spot.h,
        x: px.x + pad,
        y: px.y + pad,
        w: px.w - pad * 2,
        h: px.h - pad * 2,
      };
    });

  objectGrid.fill(0);
  for (const obj of OBJECT_COLLIDERS) {
    for (let row = obj.tileY; row < obj.tileY + obj.tileH; row += 1) {
      for (let col = obj.tileX; col < obj.tileX + obj.tileW; col += 1) {
        if (col >= 0 && col < GAME_CONFIG.cols && row >= 0 && row < GAME_CONFIG.rows) {
          objectGrid[row * GAME_CONFIG.cols + col] = 1;
        }
      }
    }
  }
}

rebuildObjectColliders();

function createBlockers() {
  const s = GAME_CONFIG.tileSize;
  return (MAP.blockers || []).map((b) => {
    const axis = b.axis || 'v';
    if (axis === 'h') {
      const startTileX = b.minTileX + (0.5 + 0.5 * Math.sin(b.phase)) * (b.maxTileX - b.minTileX);
      return {
        id: b.id,
        label: b.label,
        tier: b.tier || 'standard',
        axis: 'h',
        row: b.row,
        w: b.w * s,
        h: b.h * s,
        minX: b.minTileX * s,
        maxX: b.maxTileX * s,
        freq: b.freq,
        phase: b.phase,
        x: startTileX * s,
        y: b.row * s + 4,
        rw: b.w * s,
        rh: b.h * s - 8,
        vx: 0,
        vy: 0,
      };
    }

    const startTileY = b.minTileY + (0.5 + 0.5 * Math.sin(b.phase)) * (b.maxTileY - b.minTileY);
    return {
      id: b.id,
      label: b.label,
      tier: b.tier || 'standard',
      axis: 'v',
      col: b.col,
      w: b.w * s,
      h: b.h * s,
      minY: b.minTileY * s,
      maxY: b.maxTileY * s,
      freq: b.freq,
      phase: b.phase,
      x: b.col * s + 4,
      y: startTileY * s,
      rw: b.w * s - 8,
      rh: b.h * s,
      vx: 0,
      vy: 0,
    };
  });
}

function createGates() {
  const s = GAME_CONFIG.tileSize;
  return (MAP.gates || []).map((g) => ({
    id: g.id,
    label: g.label,
    targetId: g.targetId,
    baseX: g.x * s + 6,
    baseY: g.y * s,
    w: g.w * s - 12,
    h: g.h * s,
    unlocked: false,
    openProgress: 0,
  }));
}

function createTargets() {
  const s = GAME_CONFIG.tileSize;
  return (MAP.targets || []).map((t) => ({
    id: t.id,
    label: t.label,
    gateId: t.gateId,
    pairGroup: t.pairGroup || null,
    timeLimit: t.timeLimit || 0,
    timer: 0,
    locked: false,
    x: t.tx * s,
    y: t.ty * s,
    radius: t.radius,
    hit: false,
    hitFlash: 0,
  }));
}

function createDistractionNodes() {
  const s = GAME_CONFIG.tileSize;
  return (MAP.distractionNodes || []).map((n) => ({
    id: n.id,
    type: n.type,
    label: n.label,
    x: n.tx * s,
    y: n.ty * s,
    triggerRadius: n.triggerRadius || 34,
    noiseRadius: n.noiseRadius || 260,
    tier: n.tier || 'medium',
    soundId: n.soundId || n.type,
    cooldownDuration: n.cooldown || 4.0,
    cooldown: 0,
    pulse: 0,
  }));
}

function createAmmoPickups() {
  const s = GAME_CONFIG.tileSize;
  return (MAP.ammoPickups || []).map((p) => ({
    id: p.id,
    label: p.label || 'Spare Decoy',
    amount: p.amount || 1,
    x: p.tx * s,
    y: p.ty * s,
    collected: false,
  }));
}

function getMaxDecoyCharges() {
  return MAP.maxDecoyCharges || DECOY_CONFIG.maxCharges;
}

function getInitialDecoyCharges() {
  return MAP.initialCharges !== undefined ? MAP.initialCharges : getMaxDecoyCharges();
}

function getDynamicBarrierRects() {
  const rects = [];
  for (const b of state.blockers) {
    rects.push({ x: b.x, y: b.y, w: b.rw, h: b.rh, kind: 'blocker', label: b.label });
  }
  for (const g of state.gates) {
    if (g.openProgress < 0.96) {
      const closedH = g.h * (1 - g.openProgress);
      rects.push({ x: g.baseX, y: g.baseY, w: g.w, h: closedH, kind: 'gate', label: g.label });
    }
  }
  return rects;
}

function showBanner(text, color = '#5eead4', duration = 2.0) {
  state.bannerText = text;
  state.bannerColor = color;
  state.bannerTimer = duration;
}

function respawnAtCheckpoint() {
  const cps = MAP.checkpoints || [{ minTileX: 0, tx: MAP.spawn.tx, ty: MAP.spawn.ty, label: 'Start' }];
  const cp = cps[Math.min(state.checkpointIndex, cps.length - 1)];
  const s = GAME_CONFIG.tileSize;

  state.player.x = cp.tx * s;
  state.player.y = cp.ty * s;
  state.player.vx = 0;
  state.player.vy = 0;
  state.player.angle = 0;
  state.player.moving = false;
  state.sightExposure = 0;
  state.spottedTimer = 0;
  state.decoyAmmo.charges = getInitialDecoyCharges();
  state.decoyAmmo.rechargeTimer = 0;
  state.decoyAmmo.cooldown = 0;
  state.decoyAmmo.charging = false;
  state.ammoPickups = createAmmoPickups();
  state.decoys = [];
  state.noiseEvents = [];
  state.ripples = [];
  state.landingSparks = [];
  state.contactFlashes = [];
  state.guards = createGuards();
  for (const guard of state.guards) {
    updateGuardCone(guard);
  }
}

function getActiveNoiseStrength() {
  return NOISE_STRENGTHS[state.decoyAmmo.strengthIndex] || NOISE_STRENGTHS[1];
}

function cycleNoiseStrength(delta = 1) {
  const n = NOISE_STRENGTHS.length;
  state.decoyAmmo.strengthIndex = (state.decoyAmmo.strengthIndex + delta + n) % n;
  const st = getActiveNoiseStrength();
  const maxR = st.maxThrowRange;
  if (state.decoyAmmo.chargeDist > maxR) {
    state.decoyAmmo.chargeDist = maxR;
  }
  showBanner(
    `NOISE: ${st.label}  (${st.shortLabel} ${(maxR / GAME_CONFIG.tileSize).toFixed(1)}m | Cost: ${st.cost})`,
    st.colorHex,
    1.5
  );
}

function computeDecoyNoiseRadius(tier, strength = getActiveNoiseStrength()) {
  const base = DECOY_CONFIG.noiseRadiusByTier[tier] || DECOY_CONFIG.noiseRadiusByTier.medium;
  return Math.round(base * strength.radiusMultiplier);
}

function loadLevel(index) {
  currentLevelIndex = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
  MAP = LEVELS[currentLevelIndex];
  GUARD_ROUTES = MAP.guards;

  rebuildWallGrid();
  rebuildObjectColliders();

  state.blockers = createBlockers();
  state.gates = createGates();
  state.targets = createTargets();
  state.distractionNodes = createDistractionNodes();
  state.steamClouds = [];
  state.checkpointIndex = 0;
  state.levelComplete = false;
  state.bannerTimer = 0;
  state.bannerText = '';
  respawnAtCheckpoint();

  if (currentLevelIndex === 0) {
    showBanner('STAGE 01: Hit Target With Decoy', '#fbbf24', 2.6);
  } else if (currentLevelIndex === 1) {
    showBanner('STAGE 02: Vault Wing', '#7dd3fc', 2.0);
  } else if (currentLevelIndex === 2) {
    showBanner('STAGE 03: Relay Complex — [Q] Whisper / Chime / Claxon', '#fb7185', 3.0);
  } else if (currentLevelIndex === 3) {
    showBanner('STAGE 04: Acoustics Lab — Timed Switches & Sound Fixtures', '#c084fc', 3.2);
  } else if (currentLevelIndex === 4) {
    showBanner('STAGE 05: The Citadel — 2 Decoys, No Regen, Recover & Collect!', '#f87171', 3.4);
  } else {
    showBanner('FINALE: Blackout Core — All Mechanics & Radio-Linked AI', '#fde047', 3.6);
  }

  buildStaticLayer();
}

function isObjectTile(col, row) {
  if (col < 0 || col >= GAME_CONFIG.cols || row < 0 || row >= GAME_CONFIG.rows) {
    return false;
  }
  return objectGrid[row * GAME_CONFIG.cols + col] === 1;
}

function isNavBlocked(col, row) {
  return isWallTile(col, row) || isObjectTile(col, row);
}

function getHidingSpotAt(col, row) {
  for (const spot of MAP.hidingSpots) {
    if (col >= spot.x && col < spot.x + spot.w && row >= spot.y && row < spot.y + spot.h) {
      return spot;
    }
  }
  return null;
}

function getHidingSpotForEntity(x, y, radius) {
  const s = GAME_CONFIG.tileSize;
  const col = Math.floor(x / s);
  const row = Math.floor(y / s);

  // Inside a walkable concealment spot (shadow alcove, foliage planter, curtain).
  for (const spot of MAP.hidingSpots) {
    if (SOLID_OBJECT_TYPES.has(spot.type)) {
      continue;
    }
    if (col >= spot.x && col < spot.x + spot.w && row >= spot.y && row < spot.y + spot.h) {
      return spot;
    }
  }

  // Tucked flush beside a solid cover object (locker, crates, server rack).
  const hideMargin = radius + 10;
  for (const obj of OBJECT_COLLIDERS) {
    const closestX = Math.max(obj.x, Math.min(x, obj.x + obj.w));
    const closestY = Math.max(obj.y, Math.min(y, obj.y + obj.h));
    if (Math.hypot(x - closestX, y - closestY) <= hideMargin) {
      return { id: obj.id, type: obj.type, label: obj.label, x: obj.tileX, y: obj.tileY, w: obj.tileW, h: obj.tileH };
    }
  }

  return null;
}

function drawFloors(target) {
  const s = GAME_CONFIG.tileSize;

  for (const floor of MAP.floors) {
    const style = FLOOR_TYPES[floor.type];
    const px = tileRectToPx(floor);

    target.save();
    target.beginPath();
    target.rect(px.x, px.y, px.w, px.h);
    target.clip();

    // Base tiles
    for (let row = floor.y; row < floor.y + floor.h; row += 1) {
      for (let col = floor.x; col < floor.x + floor.w; col += 1) {
        const tx = col * s;
        const ty = row * s;
        const alt = (col + row) % 2 === 1;
        const tileSeed = col * 37 + row * 91;

        target.fillStyle = alt && floor.type === 'slate' ? style.alt : style.base;
        target.fillRect(tx, ty, s, s);

        if (floor.type === 'carpet') {
          target.fillStyle = 'rgba(255, 255, 255, 0.018)';
          for (let ly = 4; ly < s; ly += 6) {
            target.fillRect(tx, ty + ly, s, 1);
          }
        } else if (floor.type === 'grate') {
          // Industrial slotted metal grating signals a noisy surface.
          target.fillStyle = 'rgba(7, 11, 18, 0.55)';
          for (let gy = 5; gy < s - 3; gy += 8) {
            target.fillRect(tx + 5, ty + gy, s - 10, 3);
          }
          target.fillStyle = 'rgba(148, 163, 184, 0.09)';
          target.fillRect(tx + 2, ty + 2, 2, 2);
          target.fillRect(tx + s - 4, ty + 2, 2, 2);
          target.fillRect(tx + 2, ty + s - 4, 2, 2);
          target.fillRect(tx + s - 4, ty + s - 4, 2, 2);
        } else if (floor.type === 'server') {
          target.strokeStyle = 'rgba(56, 189, 248, 0.06)';
          target.lineWidth = 1;
          target.strokeRect(tx + 10.5, ty + 10.5, s - 21, s - 21);
        } else if (floor.type === 'concrete' || floor.type === 'utility') {
          // Subtle micro-speckle texture
          for (let k = 0; k < 5; k += 1) {
            const sx = tx + seededRand(tileSeed + k * 2.3) * s;
            const sy = ty + seededRand(tileSeed + k * 5.1) * s;
            const bright = seededRand(tileSeed + k * 8.7) > 0.5;
            target.fillStyle = bright
              ? 'rgba(148, 163, 184, 0.055)'
              : 'rgba(2, 6, 23, 0.14)';
            target.fillRect(sx, sy, 2, 2);
          }
        } else if (floor.type === 'vault') {
          target.fillStyle = alt ? 'rgba(255, 255, 255, 0.015)' : 'rgba(0, 0, 0, 0.06)';
          target.fillRect(tx + 2, ty + 2, s - 4, s - 4);
        }

        // Tile grout line
        target.strokeStyle = style.seam;
        target.lineWidth = 1;
        target.strokeRect(tx + 0.5, ty + 0.5, s - 1, s - 1);
      }
    }

    // Room-specific floor inlays (Vault Wing showcase decorations)
    if (MAP.vaultDecor && floor.type === 'carpet') {
      target.strokeStyle = 'rgba(99, 132, 186, 0.18)';
      target.lineWidth = 2;
      target.strokeRect(px.x + 56, px.y + 52, px.w - 112, px.h - 92);
      target.fillStyle = 'rgba(56, 82, 128, 0.18)';
      target.fillRect(px.x + 60, px.y + 56, px.w - 120, px.h - 100);
    } else if (MAP.vaultDecor && floor.type === 'corridor') {
      // Guide strips along the North Hall
      target.fillStyle = 'rgba(56, 189, 248, 0.14)';
      target.fillRect(px.x + 40, px.y + 56, px.w - 80, 2);
      target.fillRect(px.x + 40, px.y + 102, px.w - 80, 2);
    } else if (MAP.vaultDecor && floor.type === 'slate') {
      // Central Atrium runner & geometric medallion framing the kiosk
      const cx = 16.5 * s;
      const cy = 9 * s;
      target.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      target.lineWidth = 2;
      target.strokeRect(11.5 * s, 5.75 * s, 10 * s, 6.5 * s);

      target.fillStyle = 'rgba(20, 48, 64, 0.28)';
      target.beginPath();
      target.moveTo(cx, cy - 116);
      target.lineTo(cx + 152, cy);
      target.lineTo(cx, cy + 116);
      target.lineTo(cx - 152, cy);
      target.closePath();
      target.fill();
      target.strokeStyle = 'rgba(56, 189, 248, 0.16)';
      target.stroke();
    } else if (MAP.vaultDecor && floor.type === 'vault') {
      // Security perimeter frame and recessed vault target pad
      const padX = 27.5 * s;
      const padY = 9.5 * s;
      target.strokeStyle = 'rgba(245, 158, 11, 0.24)';
      target.lineWidth = 2;
      target.setLineDash([10, 6]);
      target.strokeRect(24.35 * s, 7.35 * s, 6.3 * s, 4.3 * s);
      target.setLineDash([]);

      // Conduit line connecting server room doorway to vault pad
      target.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      target.lineWidth = 3;
      target.beginPath();
      target.moveTo(29 * s, 6 * s);
      target.lineTo(29 * s, 9.5 * s);
      target.lineTo(padX + 46, padY);
      target.stroke();

      // Vault centerpiece ring
      target.fillStyle = '#141a25';
      target.beginPath();
      target.arc(padX, padY, 44, 0, Math.PI * 2);
      target.fill();

      target.strokeStyle = 'rgba(245, 158, 11, 0.45)';
      target.lineWidth = 2;
      target.beginPath();
      target.arc(padX, padY, 44, 0, Math.PI * 2);
      target.stroke();

      target.strokeStyle = 'rgba(245, 158, 11, 0.25)';
      target.lineWidth = 1.5;
      target.beginPath();
      target.arc(padX, padY, 30, 0, Math.PI * 2);
      target.stroke();
    }

    target.restore();
  }

  // Exit extraction mat driven by MAP.exitZone
  if (MAP.exitZone) {
    const ex = MAP.exitZone.x * s + 2;
    const ey = MAP.exitZone.y * s + 4;
    const ew = MAP.exitZone.w * s - 4;
    const eh = MAP.exitZone.h * s - 8;
    target.save();
    target.fillStyle = 'rgba(16, 185, 129, 0.16)';
    target.fillRect(ex, ey, ew, eh);
    target.strokeStyle = 'rgba(52, 211, 153, 0.58)';
    target.lineWidth = 1.8;
    target.setLineDash([6, 4]);
    target.strokeRect(ex + 1, ey + 1, ew - 2, eh - 2);
    target.setLineDash([]);

    target.fillStyle = 'rgba(52, 211, 153, 0.88)';
    target.font = '700 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    target.textAlign = 'center';
    target.textBaseline = 'middle';
    target.fillText(MAP.exitZone.label || 'EXIT', ex + ew / 2, ey + eh / 2);
    target.restore();
  }
}

function drawBlockerTracks(target) {
  const s = GAME_CONFIG.tileSize;
  const blockers = MAP.blockers || [];
  if (blockers.length === 0) {
    return;
  }

  target.save();
  for (const b of blockers) {
    if (b.axis === 'h') {
      const y = b.row * s;
      const xLeft = b.minTileX * s;
      const xRight = (b.maxTileX + b.w) * s;
      const centerY = y + (b.h * s) / 2;

      target.fillStyle = 'rgba(9, 13, 22, 0.72)';
      target.fillRect(xLeft, y + 12, xRight - xLeft, b.h * s - 24);

      target.strokeStyle =
        b.tier === 'fast' ? 'rgba(248, 113, 113, 0.34)' : 'rgba(56, 189, 248, 0.28)';
      target.lineWidth = 2;
      target.setLineDash([8, 8]);
      target.beginPath();
      target.moveTo(xLeft + 6, centerY);
      target.lineTo(xRight - 6, centerY);
      target.stroke();
      target.setLineDash([]);

      target.fillStyle = b.tier === 'fast' ? '#7f1d1d' : '#1e3a5f';
      target.fillRect(xLeft, y + 8, 4, b.h * s - 16);
      target.fillRect(xRight - 4, y + 8, 4, b.h * s - 16);
      continue;
    }

    const x = b.col * s;
    const yTop = b.minTileY * s;
    const yBot = (b.maxTileY + b.h) * s;
    const centerX = x + (b.w * s) / 2;

    // Recessed dark floor track slot
    target.fillStyle = 'rgba(9, 13, 22, 0.72)';
    target.fillRect(x + 12, yTop, b.w * s - 24, yBot - yTop);

    // Center rail line & subtle tick marks
    target.strokeStyle =
      b.tier === 'fast' ? 'rgba(248, 113, 113, 0.34)' : 'rgba(56, 189, 248, 0.28)';
    target.lineWidth = 2;
    target.setLineDash([8, 8]);
    target.beginPath();
    target.moveTo(centerX, yTop + 6);
    target.lineTo(centerX, yBot - 6);
    target.stroke();
    target.setLineDash([]);

    // End-stop brackets
    target.fillStyle = b.tier === 'fast' ? '#7f1d1d' : '#1e3a5f';
    target.fillRect(x + 8, yTop, b.w * s - 16, 4);
    target.fillRect(x + 8, yBot - 4, b.w * s - 16, 4);
  }
  target.restore();
}

function drawHazardStripes(target, x, y, w, h, color) {
  target.save();
  target.beginPath();
  target.rect(x, y, w, h);
  target.clip();

  target.fillStyle = 'rgba(15, 23, 42, 0.7)';
  target.fillRect(x, y, w, h);

  target.strokeStyle = color;
  target.lineWidth = 4;
  target.beginPath();
  for (let offset = -h; offset < w + h; offset += 10) {
    target.moveTo(x + offset, y + h);
    target.lineTo(x + offset + h, y);
  }
  target.stroke();
  target.restore();
}

function drawDoors(target) {
  for (const door of MAP.doors) {
    const px = tileRectToPx(door);
    const isGrateDoor =
      (door.x === 9 && door.y === 14) ||
      (door.x === 23 && door.y === 14) ||
      door.y === 13;

    target.save();
    if (door.orientation === 'v') {
      const stripW = 14;
      const stripX = px.x + (px.w - stripW) / 2;
      target.fillStyle = '#253143';
      target.fillRect(stripX, px.y, stripW, px.h);
      target.strokeStyle = isGrateDoor
        ? 'rgba(245, 158, 11, 0.35)'
        : 'rgba(148, 163, 184, 0.25)';
      target.lineWidth = 1;
      target.strokeRect(stripX + 0.5, px.y + 0.5, stripW - 1, px.h - 1);

      if (isGrateDoor) {
        drawHazardStripes(target, stripX + 1, px.y + 2, 4, px.h - 4, 'rgba(245, 158, 11, 0.42)');
      }

      // Faint jamb notches
      target.fillStyle = 'rgba(56, 189, 248, 0.45)';
      target.fillRect(stripX + 5, px.y + 2, 4, 3);
      target.fillRect(stripX + 5, px.y + px.h - 5, 4, 3);
    } else {
      const stripH = 14;
      const stripY = px.y + (px.h - stripH) / 2;
      target.fillStyle = '#253143';
      target.fillRect(px.x, stripY, px.w, stripH);
      target.strokeStyle = isGrateDoor
        ? 'rgba(245, 158, 11, 0.35)'
        : 'rgba(148, 163, 184, 0.25)';
      target.lineWidth = 1;
      target.strokeRect(px.x + 0.5, stripY + 0.5, px.w - 1, stripH - 1);

      if (isGrateDoor) {
        drawHazardStripes(target, px.x + 2, stripY + 1, px.w - 4, 4, 'rgba(245, 158, 11, 0.42)');
      }

      target.fillStyle = 'rgba(56, 189, 248, 0.45)';
      target.fillRect(px.x + 2, stripY + 5, 3, 4);
      target.fillRect(px.x + px.w - 5, stripY + 5, 3, 4);
    }
    target.restore();
  }
}

function drawStencils(target) {
  const s = GAME_CONFIG.tileSize;
  target.save();
  target.font = '700 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  target.textAlign = 'center';
  target.textBaseline = 'middle';
  target.fillStyle = 'rgba(203, 213, 225, 0.22)';

  for (const label of MAP.stencils) {
    target.fillText(label.text, label.x * s, label.y * s);
  }
  target.restore();
}

function drawWallShadows(target) {
  const s = GAME_CONFIG.tileSize;

  // Directional soft shadow cast from walls onto floor tiles below/right
  target.save();
  target.fillStyle = 'rgba(2, 6, 23, 0.42)';
  for (let row = 0; row < GAME_CONFIG.rows; row += 1) {
    for (let col = 0; col < GAME_CONFIG.cols; col += 1) {
      if (!isWallTile(col, row)) {
        continue;
      }
      const x = col * s;
      const y = row * s;

      if (!isWallTile(col, row + 1)) {
        const grad = target.createLinearGradient(0, y + s, 0, y + s + 16);
        grad.addColorStop(0, 'rgba(2, 6, 23, 0.48)');
        grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
        target.fillStyle = grad;
        target.fillRect(x, y + s, s + (isWallTile(col + 1, row + 1) ? 0 : 6), 16);
      }

      if (!isWallTile(col + 1, row)) {
        const grad = target.createLinearGradient(x + s, 0, x + s + 12, 0);
        grad.addColorStop(0, 'rgba(2, 6, 23, 0.36)');
        grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
        target.fillStyle = grad;
        target.fillRect(x + s, y, 12, s);
      }
    }
  }
  target.restore();
}

function drawWalls(target) {
  const s = GAME_CONFIG.tileSize;
  const bevelH = 11;

  for (let row = 0; row < GAME_CONFIG.rows; row += 1) {
    for (let col = 0; col < GAME_CONFIG.cols; col += 1) {
      if (!isWallTile(col, row)) {
        continue;
      }

      const x = col * s;
      const y = row * s;
      const openN = !isWallTile(col, row - 1);
      const openS = !isWallTile(col, row + 1);
      const openW = !isWallTile(col - 1, row);
      const openE = !isWallTile(col + 1, row);

      // Wall top cap (low throw-over baffle walls use a sleeker slate-blue tint)
      const isLow = isLowWallTile(col, row);
      target.fillStyle = isLow ? '#1a2838' : '#0e1522';
      target.fillRect(x, y, s, s);

      // Subtle top panel inset for architectural texture
      target.fillStyle = isLow ? '#24384e' : '#131d2e';
      target.fillRect(
        x + (openW ? 4 : 0),
        y + (openN ? 4 : 0),
        s - (openW ? 4 : 0) - (openE ? 4 : 0),
        s - (openN ? 4 : 0) - (openS ? bevelH + 2 : 0)
      );

      if (isLow) {
        target.strokeStyle = 'rgba(125, 211, 252, 0.45)';
        target.lineWidth = 1.5;
        target.setLineDash([5, 4]);
        target.strokeRect(x + 6, y + 4, s - 12, s - (openS ? bevelH + 6 : 8));
        target.setLineDash([]);
      }

      // Diagonal hatching faintly on interior cover blocks
      if (row > 0 && row < GAME_CONFIG.rows - 1 && col > 0 && col < GAME_CONFIG.cols - 1) {
        target.save();
        target.beginPath();
        target.rect(x + 2, y + 2, s - 4, s - (openS ? bevelH + 2 : 4));
        target.clip();
        target.strokeStyle = 'rgba(148, 163, 184, 0.04)';
        target.lineWidth = 1;
        target.beginPath();
        for (let k = -s; k < s * 2; k += 10) {
          target.moveTo(x + k, y + s);
          target.lineTo(x + k + s, y);
        }
        target.stroke();
        target.restore();
      }

      // 2.5D south-facing front wall facade when floor lies directly below
      if (openS) {
        target.fillStyle = '#253247';
        target.fillRect(x, y + s - bevelH, s, bevelH);
        target.fillStyle = '#1b2638';
        target.fillRect(x, y + s - 3, s, 3);
        target.fillStyle = 'rgba(148, 163, 184, 0.16)';
        target.fillRect(x, y + s - bevelH, s, 1);

        // Vertical panel rib lines
        target.fillStyle = 'rgba(15, 23, 42, 0.45)';
        target.fillRect(x + 1, y + s - bevelH + 2, 1, bevelH - 4);
        target.fillRect(x + s - 2, y + s - bevelH + 2, 1, bevelH - 4);
      }

      // Crisp exposed rim highlights on floor-facing cap edges
      target.fillStyle = 'rgba(148, 163, 184, 0.28)';
      if (openN) {
        target.fillRect(x, y, s, 1.5);
      }
      if (openW) {
        target.fillRect(x, y, 1.5, openS ? s - bevelH : s);
      }
      if (openE) {
        target.fillRect(x + s - 1.5, y, 1.5, openS ? s - bevelH : s);
      }
    }
  }
}

function drawShadowAlcove(target, px) {
  target.save();
  target.beginPath();
  target.rect(px.x + 2, px.y + 2, px.w - 4, px.h - 4);
  target.clip();

  target.fillStyle = 'rgba(3, 8, 18, 0.72)';
  target.fillRect(px.x + 2, px.y + 2, px.w - 4, px.h - 4);

  // Diagonal stealth hatching
  target.strokeStyle = 'rgba(45, 212, 191, 0.16)';
  target.lineWidth = 2;
  target.beginPath();
  for (let offset = -px.h; offset < px.w + px.h; offset += 12) {
    target.moveTo(px.x + offset, px.y + px.h);
    target.lineTo(px.x + offset + px.h, px.y);
  }
  target.stroke();
  target.restore();

  // Subtle corner bracket framing
  const len = 10;
  target.save();
  target.strokeStyle = 'rgba(45, 212, 191, 0.48)';
  target.lineWidth = 1.5;
  target.beginPath();
  // TL
  target.moveTo(px.x + 3, px.y + 3 + len);
  target.lineTo(px.x + 3, px.y + 3);
  target.lineTo(px.x + 3 + len, px.y + 3);
  // TR
  target.moveTo(px.x + px.w - 3 - len, px.y + 3);
  target.lineTo(px.x + px.w - 3, px.y + 3);
  target.lineTo(px.x + px.w - 3, px.y + 3 + len);
  // BL
  target.moveTo(px.x + 3, px.y + px.h - 3 - len);
  target.lineTo(px.x + 3, px.y + px.h - 3);
  target.lineTo(px.x + 3 + len, px.y + px.h - 3);
  // BR
  target.moveTo(px.x + px.w - 3 - len, px.y + px.h - 3);
  target.lineTo(px.x + px.w - 3, px.y + px.h - 3);
  target.lineTo(px.x + px.w - 3, px.y + px.h - 3 - len);
  target.stroke();
  target.restore();
}

function drawLockerBank(target, px) {
  const vertical = px.h > px.w;
  const count = vertical ? Math.round(px.h / 20) : Math.round(px.w / 20);
  const pad = 5;
  const bx = px.x + pad;
  const by = px.y + pad;
  const bw = px.w - pad * 2;
  const bh = px.h - pad * 2;

  // Soft hiding-zone footprint ring
  target.save();
  target.fillStyle = 'rgba(45, 212, 191, 0.08)';
  target.fillRect(px.x + 1, px.y + 1, px.w - 2, px.h - 2);
  target.strokeStyle = 'rgba(45, 212, 191, 0.35)';
  target.setLineDash([4, 4]);
  target.lineWidth = 1;
  target.strokeRect(px.x + 1.5, px.y + 1.5, px.w - 3, px.h - 3);
  target.setLineDash([]);

  // Contact shadow
  target.fillStyle = 'rgba(2, 6, 23, 0.5)';
  target.fillRect(bx + 3, by + 4, bw, bh);

  // Cabinet body
  target.fillStyle = '#33465e';
  target.fillRect(bx, by, bw, bh);
  target.strokeStyle = '#64748b';
  target.lineWidth = 1.2;
  target.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);

  // Individual locker doors + louver vents
  for (let i = 0; i < count; i += 1) {
    if (vertical) {
      const segH = bh / count;
      const ly = by + i * segH;
      target.strokeStyle = 'rgba(15, 23, 42, 0.65)';
      target.beginPath();
      target.moveTo(bx, ly);
      target.lineTo(bx + bw, ly);
      target.stroke();
      // Vents
      target.fillStyle = 'rgba(15, 23, 42, 0.55)';
      target.fillRect(bx + 5, ly + 4, bw - 12, 2);
      target.fillRect(bx + 5, ly + 8, bw - 12, 2);
      // Handle dot
      target.fillStyle = '#5eead4';
      target.fillRect(bx + bw - 6, ly + segH / 2 - 1, 2.5, 4);
    } else {
      const segW = bw / count;
      const lx = bx + i * segW;
      target.strokeStyle = 'rgba(15, 23, 42, 0.65)';
      target.beginPath();
      target.moveTo(lx, by);
      target.lineTo(lx, by + bh);
      target.stroke();
      // Vents
      target.fillStyle = 'rgba(15, 23, 42, 0.55)';
      target.fillRect(lx + 4, by + 5, segW - 8, 2);
      target.fillRect(lx + 4, by + 9, segW - 8, 2);
      // Handle dot
      target.fillStyle = '#5eead4';
      target.fillRect(lx + segW / 2 - 2, by + bh - 6, 4, 2.5);
    }
  }
  target.restore();
}

function drawCrateStack(target, px) {
  const count = Math.max(1, Math.round(px.w / 40));
  target.save();

  target.fillStyle = 'rgba(45, 212, 191, 0.08)';
  target.fillRect(px.x + 1, px.y + 1, px.w - 2, px.h - 2);
  target.strokeStyle = 'rgba(45, 212, 191, 0.35)';
  target.setLineDash([4, 4]);
  target.lineWidth = 1;
  target.strokeRect(px.x + 1.5, px.y + 1.5, px.w - 3, px.h - 3);
  target.setLineDash([]);

  for (let i = 0; i < count; i += 1) {
    const cx = px.x + i * 40 + 5;
    const cy = px.y + 5;
    const size = 30;

    target.fillStyle = 'rgba(2, 6, 23, 0.5)';
    target.fillRect(cx + 3, cy + 4, size, size);

    target.fillStyle = i % 2 === 0 ? '#6b4e31' : '#5d4329';
    target.fillRect(cx, cy, size, size);
    target.strokeStyle = '#926d47';
    target.lineWidth = 1.5;
    target.strokeRect(cx + 0.5, cy + 0.5, size - 1, size - 1);

    // Cross-brace planks
    target.strokeStyle = 'rgba(41, 27, 14, 0.65)';
    target.lineWidth = 2;
    target.beginPath();
    target.moveTo(cx + 4, cy + 4);
    target.lineTo(cx + size - 4, cy + size - 4);
    target.moveTo(cx + size - 4, cy + 4);
    target.lineTo(cx + 4, cy + size - 4);
    target.stroke();
  }
  target.restore();
}

function drawPlanterCover(target, px) {
  const cx = px.x + px.w / 2;
  const cy = px.y + px.h / 2;

  target.save();
  target.fillStyle = 'rgba(45, 212, 191, 0.08)';
  target.fillRect(px.x + 1, px.y + 1, px.w - 2, px.h - 2);
  target.strokeStyle = 'rgba(45, 212, 191, 0.32)';
  target.setLineDash([4, 4]);
  target.lineWidth = 1;
  target.strokeRect(px.x + 1.5, px.y + 1.5, px.w - 3, px.h - 3);
  target.setLineDash([]);

  // Stone planter box
  target.fillStyle = 'rgba(2, 6, 23, 0.45)';
  target.fillRect(px.x + 7, px.y + 8, px.w - 10, px.h - 10);
  target.fillStyle = '#2d3748';
  target.fillRect(px.x + 5, px.y + 5, px.w - 10, px.h - 10);
  target.strokeStyle = '#64748b';
  target.lineWidth = 1;
  target.strokeRect(px.x + 5.5, px.y + 5.5, px.w - 11, px.h - 11);

  // Layered foliage canopy
  const leaves = [
    { dx: -6, dy: -5, r: 9, c: '#115e59' },
    { dx: 6, dy: -4, r: 8, c: '#0f766e' },
    { dx: -5, dy: 5, r: 8, c: '#134e4a' },
    { dx: 5, dy: 6, r: 9, c: '#115e59' },
    { dx: 0, dy: 0, r: 9.5, c: '#14b8a6' },
  ];
  for (const leaf of leaves) {
    target.fillStyle = leaf.c;
    target.beginPath();
    target.arc(cx + leaf.dx, cy + leaf.dy, leaf.r, 0, Math.PI * 2);
    target.fill();
  }
  target.fillStyle = 'rgba(153, 246, 228, 0.25)';
  target.beginPath();
  target.arc(cx - 2, cy - 2, 4, 0, Math.PI * 2);
  target.fill();
  target.restore();
}

function drawServerRack(target, px) {
  const rx = px.x + 4;
  const ry = px.y + 4;
  const rw = px.w - 8;
  const rh = px.h - 8;

  target.save();
  target.fillStyle = 'rgba(45, 212, 191, 0.08)';
  target.fillRect(px.x + 1, px.y + 1, px.w - 2, px.h - 2);
  target.strokeStyle = 'rgba(45, 212, 191, 0.32)';
  target.setLineDash([4, 4]);
  target.lineWidth = 1;
  target.strokeRect(px.x + 1.5, px.y + 1.5, px.w - 3, px.h - 3);
  target.setLineDash([]);

  target.fillStyle = 'rgba(2, 6, 23, 0.55)';
  target.fillRect(rx + 2, ry + 4, rw, rh);

  target.fillStyle = '#0f172a';
  target.fillRect(rx, ry, rw, rh);
  target.strokeStyle = '#38bdf8';
  target.globalAlpha = 0.45;
  target.lineWidth = 1;
  target.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
  target.globalAlpha = 1;

  // Rack bays / cooling slots
  for (let bx = rx + 6; bx < rx + rw - 8; bx += 14) {
    target.fillStyle = '#1e293b';
    target.fillRect(bx, ry + 5, 10, rh - 10);
    target.fillStyle = '#0b1120';
    target.fillRect(bx + 2, ry + 9, 6, 3);
    target.fillRect(bx + 2, ry + 15, 6, 3);
    target.fillRect(bx + 2, ry + 21, 6, 3);
  }
  target.restore();
}

function drawCurtainAlcove(target, px) {
  target.save();
  // Dark interior pocket behind the privacy drape
  target.fillStyle = 'rgba(3, 8, 18, 0.78)';
  target.fillRect(px.x + 2, px.y + 2, px.w - 4, px.h - 4);

  // Subtle stealth frame
  target.strokeStyle = 'rgba(45, 212, 191, 0.42)';
  target.lineWidth = 1;
  target.setLineDash([4, 4]);
  target.strokeRect(px.x + 2.5, px.y + 2.5, px.w - 5, px.h - 5);
  target.setLineDash([]);

  // Heavy pleated fabric curtain along the front edge
  const drapeY = px.y + px.h - 11;
  target.fillStyle = '#2d4a5e';
  target.fillRect(px.x + 3, drapeY, px.w - 6, 8);
  target.fillStyle = '#477694';
  for (let fx = px.x + 6; fx < px.x + px.w - 8; fx += 10) {
    target.fillRect(fx, drapeY + 1, 4, 6);
  }
  target.strokeStyle = 'rgba(94, 234, 212, 0.5)';
  target.lineWidth = 1;
  target.beginPath();
  target.moveTo(px.x + 3, drapeY);
  target.lineTo(px.x + px.w - 3, drapeY);
  target.stroke();
  target.restore();
}

function drawHidingSpots(target) {
  for (const spot of MAP.hidingSpots) {
    const px = tileRectToPx(spot);
    switch (spot.type) {
      case 'shadow':
        drawShadowAlcove(target, px);
        break;
      case 'locker':
        drawLockerBank(target, px);
        break;
      case 'crates':
        drawCrateStack(target, px);
        break;
      case 'foliage':
        drawPlanterCover(target, px);
        break;
      case 'server_rack':
        drawServerRack(target, px);
        break;
      case 'curtain':
        drawCurtainAlcove(target, px);
        break;
      default:
        drawShadowAlcove(target, px);
    }
  }
}

function drawAmbientLights(target) {
  target.save();
  for (const light of MAP.lights) {
    const grad = target.createRadialGradient(
      light.x,
      light.y,
      10,
      light.x,
      light.y,
      light.radius
    );
    grad.addColorStop(0, `rgba(${light.color}, ${light.alpha})`);
    grad.addColorStop(1, `rgba(${light.color}, 0)`);
    target.fillStyle = grad;
    target.fillRect(
      light.x - light.radius,
      light.y - light.radius,
      light.radius * 2,
      light.radius * 2
    );
  }
  target.restore();
}

function buildStaticLayer() {
  if (!staticCtx) {
    return;
  }

  staticCanvas.width = canvas.width;
  staticCanvas.height = canvas.height;

  const scaleX = staticCanvas.width / GAME_CONFIG.width;
  const scaleY = staticCanvas.height / GAME_CONFIG.height;
  staticCtx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  staticCtx.fillStyle = '#0c121e';
  staticCtx.fillRect(0, 0, GAME_CONFIG.width, GAME_CONFIG.height);

  drawFloors(staticCtx);
  drawBlockerTracks(staticCtx);
  drawDoors(staticCtx);
  drawStencils(staticCtx);
  drawWallShadows(staticCtx);
  drawHidingSpots(staticCtx);
  drawWalls(staticCtx);
  drawAmbientLights(staticCtx);
}

/**
 * Resizes the canvas backing store to match its displayed CSS size
 * multiplied by devicePixelRatio, then maps the 2D context back to
 * the fixed logical coordinate system (1280x720).
 */
function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    return;
  }

  // Cap DPR at 2 for crisp rendering without excessive fill-rate cost.
  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, GAME_CONFIG.maxDpr));
  const targetWidth = Math.round(rect.width * dpr);
  const targetHeight = Math.round(rect.height * dpr);

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  state.dpr = dpr;
  const scaleX = canvas.width / GAME_CONFIG.width;
  const scaleY = canvas.height / GAME_CONFIG.height;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  buildStaticLayer();
}

function updatePointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    return;
  }

  state.input.pointer.x = ((event.clientX - rect.left) / rect.width) * GAME_CONFIG.width;
  state.input.pointer.y = ((event.clientY - rect.top) / rect.height) * GAME_CONFIG.height;
}

function bindEvents() {
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(canvas);
  } else {
    window.addEventListener('resize', resizeCanvas);
  }

  window.addEventListener('keydown', (event) => {
    if (
      event.code === 'ArrowUp' ||
      event.code === 'ArrowDown' ||
      event.code === 'ArrowLeft' ||
      event.code === 'ArrowRight' ||
      event.code === 'Space'
    ) {
      event.preventDefault();
    }
    state.input.keys.add(event.code);

    if (!event.repeat && event.code === 'KeyR') {
      loadLevel(currentLevelIndex);
      return;
    }
    if (!event.repeat && event.code === 'Digit1') {
      loadLevel(0);
      return;
    }
    if (!event.repeat && event.code === 'Digit2') {
      loadLevel(1);
      return;
    }
    if (!event.repeat && event.code === 'Digit3') {
      loadLevel(2);
      return;
    }
    if (!event.repeat && event.code === 'Digit4') {
      loadLevel(3);
      return;
    }
    if (!event.repeat && event.code === 'Digit5') {
      loadLevel(4);
      return;
    }
    if (!event.repeat && event.code === 'Digit6') {
      loadLevel(5);
      return;
    }
    if (!event.repeat && event.code === 'KeyQ') {
      cycleNoiseStrength(1);
      return;
    }
    if (!event.repeat && event.code === 'Enter' && state.levelComplete) {
      loadLevel((currentLevelIndex + 1) % LEVELS.length);
      return;
    }

    if (!event.repeat && (event.code === 'KeyE' || event.code === 'KeyF' || event.code === 'Space')) {
      beginDecoyCharge(event.code);
    }
  });

  window.addEventListener('keyup', (event) => {
    state.input.keys.delete(event.code);
    if (state.decoyAmmo.charging && event.code === state.decoyAmmo.chargeKey) {
      releaseDecoyCharge();
    }
  });

  window.addEventListener('blur', () => {
    state.input.keys.clear();
    state.input.pointer.down = false;
    state.decoyAmmo.charging = false;
    state.decoyAmmo.chargeKey = null;
  });

  canvas.addEventListener('pointerenter', (event) => {
    state.input.pointer.inside = true;
    updatePointerPosition(event);
  });

  canvas.addEventListener('pointerleave', () => {
    state.input.pointer.inside = false;
    state.input.pointer.down = false;
  });

  canvas.addEventListener('pointermove', updatePointerPosition);

  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      cycleNoiseStrength(event.deltaY > 0 ? 1 : -1);
    },
    { passive: false }
  );

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) {
      return;
    }
    state.input.pointer.down = true;
    updatePointerPosition(event);
    state.decoyAmmo.charging = false;
    state.decoyAmmo.chargeKey = null;
    throwDecoy(state.input.pointer.x, state.input.pointer.y);
  });

  window.addEventListener('pointerup', () => {
    state.input.pointer.down = false;
  });
}

function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function resolveCircleRectCollision(cx, cy, radius, left, top, right, bottom) {
  const closestX = Math.max(left, Math.min(cx, right));
  const closestY = Math.max(top, Math.min(cy, bottom));
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) {
    return { x: cx, y: cy, hit: false, nx: 0, ny: 0, contactX: closestX, contactY: closestY };
  }

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const push = radius - dist;
    return {
      x: cx + nx * push,
      y: cy + ny * push,
      hit: true,
      nx,
      ny,
      contactX: closestX,
      contactY: closestY,
    };
  }

  // Circle center fell inside the rectangle; push out along the shallowest axis.
  const penLeft = Math.abs(cx - left);
  const penRight = Math.abs(right - cx);
  const penTop = Math.abs(cy - top);
  const penBottom = Math.abs(bottom - cy);
  const minPen = Math.min(penLeft, penRight, penTop, penBottom);
  if (minPen === penLeft) return { x: left - radius, y: cy, hit: true, nx: -1, ny: 0, contactX: left, contactY: cy };
  if (minPen === penRight) return { x: right + radius, y: cy, hit: true, nx: 1, ny: 0, contactX: right, contactY: cy };
  if (minPen === penTop) return { x: cx, y: top - radius, hit: true, nx: 0, ny: -1, contactX: cx, contactY: top };
  return { x: cx, y: bottom + radius, hit: true, nx: 0, ny: 1, contactX: cx, contactY: bottom };
}

function resolveCirclePairCollision(a, b, pushA = 0.5, pushB = 0.5) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const minDist = a.radius + b.radius;
  const distSq = dx * dx + dy * dy;

  if (distSq >= minDist * minDist) {
    return { hit: false, nx: 0, ny: 0, overlap: 0, contactX: 0, contactY: 0 };
  }

  let nx = 1;
  let ny = 0;
  let dist = 0;
  if (distSq > 1e-8) {
    dist = Math.sqrt(distSq);
    nx = dx / dist;
    ny = dy / dist;
  }

  const overlap = minDist - dist;
  a.x -= nx * overlap * pushA;
  a.y -= ny * overlap * pushA;
  b.x += nx * overlap * pushB;
  b.y += ny * overlap * pushB;

  return {
    hit: true,
    nx,
    ny,
    overlap,
    contactX: a.x + nx * a.radius,
    contactY: a.y + ny * a.radius,
  };
}

function spawnContactFlash(x, y, colorRgb, maxRadius = 14) {
  state.contactFlashes.push({
    x,
    y,
    radius: 3,
    maxRadius,
    life: 0,
    duration: 0.28,
    colorRgb,
  });
}

function resolveWallCollisions(x, y, radius, includeObjects = true, ignoreLowWalls = false) {
  const s = GAME_CONFIG.tileSize;
  let rx = x;
  let ry = y;
  let hitWall = false;
  let hitObject = false;
  let lastWallNormal = { x: 0, y: 0 };
  const objects = [];

  // Two passes resolve corner contacts cleanly without jitter.
  for (let pass = 0; pass < 2; pass += 1) {
    const minCol = Math.floor((rx - radius) / s) - 1;
    const maxCol = Math.floor((rx + radius) / s) + 1;
    const minRow = Math.floor((ry - radius) / s) - 1;
    const maxRow = Math.floor((ry + radius) / s) + 1;

    for (let row = minRow; row <= maxRow; row += 1) {
      for (let col = minCol; col <= maxCol; col += 1) {
        if (!isWallTile(col, row) || (ignoreLowWalls && isLowWallTile(col, row))) {
          continue;
        }
        const left = col * s;
        const top = row * s;
        const res = resolveCircleRectCollision(rx, ry, radius, left, top, left + s, top + s);
        if (res.hit) {
          rx = res.x;
          ry = res.y;
          hitWall = true;
          lastWallNormal = { x: res.nx, y: res.ny };
        }
      }
    }

    if (includeObjects) {
      for (const obj of OBJECT_COLLIDERS) {
        const res = resolveCircleRectCollision(
          rx,
          ry,
          radius,
          obj.x,
          obj.y,
          obj.x + obj.w,
          obj.y + obj.h
        );
        if (res.hit) {
          rx = res.x;
          ry = res.y;
          hitObject = true;
          if (!objects.includes(obj)) {
            objects.push(obj);
          }
        }
      }

      for (const bar of getDynamicBarrierRects()) {
        const res = resolveCircleRectCollision(
          rx,
          ry,
          radius,
          bar.x,
          bar.y,
          bar.x + bar.w,
          bar.y + bar.h
        );
        if (res.hit) {
          rx = res.x;
          ry = res.y;
          hitObject = true;
          objects.push(bar);
        }
      }
    }
  }

  return { x: rx, y: ry, hitWall, hitObject, objects, wallNormal: lastWallNormal };
}

function spawnFootstepRipple(x, y, floorType, sneaking) {
  const noiseLevel = floorType ? FLOOR_TYPES[floorType].noise : 'medium';
  const tierTable = NOISE_CONFIG.footstepRadiusByTier[noiseLevel];
  const baseRadius = sneaking ? tierTable.sneak : tierTable.walk;
  const maxRadius = state.player.hiddenSpot
    ? baseRadius * NOISE_CONFIG.hiddenMultiplier
    : baseRadius;

  let color = '148, 163, 184';
  let alpha = sneaking ? 0.2 : 0.34;
  if (noiseLevel === 'high') {
    color = '245, 158, 11';
    alpha = sneaking ? 0.36 : 0.58;
  } else if (noiseLevel === 'low') {
    color = '125, 211, 252';
    alpha = sneaking ? 0.14 : 0.24;
  }

  // Visual ripple matches exact detectable footstep noise radius.
  state.ripples.push({
    x,
    y,
    radius: 5,
    maxRadius,
    life: 0,
    duration: noiseLevel === 'high' ? 0.68 : 0.48,
    color,
    alpha,
    lineWidth: noiseLevel === 'high' && !sneaking ? 1.9 : 1.4,
    dashed: noiseLevel === 'high',
  });

  // Allow guards whose hearing radius overlaps this footstep ring to detect it.
  alertGuardsToNoise(x, y, maxRadius, 'footstep');
}

function updatePlayer(dt) {
  const player = state.player;
  const keys = state.input.keys;

  let inputX = 0;
  let inputY = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) inputX -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) inputX += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) inputY -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) inputY += 1;

  const inputLen = Math.hypot(inputX, inputY);
  if (inputLen > 0) {
    inputX /= inputLen;
    inputY /= inputLen;
  }

  player.sneaking = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const maxSpeed = player.sneaking ? PLAYER_CONFIG.sneakSpeed : PLAYER_CONFIG.walkSpeed;

  const targetVx = inputX * maxSpeed;
  const targetVy = inputY * maxSpeed;
  const blend = 1 - Math.exp(-PLAYER_CONFIG.response * dt);
  player.vx += (targetVx - player.vx) * blend;
  player.vy += (targetVy - player.vy) * blend;

  if (Math.hypot(player.vx, player.vy) < 2 && inputLen === 0) {
    player.vx = 0;
    player.vy = 0;
  }

  const prevX = player.x;
  const prevY = player.y;
  const resolved = resolveWallCollisions(
    player.x + player.vx * dt,
    player.y + player.vy * dt,
    player.radius
  );
  player.x = resolved.x;
  player.y = resolved.y;

  // Record wall and solid object contacts from player movement.
  state.collisions.wall = resolved.hitWall;
  state.collisions.object = resolved.objects.length > 0 ? resolved.objects[0] : null;
  if (resolved.hitObject) {
    state.collisions.label = `Contact: ${resolved.objects[0].label}`;
    state.collisions.lastHitTimer = 0.45;
  } else if (resolved.hitWall) {
    state.collisions.label = 'Contact: Wall';
    state.collisions.lastHitTimer = 0.35;
  }

  const movedDist = Math.hypot(player.x - prevX, player.y - prevY);
  const actualSpeed = dt > 0 ? movedDist / dt : 0;
  player.moving = actualSpeed > 12;

  if (inputLen > 0) {
    const targetAngle = Math.atan2(inputY, inputX);
    const diff = normalizeAngle(targetAngle - player.angle);
    player.angle += diff * (1 - Math.exp(-PLAYER_CONFIG.turnSpeed * dt));
  }

  const col = Math.floor(player.x / GAME_CONFIG.tileSize);
  const row = Math.floor(player.y / GAME_CONFIG.tileSize);
  player.floor = getFloorAt(col, row);
  player.hiddenSpot = getHidingSpotForEntity(player.x, player.y, player.radius);

  const targetCloak = player.hiddenSpot ? 1 : 0;
  player.cloakBlend += (targetCloak - player.cloakBlend) * (1 - Math.exp(-12 * dt));

  if (player.moving) {
    const strideRate = player.sneaking ? 7.2 : 11.2;
    player.walkPhase += dt * strideRate;
    const stepCycle = Math.floor(player.walkPhase / Math.PI);
    if (stepCycle !== player.prevStepCycle) {
      player.prevStepCycle = stepCycle;
      player.stepSide *= -1;
      const offsetX = -Math.sin(player.angle) * 4 * player.stepSide;
      const offsetY = Math.cos(player.angle) * 4 * player.stepSide;
      spawnFootstepRipple(
        player.x + offsetX,
        player.y + offsetY,
        player.floor ? player.floor.type : null,
        player.sneaking
      );
    }
  } else {
    player.walkPhase *= 0.85;
    player.prevStepCycle = Math.floor(player.walkPhase / Math.PI);
  }
}

function intersectRayRect(ox, oy, dx, dy, rect, maxDist) {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-8) {
    if (ox < rect.x || ox > rect.x + rect.w) return Infinity;
  } else {
    let tx1 = (rect.x - ox) / dx;
    let tx2 = (rect.x + rect.w - ox) / dx;
    if (tx1 > tx2) {
      const tmp = tx1;
      tx1 = tx2;
      tx2 = tmp;
    }
    tmin = Math.max(tmin, tx1);
    tmax = Math.min(tmax, tx2);
    if (tmin > tmax) return Infinity;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < rect.y || oy > rect.y + rect.h) return Infinity;
  } else {
    let ty1 = (rect.y - oy) / dy;
    let ty2 = (rect.y + rect.h - oy) / dy;
    if (ty1 > ty2) {
      const tmp = ty1;
      ty1 = ty2;
      ty2 = tmp;
    }
    tmin = Math.max(tmin, ty1);
    tmax = Math.min(tmax, ty2);
    if (tmin > tmax) return Infinity;
  }

  return tmin >= 0 && tmin <= maxDist ? tmin : Infinity;
}

function clampRayAgainstBarriers(originX, originY, dx, dy, maxDist) {
  let best = maxDist;
  for (const rect of getDynamicBarrierRects()) {
    const t = intersectRayRect(originX, originY, dx, dy, rect, best);
    if (t < best) {
      best = t;
    }
  }
  return best;
}

function castWallRay(originX, originY, angle, maxDist) {
  const s = GAME_CONFIG.tileSize;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  let col = Math.floor(originX / s);
  let row = Math.floor(originY / s);

  if (isWallTile(col, row)) {
    return { x: originX, y: originY, dist: 0 };
  }

  const barrierLimit = clampRayAgainstBarriers(originX, originY, dx, dy, maxDist);

  const stepX = dx >= 0 ? 1 : -1;
  const stepY = dy >= 0 ? 1 : -1;
  const tDeltaX = Math.abs(dx) > 1e-8 ? Math.abs(s / dx) : Infinity;
  const tDeltaY = Math.abs(dy) > 1e-8 ? Math.abs(s / dy) : Infinity;

  let tMaxX =
    dx > 1e-8
      ? ((col + 1) * s - originX) / dx
      : dx < -1e-8
        ? (originX - col * s) / -dx
        : Infinity;
  let tMaxY =
    dy > 1e-8
      ? ((row + 1) * s - originY) / dy
      : dy < -1e-8
        ? (originY - row * s) / -dy
        : Infinity;

  let dist = 0;
  for (let iter = 0; iter < 40; iter += 1) {
    if (tMaxX < tMaxY) {
      dist = tMaxX;
      tMaxX += tDeltaX;
      col += stepX;
    } else {
      dist = tMaxY;
      tMaxY += tDeltaY;
      row += stepY;
    }

    if (dist >= barrierLimit) {
      return {
        x: originX + dx * barrierLimit,
        y: originY + dy * barrierLimit,
        dist: barrierLimit,
      };
    }

    if (isWallTile(col, row)) {
      return {
        x: originX + dx * dist,
        y: originY + dy * dist,
        dist,
      };
    }
  }

  return {
    x: originX + dx * barrierLimit,
    y: originY + dy * barrierLimit,
    dist: barrierLimit,
  };
}

function updateGuardCone(guard) {
  const { coneRange, coneHalfAngle, coneRays } = GUARD_CONFIG;
  const pts = [{ x: guard.x, y: guard.y }];
  for (let i = 0; i <= coneRays; i += 1) {
    const t = i / coneRays;
    const rayAngle = guard.angle - coneHalfAngle + t * coneHalfAngle * 2;
    pts.push(castWallRay(guard.x, guard.y, rayAngle, coneRange));
  }
  guard.conePolygon = pts;
}

function advanceGuardWaypoint(guard) {
  if (guard.loop) {
    guard.waypointIndex = (guard.waypointIndex + 1) % guard.waypoints.length;
    return;
  }

  let next = guard.waypointIndex + guard.direction;
  if (next >= guard.waypoints.length) {
    guard.direction = -1;
    next = guard.waypoints.length - 2;
  } else if (next < 0) {
    guard.direction = 1;
    next = 1;
  }
  guard.waypointIndex = Math.max(0, Math.min(guard.waypoints.length - 1, next));
}

function spawnGuardGrateRipple(guard) {
  const col = Math.floor(guard.x / GAME_CONFIG.tileSize);
  const row = Math.floor(guard.y / GAME_CONFIG.tileSize);
  const floor = getFloorAt(col, row);
  if (!floor || FLOOR_TYPES[floor.type].noise !== 'high') {
    return;
  }
  state.ripples.push({
    x: guard.x,
    y: guard.y,
    radius: 4,
    maxRadius: 34,
    life: 0,
    duration: 0.55,
    color: '239, 68, 68',
    alpha: 0.28,
  });
}

// Optional lightweight Web Audio SFX for throws, wall bounces, and landings.
let audioCtx = null;

function ensureAudioContext() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) {
    return null;
  }
  try {
    audioCtx = new AudioCtor();
  } catch {
    return null;
  }
  return audioCtx;
}

function playDecoySound(kind, noiseTier) {
  const ac = ensureAudioContext();
  if (!ac) {
    return;
  }
  const now = ac.currentTime;
  try {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.connect(gain);
    gain.connect(ac.destination);

    if (kind === 'throw') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (kind === 'bounce') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(680, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.07);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.09);
    } else {
      // Landing chime scaled by floor acoustics
      const baseFreq = noiseTier === 'high' ? 920 : noiseTier === 'low' ? 280 : 580;
      const peakGain = noiseTier === 'high' ? 0.1 : noiseTier === 'low' ? 0.04 : 0.07;
      const decay = noiseTier === 'high' ? 0.34 : noiseTier === 'low' ? 0.14 : 0.24;
      osc.type = noiseTier === 'high' ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.62, now + decay);
      gain.gain.setValueAtTime(peakGain, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + decay);
      osc.start(now);
      osc.stop(now + decay + 0.02);
    }
  } catch {
    // Ignore audio synthesis errors on restricted platforms.
  }
}

function getFloorNoiseTier(x, y) {
  const col = Math.floor(x / GAME_CONFIG.tileSize);
  const row = Math.floor(y / GAME_CONFIG.tileSize);
  const floor = getFloorAt(col, row);
  return floor ? FLOOR_TYPES[floor.type].noise : 'medium';
}

function createBallisticParams(startX, startY, targetX, targetY) {
  const dx = targetX - startX;
  const dy = targetY - startY;
  const flightDist = Math.max(1, Math.hypot(dx, dy));
  const duration = Math.max(
    DECOY_CONFIG.minFlightTime,
    Math.min(DECOY_CONFIG.maxFlightTime, flightDist / DECOY_CONFIG.throwSpeed)
  );
  const rangeFrac = Math.min(1, flightDist / DECOY_CONFIG.maxThrowRange);
  const arcLift =
    DECOY_CONFIG.minArcLift +
    rangeFrac * (DECOY_CONFIG.maxArcLift - DECOY_CONFIG.minArcLift);
  const gravity = (8 * arcLift) / (duration * duration);
  // Solve z(duration) = 0 exactly given z(0) = startHeight.
  const vz =
    (0.5 * gravity * duration * duration - DECOY_CONFIG.startHeight) / duration;

  return {
    vx: dx / duration,
    vy: dy / duration,
    vz,
    gravity,
    duration,
    flightDist,
    arcLift,
  };
}

function stepBallisticBody(body, dt) {
  const nextX = body.x + body.vx * dt;
  const nextY = body.y + body.vy * dt;
  const r = DECOY_CONFIG.radius;
  const lowEnoughForObject = body.z <= 28;

  const hitWallX =
    Math.abs(body.vx) > 1e-4 &&
    isThrowBlockingWall(
      Math.floor((nextX + Math.sign(body.vx) * r) / GAME_CONFIG.tileSize),
      Math.floor(body.y / GAME_CONFIG.tileSize),
      body.z
    );
  const hitWallY =
    Math.abs(body.vy) > 1e-4 &&
    isThrowBlockingWall(
      Math.floor(body.x / GAME_CONFIG.tileSize),
      Math.floor((nextY + Math.sign(body.vy) * r) / GAME_CONFIG.tileSize),
      body.z
    );

  let bounced = false;
  let bounceObject = null;
  if (hitWallX) {
    body.vx = -body.vx * DECOY_CONFIG.restitution;
    bounced = true;
  } else {
    body.x = nextX;
  }

  if (hitWallY) {
    body.vy = -body.vy * DECOY_CONFIG.restitution;
    bounced = true;
  } else {
    body.y = nextY;
  }

  // Also bounce low-flying decoys off solid cover objects, gates, and moving blockers.
  if (lowEnoughForObject) {
    for (const obj of OBJECT_COLLIDERS) {
      const res = resolveCircleRectCollision(
        body.x,
        body.y,
        r,
        obj.x,
        obj.y,
        obj.x + obj.w,
        obj.y + obj.h
      );
      if (res.hit) {
        body.x = res.x;
        body.y = res.y;
        const vn = body.vx * res.nx + body.vy * res.ny;
        if (vn < 0) {
          body.vx -= (1 + DECOY_CONFIG.restitution) * vn * res.nx;
          body.vy -= (1 + DECOY_CONFIG.restitution) * vn * res.ny;
        }
        bounced = true;
        bounceObject = obj;
      }
    }
    for (const bar of getDynamicBarrierRects()) {
      const res = resolveCircleRectCollision(
        body.x,
        body.y,
        r,
        bar.x,
        bar.y,
        bar.x + bar.w,
        bar.y + bar.h
      );
      if (res.hit) {
        body.x = res.x;
        body.y = res.y;
        const vn = body.vx * res.nx + body.vy * res.ny;
        if (vn < 0) {
          body.vx -= (1 + DECOY_CONFIG.restitution) * vn * res.nx;
          body.vy -= (1 + DECOY_CONFIG.restitution) * vn * res.ny;
        }
        bounced = true;
        bounceObject = bar;
      }
    }
  }

  const safe = resolveWallCollisions(body.x, body.y, r, lowEnoughForObject, body.z >= 18);
  body.x = safe.x;
  body.y = safe.y;

  if (bounced && body.bounces < 2) {
    body.bounces += 1;
    body.vz *= 0.68;
  }

  body.vz -= body.gravity * dt;
  body.z += body.vz * dt;

  const landed = body.z <= 0;
  if (landed) {
    body.z = 0;
  }

  return { bounced, landed, bounceObject };
}

function getThrowOriginAndTarget(rawX, rawY, strength = getActiveNoiseStrength()) {
  const p = state.player;
  const dx = rawX - p.x;
  const dy = rawY - p.y;
  const rawDist = Math.hypot(dx, dy);
  const maxRange = strength.maxThrowRange;
  const clampedDist = Math.min(
    maxRange,
    Math.max(DECOY_CONFIG.minThrowRange, rawDist)
  );
  const clamped = rawDist > maxRange + 1;
  const angle = rawDist > 1e-4 ? Math.atan2(dy, dx) : p.angle;

  const handOffset = p.radius + 2;
  const startSafe = resolveWallCollisions(
    p.x + Math.cos(angle) * handOffset,
    p.y + Math.sin(angle) * handOffset,
    DECOY_CONFIG.radius
  );
  const targetX = p.x + Math.cos(angle) * clampedDist;
  const targetY = p.y + Math.sin(angle) * clampedDist;

  return {
    startX: startSafe.x,
    startY: startSafe.y,
    targetX,
    targetY,
    angle,
    dist: clampedDist,
    clamped,
    strength,
  };
}

function simulateThrowTrajectory(rawX, rawY) {
  const origin = getThrowOriginAndTarget(rawX, rawY);
  const params = createBallisticParams(
    origin.startX,
    origin.startY,
    origin.targetX,
    origin.targetY
  );

  const simBody = {
    x: origin.startX,
    y: origin.startY,
    z: DECOY_CONFIG.startHeight,
    vx: params.vx,
    vy: params.vy,
    vz: params.vz,
    gravity: params.gravity,
    bounces: 0,
  };

  const points = [{ x: simBody.x, y: simBody.y, z: simBody.z }];
  const bouncePoints = [];
  let elapsed = 0;

  for (let i = 0; i < 160; i += 1) {
    const step = stepBallisticBody(simBody, DECOY_CONFIG.simStep);
    elapsed += DECOY_CONFIG.simStep;

    if (step.bounced && bouncePoints.length < 2) {
      bouncePoints.push({ x: simBody.x, y: simBody.y, z: simBody.z });
    }

    if (i % 2 === 1 || step.bounced || step.landed) {
      points.push({ x: simBody.x, y: simBody.y, z: simBody.z });
    }

    if (step.landed || elapsed >= 1.2) {
      break;
    }
  }

  return {
    startX: origin.startX,
    startY: origin.startY,
    targetX: origin.targetX,
    targetY: origin.targetY,
    landingX: simBody.x,
    landingY: simBody.y,
    previewX: simBody.x,
    previewY: simBody.y,
    angle: origin.angle,
    dist: origin.dist,
    clamped: origin.clamped,
    bounced: bouncePoints.length > 0,
    bouncePoints,
    points,
    params,
    tier: getFloorNoiseTier(simBody.x, simBody.y),
  };
}

function getDecoyAimTarget(rawX, rawY) {
  return simulateThrowTrajectory(rawX, rawY);
}

function getActiveAimRawTarget() {
  const p = state.player;
  const ammo = state.decoyAmmo;
  if (ammo.charging) {
    const angle = state.input.pointer.inside
      ? Math.atan2(state.input.pointer.y - p.y, state.input.pointer.x - p.x)
      : p.angle;
    return {
      x: p.x + Math.cos(angle) * ammo.chargeDist,
      y: p.y + Math.sin(angle) * ammo.chargeDist,
    };
  }
  if (state.input.pointer.inside) {
    return { x: state.input.pointer.x, y: state.input.pointer.y };
  }
  return {
    x: p.x + Math.cos(p.angle) * DECOY_CONFIG.defaultKeyDist,
    y: p.y + Math.sin(p.angle) * DECOY_CONFIG.defaultKeyDist,
  };
}

function beginDecoyCharge(code) {
  const ammo = state.decoyAmmo;
  const strength = getActiveNoiseStrength();
  if (ammo.charging || ammo.charges < strength.cost || ammo.cooldown > 0) {
    if (ammo.charges < strength.cost && ammo.cooldown <= 0) {
      showBanner(`NEED ${strength.cost} CHARGES FOR ${strength.label}`, '#fb7185', 1.2);
    }
    return;
  }
  ammo.charging = true;
  ammo.chargeKey = code;
  ammo.chargeTime = 0;
  ammo.chargeDist = DECOY_CONFIG.minThrowRange;
  ammo.chargeDir = 1;
}

function releaseDecoyCharge() {
  const ammo = state.decoyAmmo;
  if (!ammo.charging) {
    return false;
  }
  const strength = getActiveNoiseStrength();
  const wasQuickTap = ammo.chargeTime < 0.15;
  const chargeDist = ammo.chargeDist;
  ammo.charging = false;
  ammo.chargeKey = null;

  if (wasQuickTap) {
    if (state.input.pointer.inside) {
      return throwDecoy(state.input.pointer.x, state.input.pointer.y);
    }
    const p = state.player;
    return throwDecoy(
      p.x + Math.cos(p.angle) * strength.defaultKeyDist,
      p.y + Math.sin(p.angle) * strength.defaultKeyDist
    );
  }

  const p = state.player;
  const angle = state.input.pointer.inside
    ? Math.atan2(state.input.pointer.y - p.y, state.input.pointer.x - p.x)
    : p.angle;
  return throwDecoy(p.x + Math.cos(angle) * chargeDist, p.y + Math.sin(angle) * chargeDist);
}

function throwDecoy(rawTargetX, rawTargetY) {
  const ammo = state.decoyAmmo;
  const strength = getActiveNoiseStrength();
  if (ammo.cooldown > 0) {
    return false;
  }
  if (ammo.charges < strength.cost) {
    showBanner(`NEED ${strength.cost} CHARGES FOR ${strength.label}`, '#fb7185', 1.2);
    return false;
  }

  const p = state.player;
  const origin = getThrowOriginAndTarget(rawTargetX, rawTargetY, strength);
  const params = createBallisticParams(
    origin.startX,
    origin.startY,
    origin.targetX,
    origin.targetY
  );

  ammo.charges -= strength.cost;
  ammo.cooldown = DECOY_CONFIG.throwCooldown;

  // Turn player toward throw direction for snappy feel.
  p.angle = origin.angle;

  state.decoys.push({
    x: origin.startX,
    y: origin.startY,
    z: DECOY_CONFIG.startHeight,
    vx: params.vx,
    vy: params.vy,
    vz: params.vz,
    gravity: params.gravity,
    spin: 0,
    phase: 'flying',
    bounces: 0,
    hopZ: 0,
    hopVz: 0,
    activeTimer: 0,
    pulseTimer: 0,
    pulsesLeft: DECOY_CONFIG.pulseCount,
    trail: [{ x: origin.startX, y: origin.startY, z: DECOY_CONFIG.startHeight }],
    strengthId: strength.id,
    strength,
    costSpent: strength.cost,
    noiseTier: 'medium',
    noiseRadius: computeDecoyNoiseRadius('medium', strength),
  });

  playDecoySound('throw', 'medium');
  return true;
}

function spawnLandingSparks(x, y, colorRgb, count) {
  for (let i = 0; i < count; i += 1) {
    const a = (Math.PI * 2 * i) / count + (seededRand(x + y + i * 7.3) - 0.5) * 0.5;
    const speed = 34 + seededRand(x * 0.3 + i * 11.7) * 52;
    state.landingSparks.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 0,
      duration: 0.24 + seededRand(y * 0.5 + i * 3.1) * 0.14,
      colorRgb,
      size: 1.5 + seededRand(i * 5.9) * 1.3,
    });
  }
}

function spawnNoiseRing(x, y, maxRadius, tier, isBounce) {
  const color = isBounce
    ? '148, 163, 184'
    : tier === 'high'
      ? '245, 158, 11'
      : tier === 'low'
        ? '125, 211, 252'
        : '251, 191, 36';
  state.ripples.push({
    x,
    y,
    radius: 6,
    maxRadius,
    life: 0,
    duration: isBounce ? 0.42 : tier === 'high' ? 0.92 : 0.72,
    color,
    alpha: isBounce ? 0.4 : 0.72,
    lineWidth: isBounce ? 1.5 : 2.4,
    dashed: !isBounce,
  });
}

function findNearestWalkableTile(col, row) {
  if (!isNavBlocked(col, row)) {
    return { col, row };
  }
  const cols = GAME_CONFIG.cols;
  const rows = GAME_CONFIG.rows;
  for (let radius = 1; radius <= 3; radius += 1) {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const nc = col + dx;
        const nr = row + dy;
        if (nc >= 0 && nc < cols && nr >= 0 && nr < rows && !isNavBlocked(nc, nr)) {
          return { col: nc, row: nr };
        }
      }
    }
  }
  return { col, row };
}

function findTilePath(startCol, startRow, rawGoalCol, rawGoalRow) {
  const goal = findNearestWalkableTile(rawGoalCol, rawGoalRow);
  const goalCol = goal.col;
  const goalRow = goal.row;
  if (isNavBlocked(goalCol, goalRow)) {
    return null;
  }
  const cols = GAME_CONFIG.cols;
  const rows = GAME_CONFIG.rows;
  const startKey = startRow * cols + startCol;
  const goalKey = goalRow * cols + goalCol;
  if (startKey === goalKey) {
    return [];
  }

  const visited = new Uint8Array(cols * rows);
  const parent = new Int32Array(cols * rows);
  parent.fill(-1);

  const queue = [startKey];
  visited[startKey] = 1;
  let head = 0;

  while (head < queue.length) {
    const curr = queue[head];
    head += 1;
    if (curr === goalKey) {
      break;
    }

    const cx = curr % cols;
    const cy = Math.floor(curr / cols);
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows || isNavBlocked(nx, ny)) {
        continue;
      }
      const nextKey = ny * cols + nx;
      if (visited[nextKey]) {
        continue;
      }
      visited[nextKey] = 1;
      parent[nextKey] = curr;
      queue.push(nextKey);
    }
  }

  if (parent[goalKey] === -1) {
    return null;
  }

  const s = GAME_CONFIG.tileSize;
  const path = [];
  let node = goalKey;
  while (node !== startKey && node !== -1) {
    const nx = node % cols;
    const ny = Math.floor(node / cols);
    path.push({ x: (nx + 0.5) * s, y: (ny + 0.5) * s });
    node = parent[node];
  }
  path.reverse();
  return path;
}

function generateNoise(x, y, radius, tier, source = 'decoy', customLabel = null) {
  const isBounce = source === 'bounce';
  const isPulse = source === 'pulse';
  const label = isBounce
    ? 'CLINK'
    : customLabel
      ? customLabel
      : tier === 'high'
        ? 'LOUD CLANG'
        : tier === 'low'
          ? 'SOFT THUD'
          : 'CLANG';

  if (!isPulse) {
    state.noiseEvents.push({
      x,
      y,
      radius,
      tier,
      source,
      label,
      life: 0,
      duration: isBounce ? 0.65 : customLabel === 'CLAXON BLAST!' ? 1.8 : tier === 'high' ? 1.55 : 1.25,
    });
  }

  spawnNoiseRing(x, y, radius, tier, isBounce);
  alertGuardsToNoise(x, y, radius, source);
  if (isBounce) {
    playDecoySound('bounce', tier);
  } else {
    playDecoySound('land', customLabel === 'CLAXON BLAST!' ? 'high' : customLabel === 'WHISPER' ? 'low' : tier);
  }
}

function canGuardHear(guard, nx, ny, noiseRadius) {
  const dist = Math.hypot(guard.x - nx, guard.y - ny);
  return dist <= noiseRadius + guard.hearingRadius;
}

function getSoundResponse(source) {
  return SOUND_RESPONSES[source] || SOUND_RESPONSES.chime;
}

function getEffectiveGuardSpeed(guard, profile) {
  let speed = profile.speed;
  if (guard.sensitivity === 'acoustic' && (profile === SOUND_RESPONSES.bell || profile === SOUND_RESPONSES.claxon || profile === SOUND_RESPONSES.speaker)) {
    speed = Math.round(speed * 1.15);
  } else if (guard.sensitivity === 'curious' && (profile === SOUND_RESPONSES.whisper || profile === SOUND_RESPONSES.steam)) {
    speed = Math.round(speed * 1.18);
  }
  return speed;
}

function alertGuardsToNoise(nx, ny, noiseRadius, source = 'decoy') {
  const s = GAME_CONFIG.tileSize;
  const goalCol = Math.floor(nx / s);
  const goalRow = Math.floor(ny / s);
  const incomingProfile = getSoundResponse(source);
  const incomingPriority = incomingProfile.priority;
  const heard = [];

  for (const guard of state.guards) {
    if (!canGuardHear(guard, nx, ny, noiseRadius)) {
      continue;
    }

    const dist = Math.hypot(guard.x - nx, guard.y - ny);
    const activeInvestigation =
      guard.mode === 'alert' ||
      guard.mode === 'investigate' ||
      guard.mode === 'inspect';

    // Do not reset a guard already investigating this exact spot with equal/lower priority.
    if (
      activeInvestigation &&
      guard.investigateTarget &&
      Math.hypot(guard.investigateTarget.x - nx, guard.investigateTarget.y - ny) < 24 &&
      incomingPriority <= (guard.responseProfile ? guard.responseProfile.priority : 3)
    ) {
      if (source !== 'footstep') {
        guard.hearingFlash = Math.max(guard.hearingFlash, 0.55);
      }
      continue;
    }

    // Lower-priority sounds (footsteps, whisper) do not override higher-priority alarms.
    if (activeInvestigation && guard.responseProfile) {
      if (incomingPriority < guard.responseProfile.priority && dist > guard.hearingRadius * 1.15) {
        continue;
      }
    }

    const startCol = Math.floor(guard.x / s);
    const startRow = Math.floor(guard.y / s);
    const path = findTilePath(startCol, startRow, goalCol, goalRow);

    guard.investigateTarget = { x: nx, y: ny };
    guard.investigateSource = source;
    guard.responseProfile = incomingProfile;
    guard.inspectDurationCurrent = incomingProfile.inspectDuration;
    guard.alertPulse = 1.0;
    guard.hearingFlash = 1.0;
    guard.heardFrom = { x: nx, y: ny };
    guard.heardLineTimer = source === 'footstep' || source === 'whisper' ? 0.65 : 1.1;

    if (path && path.length > 0) {
      guard.investigatePath = path;
      guard.inspectTimer = 0;
      if (guard.mode === 'investigate') {
        guard.alertTimer = 0;
      } else {
        guard.mode = 'alert';
        guard.alertTimer =
          source === 'claxon' || source === 'bell'
            ? 0.16
            : GUARD_CONFIG.alertTurnDuration;
      }
    } else {
      guard.mode = 'inspect';
      guard.alertTimer = 0;
      guard.investigatePath = [];
      guard.inspectTimer = incomingProfile.inspectDuration;
      guard.angle = Math.atan2(ny - guard.y, nx - guard.x);
    }

    heard.push(guard.id);
  }

  // Advanced guard radio relay (Stage 06): high-priority alarms echo to nearby squadmates.
  if (
    MAP.radioRelayRadius &&
    heard.length > 0 &&
    (source === 'claxon' || source === 'bell' || source === 'speaker')
  ) {
    const relayR = MAP.radioRelayRadius;
    const callers = state.guards.filter((g) => heard.includes(g.id));
    for (const caller of callers) {
      state.ripples.push({
        x: caller.x,
        y: caller.y,
        radius: 10,
        maxRadius: relayR * 0.65,
        life: 0,
        duration: 0.55,
        color: '251, 113, 133',
        alpha: 0.38,
        lineWidth: 1.5,
        dashed: true,
      });
      for (const ally of state.guards) {
        if (heard.includes(ally.id)) continue;
        if (Math.hypot(ally.x - caller.x, ally.y - caller.y) > relayR) continue;
        const startCol = Math.floor(ally.x / s);
        const startRow = Math.floor(ally.y / s);
        const path = findTilePath(startCol, startRow, goalCol, goalRow);
        ally.investigateTarget = { x: nx, y: ny };
        ally.investigateSource = source;
        ally.responseProfile = incomingProfile;
        ally.inspectDurationCurrent = incomingProfile.inspectDuration;
        ally.alertPulse = 1.0;
        ally.hearingFlash = 0.9;
        ally.heardFrom = { x: caller.x, y: caller.y };
        ally.heardLineTimer = 0.9;
        if (path && path.length > 0) {
          ally.investigatePath = path;
          ally.mode = 'alert';
          ally.alertTimer = 0.2;
        }
        heard.push(ally.id);
      }
    }
  }

  return heard;
}

function findBestReturnWaypoint(guard) {
  const s = GAME_CONFIG.tileSize;
  const startCol = Math.floor(guard.x / s);
  const startRow = Math.floor(guard.y / s);
  let bestIndex = guard.waypointIndex;
  let bestPath = null;
  let bestScore = Infinity;

  for (let i = 0; i < guard.waypoints.length; i += 1) {
    const wp = guard.waypoints[i];
    const path = findTilePath(
      startCol,
      startRow,
      Math.floor(wp.x / s),
      Math.floor(wp.y / s)
    );
    if (!path) {
      continue;
    }
    // Slightly prefer the guard's original waypoint on ties to keep route flow steady.
    const score = path.length - (i === guard.waypointIndex ? 0.25 : 0);
    if (score < bestScore) {
      bestScore = score;
      bestIndex = i;
      bestPath = path;
    }
  }

  return { index: bestIndex, path: bestPath };
}

function updateDecoys(dt) {
  const ammo = state.decoyAmmo;
  if (ammo.cooldown > 0) {
    ammo.cooldown = Math.max(0, ammo.cooldown - dt);
  }
  if (ammo.charging) {
    const maxR = getActiveNoiseStrength().maxThrowRange;
    ammo.chargeTime += dt;
    ammo.chargeDist += ammo.chargeDir * DECOY_CONFIG.chargeSpeed * dt;
    if (ammo.chargeDist >= maxR) {
      ammo.chargeDist = maxR;
      ammo.chargeDir = -1;
    } else if (ammo.chargeDist <= DECOY_CONFIG.minThrowRange) {
      ammo.chargeDist = DECOY_CONFIG.minThrowRange;
      ammo.chargeDir = 1;
    }
  }
  const maxCharges = getMaxDecoyCharges();
  if (!MAP.noAutoRecharge && ammo.charges < maxCharges) {
    const rechargeTime = MAP.decoyRechargeTime || DECOY_CONFIG.rechargeTime;
    ammo.rechargeTimer += dt;
    if (ammo.rechargeTimer >= rechargeTime) {
      ammo.rechargeTimer -= rechargeTime;
      ammo.charges += 1;
    }
  } else {
    ammo.rechargeTimer = 0;
  }

  for (let i = state.decoys.length - 1; i >= 0; i -= 1) {
    const decoy = state.decoys[i];

    if (decoy.phase === 'flying') {
      // Sub-step physics to keep arcs and wall bounces framerate-independent.
      let remaining = dt;
      while (remaining > 1e-6 && decoy.phase === 'flying') {
        const subDt = Math.min(remaining, DECOY_CONFIG.simStep);
        remaining -= subDt;
        decoy.spin += subDt * 16;

        const prevBounces = decoy.bounces;
        const step = stepBallisticBody(decoy, subDt);

        // Live airborne decoy-vs-guard collision check (deflects and alerts guard).
        let hitGuard = false;
        if (decoy.z <= 28) {
          for (const guard of state.guards) {
            const decoyCircle = { x: decoy.x, y: decoy.y, radius: DECOY_CONFIG.radius };
            const hit = resolveCirclePairCollision(decoyCircle, guard, 1, 0);
            if (hit.hit) {
              decoy.x = decoyCircle.x;
              decoy.y = decoyCircle.y;
              const vn = decoy.vx * hit.nx + decoy.vy * hit.ny;
              if (vn > 0) {
                decoy.vx -= (1 + DECOY_CONFIG.restitution) * vn * hit.nx;
                decoy.vy -= (1 + DECOY_CONFIG.restitution) * vn * hit.ny;
              }
              if (decoy.bounces < 2) {
                decoy.bounces += 1;
                decoy.vz *= 0.65;
              }
              hitGuard = true;
              spawnContactFlash(hit.contactX, hit.contactY - decoy.z * 0.4, '248, 113, 113', 16);
              generateNoise(decoy.x, decoy.y, DECOY_CONFIG.wallBounceNoise, 'medium', 'bounce');
              break;
            }
          }
        }

        if (!hitGuard && step.bounced && decoy.bounces > prevBounces) {
          spawnLandingSparks(decoy.x, decoy.y - decoy.z * 0.5, '226, 232, 240', 4);
          spawnContactFlash(
            decoy.x,
            decoy.y - decoy.z * 0.4,
            step.bounceObject ? '94, 234, 212' : '148, 163, 184',
            12
          );
          generateNoise(decoy.x, decoy.y, DECOY_CONFIG.wallBounceNoise, 'medium', 'bounce');
        }

        if (step.landed) {
          decoy.vx = 0;
          decoy.vy = 0;
          decoy.vz = 0;
          decoy.phase = 'active';
          decoy.hopZ = 0;
          decoy.hopVz = DECOY_CONFIG.hopVelocity;
          decoy.landingX = decoy.x;
          decoy.landingY = decoy.y;
          decoy.noiseTier = getFloorNoiseTier(decoy.landingX, decoy.landingY);
          const dStrength = decoy.strength || NOISE_STRENGTHS[1];
          decoy.noiseRadius = computeDecoyNoiseRadius(decoy.noiseTier, dStrength);
          decoy.pulseTimer = 0;
          decoy.pulsesLeft = DECOY_CONFIG.pulseCount - 1;

          const sparkRgb = dStrength.id === 'claxon'
            ? '251, 113, 133'
            : dStrength.id === 'whisper'
              ? '125, 211, 252'
              : decoy.noiseTier === 'high'
                ? '251, 191, 36'
                : decoy.noiseTier === 'low'
                  ? '125, 211, 252'
                  : '253, 224, 71';
          spawnLandingSparks(
            decoy.landingX,
            decoy.landingY,
            sparkRgb,
            dStrength.id === 'claxon' ? 12 : dStrength.id === 'whisper' ? 4 : 8
          );
          generateNoise(
            decoy.landingX,
            decoy.landingY,
            decoy.noiseRadius,
            decoy.noiseTier,
            dStrength.id,
            dStrength.landLabel
          );
          checkDecoyTargets(decoy.landingX, decoy.landingY);
          checkDistractionNodes(decoy.landingX, decoy.landingY);
          break;
        }
      }

      decoy.trail.push({ x: decoy.x, y: decoy.y, z: decoy.z });
      if (decoy.trail.length > DECOY_CONFIG.trailLength) {
        decoy.trail.shift();
      }
      continue;
    }

    // Subtle vertical landing hop settle while anchored to the landing spot.
    if (decoy.hopZ > 0 || decoy.hopVz > 0) {
      decoy.spin += dt * 4.5;
      decoy.hopVz -= DECOY_CONFIG.hopGravity * dt;
      decoy.hopZ += decoy.hopVz * dt;
      if (decoy.hopZ <= 0) {
        decoy.hopZ = 0;
        decoy.hopVz = 0;
      }
    }
    if (decoy.trail.length > 0) {
      decoy.trail.shift();
    }

    if (decoy.phase === 'spent') {
      // Player walks over spent decoy to retrieve it back into inventory.
      const pDist = Math.hypot(state.player.x - decoy.x, state.player.y - decoy.y);
      if (pDist <= state.player.radius + DECOY_CONFIG.radius + 12) {
        const gain = decoy.costSpent || 1;
        state.decoyAmmo.charges = Math.min(maxCharges, state.decoyAmmo.charges + gain);
        spawnContactFlash(decoy.x, decoy.y, '94, 234, 212', 18);
        playDecoySound('throw', 'low');
        showBanner(`RECOVERED +${gain} DECOY`, '#5eead4', 1.2);
        state.decoys.splice(i, 1);
      }
      continue;
    }

    // Active distraction lure emitting follow-up acoustic rings at landing position.
    decoy.activeTimer += dt;
    decoy.pulseTimer += dt;
    if (decoy.pulsesLeft > 0 && decoy.pulseTimer >= DECOY_CONFIG.pulseInterval) {
      decoy.pulseTimer = 0;
      decoy.pulsesLeft -= 1;
      generateNoise(
        decoy.landingX,
        decoy.landingY,
        decoy.noiseRadius * 0.85,
        decoy.noiseTier,
        'pulse'
      );
    }

    if (decoy.activeTimer >= DECOY_CONFIG.activeDuration) {
      if (MAP.retrievableDecoys) {
        decoy.phase = 'spent';
      } else {
        state.decoys.splice(i, 1);
      }
    }
  }

  for (let i = state.landingSparks.length - 1; i >= 0; i -= 1) {
    const sp = state.landingSparks[i];
    sp.life += dt;
    if (sp.life >= sp.duration) {
      state.landingSparks.splice(i, 1);
      continue;
    }
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vx *= 0.88;
    sp.vy *= 0.88;
  }
}

function updateGuard(guard, dt) {
  guard.alertPulse = Math.max(0, guard.alertPulse - dt * 1.4);
  guard.hearingFlash = Math.max(0, guard.hearingFlash - dt * 1.25);
  if (guard.heardLineTimer > 0) {
    guard.heardLineTimer = Math.max(0, guard.heardLineTimer - dt);
    if (guard.heardLineTimer === 0) {
      guard.heardFrom = null;
    }
  }

  // Brief reaction beat: stop and turn toward the sound source before marching.
  if (guard.mode === 'alert') {
    guard.moving = false;
    guard.alertTimer -= dt;
    guard.walkPhase *= 0.85;
    guard.prevStepCycle = Math.floor(guard.walkPhase / Math.PI);

    if (guard.investigateTarget) {
      const targetAngle = Math.atan2(
        guard.investigateTarget.y - guard.y,
        guard.investigateTarget.x - guard.x
      );
      const diff = normalizeAngle(targetAngle - guard.angle);
      guard.angle += diff * (1 - Math.exp(-GUARD_CONFIG.turnSpeed * 2.6 * dt));
    }

    if (guard.alertTimer <= 0) {
      guard.mode = guard.investigatePath.length > 0 ? 'investigate' : 'inspect';
      if (guard.mode === 'inspect') {
        guard.inspectTimer = guard.inspectDurationCurrent || GUARD_CONFIG.inspectDuration;
      }
    }

    updateGuardCone(guard);
    return;
  }

  // Move along a BFS path during 'investigate' or 'return' modes.
  if (guard.mode === 'investigate' || guard.mode === 'return') {
    if (guard.investigatePath.length === 0) {
      if (guard.mode === 'investigate') {
        guard.mode = 'inspect';
        guard.inspectTimer = guard.inspectDurationCurrent || GUARD_CONFIG.inspectDuration;
      } else {
        guard.mode = 'patrol';
      }
      updateGuardCone(guard);
      return;
    }

    const wp = guard.investigatePath[0];
    const dx = wp.x - guard.x;
    const dy = wp.y - guard.y;
    const dist = Math.hypot(dx, dy);
    const speed =
      guard.mode === 'investigate'
        ? getEffectiveGuardSpeed(guard, guard.responseProfile || SOUND_RESPONSES.chime)
        : guard.speed;
    const step = speed * dt;

    if (dist <= Math.max(3, step)) {
      guard.x = wp.x;
      guard.y = wp.y;
      guard.investigatePath.shift();
      guard.moving = false;
      if (guard.investigatePath.length === 0) {
        if (guard.mode === 'investigate') {
          guard.mode = 'inspect';
          guard.inspectTimer = guard.inspectDurationCurrent || GUARD_CONFIG.inspectDuration;
        } else {
          guard.mode = 'patrol';
        }
      }
    } else {
      const dirX = dx / dist;
      const dirY = dy / dist;
      const resolved = resolveWallCollisions(
        guard.x + dirX * step,
        guard.y + dirY * step,
        guard.radius
      );
      guard.x = resolved.x;
      guard.y = resolved.y;
      guard.moving = true;

      const targetAngle = Math.atan2(dirY, dirX);
      const diff = normalizeAngle(targetAngle - guard.angle);
      guard.angle += diff * (1 - Math.exp(-GUARD_CONFIG.turnSpeed * 1.8 * dt));

      guard.walkPhase += dt * (guard.mode === 'investigate' ? Math.max(7.2, speed * 0.1) : 7.6);
      const stepCycle = Math.floor(guard.walkPhase / Math.PI);
      if (stepCycle !== guard.prevStepCycle) {
        guard.prevStepCycle = stepCycle;
        guard.stepSide *= -1;
        spawnGuardGrateRipple(guard);
      }
    }

    updateGuardCone(guard);
    return;
  }

  // Sweep flashlight back and forth over the sound location before returning.
  if (guard.mode === 'inspect') {
    guard.moving = false;
    guard.inspectTimer -= dt;
    guard.walkPhase *= 0.85;
    guard.prevStepCycle = Math.floor(guard.walkPhase / Math.PI);

    if (guard.investigateTarget) {
      const sweepAmp = guard.responseProfile ? guard.responseProfile.sweepAmp : 0.65;
      const baseAngle = Math.atan2(
        guard.investigateTarget.y - guard.y,
        guard.investigateTarget.x - guard.x
      );
      const sweep = Math.sin(guard.inspectTimer * (sweepAmp > 0.78 ? 4.1 : 2.8)) * sweepAmp;
      const diff = normalizeAngle(baseAngle + sweep - guard.angle);
      guard.angle += diff * (1 - Math.exp(-GUARD_CONFIG.turnSpeed * dt));
    }

    if (guard.inspectTimer <= 0) {
      const best = findBestReturnWaypoint(guard);
      guard.investigateTarget = null;
      guard.investigateSource = null;
      guard.waypointIndex = best.index;
      if (best.path && best.path.length > 0) {
        guard.mode = 'return';
        guard.investigatePath = best.path;
      } else {
        guard.mode = 'patrol';
        guard.investigatePath = [];
      }
    }

    updateGuardCone(guard);
    return;
  }

  const targetWp = guard.waypoints[guard.waypointIndex];

  if (guard.mode === 'pause') {
    guard.moving = false;
    guard.pauseTimer += dt;
    guard.walkPhase *= 0.85;
    guard.prevStepCycle = Math.floor(guard.walkPhase / Math.PI);

    // Sweep gaze across configured lookAngles during the waypoint pause.
    const looks = targetWp.lookAngles;
    if (looks.length > 0 && guard.pauseDuration > 0) {
      const progress = Math.min(0.999, guard.pauseTimer / guard.pauseDuration);
      const lookIdx = Math.floor(progress * looks.length);
      const targetAngle = looks[lookIdx];
      const diff = normalizeAngle(targetAngle - guard.angle);
      guard.angle += diff * (1 - Math.exp(-GUARD_CONFIG.turnSpeed * dt));
    }

    if (guard.pauseTimer >= guard.pauseDuration) {
      advanceGuardWaypoint(guard);
      guard.mode = 'patrol';
      guard.pauseTimer = 0;
      guard.pauseDuration = 0;
    }

    updateGuardCone(guard);
    return;
  }

  const dx = targetWp.x - guard.x;
  const dy = targetWp.y - guard.y;
  const dist = Math.hypot(dx, dy);
  const step = guard.speed * dt;

  if (dist <= Math.max(2.5, step)) {
    guard.x = targetWp.x;
    guard.y = targetWp.y;
    guard.moving = false;
    if (targetWp.pause > 0) {
      guard.mode = 'pause';
      guard.pauseTimer = 0;
      guard.pauseDuration = targetWp.pause;
    } else {
      advanceGuardWaypoint(guard);
    }
  } else {
    const dirX = dx / dist;
    const dirY = dy / dist;
    const resolved = resolveWallCollisions(
      guard.x + dirX * step,
      guard.y + dirY * step,
      guard.radius
    );
    guard.x = resolved.x;
    guard.y = resolved.y;
    guard.moving = true;

    const targetAngle = Math.atan2(dirY, dirX);
    const diff = normalizeAngle(targetAngle - guard.angle);
    guard.angle += diff * (1 - Math.exp(-GUARD_CONFIG.turnSpeed * 1.4 * dt));

    guard.walkPhase += dt * 7.6;
    const stepCycle = Math.floor(guard.walkPhase / Math.PI);
    if (stepCycle !== guard.prevStepCycle) {
      guard.prevStepCycle = stepCycle;
      guard.stepSide *= -1;
      spawnGuardGrateRipple(guard);
    }
  }

  updateGuardCone(guard);
}

function resolveSpriteCollisions(dt) {
  const c = state.collisions;
  c.guard = null;
  c.decoy = null;
  c.bumpCooldown = Math.max(0, c.bumpCooldown - dt);
  c.decoyBumpCooldown = Math.max(0, c.decoyBumpCooldown - dt);
  c.lastHitTimer = Math.max(0, c.lastHitTimer - dt);
  if (c.lastHitTimer === 0 && !c.wall && !c.object) {
    c.label = '';
  }

  const player = state.player;
  let bumpedGuard = null;
  let bumpContact = null;

  // Two passes settle crowded multi-sprite contacts (e.g. player between two guards).
  for (let pass = 0; pass < 2; pass += 1) {
    // Guard-vs-guard solid separation so investigating guards never overlap.
    for (let i = 0; i < state.guards.length; i += 1) {
      for (let j = i + 1; j < state.guards.length; j += 1) {
        const pair = resolveCirclePairCollision(state.guards[i], state.guards[j], 0.5, 0.5);
        if (pair.hit) {
          const safeA = resolveWallCollisions(state.guards[i].x, state.guards[i].y, state.guards[i].radius);
          const safeB = resolveWallCollisions(state.guards[j].x, state.guards[j].y, state.guards[j].radius);
          state.guards[i].x = safeA.x;
          state.guards[i].y = safeA.y;
          state.guards[j].x = safeB.x;
          state.guards[j].y = safeB.y;
        }
      }
    }

    // Player-vs-guard solid separation.
    for (const guard of state.guards) {
      const pair = resolveCirclePairCollision(player, guard, 0.72, 0.28);
      if (!pair.hit) {
        continue;
      }
      const safeP = resolveWallCollisions(player.x, player.y, player.radius);
      const safeG = resolveWallCollisions(guard.x, guard.y, guard.radius);
      player.x = safeP.x;
      player.y = safeP.y;
      guard.x = safeG.x;
      guard.y = safeG.y;

      if (!bumpedGuard) {
        bumpedGuard = guard;
        bumpContact = { x: pair.contactX, y: pair.contactY };
      }
    }
  }

  // Trigger guard alert reaction once per bump contact.
  if (bumpedGuard) {
    c.guard = bumpedGuard;
    c.label = `Contact: ${bumpedGuard.label} (Guard)`;
    c.lastHitTimer = 0.6;

    if (c.bumpCooldown <= 0) {
      c.bumpCooldown = 0.55;
      spawnContactFlash(bumpContact.x, bumpContact.y, '248, 113, 113', 20);
      bumpedGuard.investigateTarget = { x: player.x, y: player.y };
      bumpedGuard.investigateSource = 'bump';
      bumpedGuard.alertPulse = 1.0;
      bumpedGuard.hearingFlash = 1.0;
      bumpedGuard.heardFrom = { x: player.x, y: player.y };
      bumpedGuard.heardLineTimer = 0.75;
      bumpedGuard.mode = 'inspect';
      bumpedGuard.investigatePath = [];
      bumpedGuard.inspectTimer = GUARD_CONFIG.inspectDuration;
      bumpedGuard.angle = Math.atan2(player.y - bumpedGuard.y, player.x - bumpedGuard.x);
      updateGuardCone(bumpedGuard);
    }
  }

  // Player-vs-active landed decoy object contact detection (soft kick ripple).
  for (const decoy of state.decoys) {
    if (decoy.phase !== 'active') {
      continue;
    }
    const dist = Math.hypot(player.x - decoy.x, player.y - decoy.y);
    if (dist < player.radius + DECOY_CONFIG.radius + 2) {
      c.decoy = decoy;
      c.label = 'Contact: Noise Decoy';
      c.lastHitTimer = 0.45;
      if (c.decoyBumpCooldown <= 0) {
        c.decoyBumpCooldown = 0.6;
        spawnContactFlash(decoy.x, decoy.y, '251, 191, 36', 14);
        playDecoySound('bounce', 'medium');
      }
      break;
    }
  }
}

function checkDecoyTargets(x, y) {
  for (const target of state.targets) {
    if (target.hit && (!target.pairGroup || target.locked)) {
      continue;
    }
    const dist = Math.hypot(x - target.x, y - target.y);
    if (dist > target.radius + 14) {
      continue;
    }

    target.hit = true;
    target.hitFlash = 1.0;

    if (target.pairGroup) {
      target.timer = target.timeLimit;
      const groupTargets = state.targets.filter((t) => t.pairGroup === target.pairGroup);
      const allActive = groupTargets.every((t) => t.hit);
      if (allActive) {
        for (const gt of groupTargets) {
          gt.locked = true;
          gt.timer = 0;
        }
        const gate = state.gates.find((g) => g.id === target.gateId);
        if (gate) {
          gate.unlocked = true;
          showBanner(`${gate.label.toUpperCase()} UNLOCKED — Proceed to Exit`, '#34d399', 2.8);
        }
        spawnContactFlash(target.x, target.y, '52, 211, 153', 48);
        playDecoySound('land', 'high');
      } else {
        showBanner(
          `${target.label.toUpperCase()} ACTIVE — Hit Pair Within ${target.timeLimit.toFixed(0)}s!`,
          '#fbbf24',
          2.2
        );
        spawnContactFlash(target.x, target.y, '251, 191, 36', 38);
        playDecoySound('land', 'medium');
      }
      continue;
    }

    const gate = state.gates.find((g) => g.id === target.gateId);
    if (gate) {
      gate.unlocked = true;
      showBanner(`${gate.label.toUpperCase()} UNLOCKED — Proceed to Exit`, '#5eead4', 2.8);
    }
    spawnContactFlash(target.x, target.y, '52, 211, 153', 44);
    playDecoySound('land', 'low');
  }
}

function checkDistractionNodes(x, y) {
  for (const node of state.distractionNodes) {
    if (node.cooldown > 0) {
      continue;
    }
    if (Math.hypot(x - node.x, y - node.y) > node.triggerRadius) {
      continue;
    }

    node.cooldown = node.cooldownDuration;
    node.pulse = 1.0;

    if (node.type === 'steam') {
      // Spawn a vision-blocking steam cloud while drawing nearby guards to the hiss.
      state.steamClouds.push({
        x: node.x,
        y: node.y,
        radius: 76,
        life: 0,
        duration: 4.5,
      });
      generateNoise(node.x, node.y, node.noiseRadius, node.tier, 'steam', 'STEAM HISS');
      showBanner('STEAM VALVE — Smoke Blocks Sight!', '#67e8f9', 2.0);
    } else if (node.type === 'bell') {
      generateNoise(node.x, node.y, node.noiseRadius, node.tier, 'bell', 'ALARM BELL!');
      showBanner('ALARM BELL — Guards Rushing!', '#fde047', 2.0);
    } else if (node.type === 'speaker') {
      generateNoise(node.x, node.y, node.noiseRadius, node.tier, 'speaker', 'PA BROADCAST!');
      showBanner('PA SPEAKER — Long-Range Pull!', '#c084fc', 2.0);
    }
  }
}

function isLineBlockedBySteam(ax, ay, bx, by) {
  if (state.steamClouds.length === 0) {
    return false;
  }
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  for (const cloud of state.steamClouds) {
    const t =
      lenSq > 1e-6
        ? Math.max(0, Math.min(1, ((cloud.x - ax) * abx + (cloud.y - ay) * aby) / lenSq))
        : 0;
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    if (Math.hypot(cloud.x - cx, cloud.y - cy) <= cloud.radius * 0.85) {
      return true;
    }
  }
  return false;
}

function updateDynamicLevelElements(dt) {
  if (state.bannerTimer > 0) {
    state.bannerTimer = Math.max(0, state.bannerTimer - dt);
  }

  for (const t of state.targets) {
    t.hitFlash = Math.max(0, t.hitFlash - dt * 1.6);
    if (t.pairGroup && t.hit && !t.locked) {
      t.timer -= dt;
      if (t.timer <= 0) {
        t.hit = false;
        t.timer = 0;
        showBanner('SWITCH TIMED OUT — Retry Timed Pair', '#fb7185', 1.8);
      }
    }
  }

  for (const node of state.distractionNodes) {
    node.cooldown = Math.max(0, node.cooldown - dt);
    node.pulse = Math.max(0, node.pulse - dt * 1.2);
  }

  for (let i = state.steamClouds.length - 1; i >= 0; i -= 1) {
    const c = state.steamClouds[i];
    c.life += dt;
    if (c.life >= c.duration) {
      state.steamClouds.splice(i, 1);
    }
  }

  // Smoothly slide open unlocked security gates.
  for (const g of state.gates) {
    if (g.unlocked && g.openProgress < 1) {
      g.openProgress = Math.min(1, g.openProgress + dt * 1.85);
    }
  }

  // Oscillate vertical and horizontal moving blockers smoothly on floor tracks.
  for (const b of state.blockers) {
    const t = 0.5 + 0.5 * Math.sin(state.elapsed * b.freq + b.phase);
    if (b.axis === 'h') {
      const prevX = b.x;
      b.x = b.minX + t * (b.maxX - b.minX);
      b.vx = dt > 0 ? (b.x - prevX) / dt : 0;
    } else {
      const prevY = b.y;
      b.y = b.minY + t * (b.maxY - b.minY);
      b.vy = dt > 0 ? (b.y - prevY) / dt : 0;
    }

    // Gently push player aside if the moving obstacle grazes them.
    const res = resolveCircleRectCollision(
      state.player.x,
      state.player.y,
      state.player.radius,
      b.x,
      b.y,
      b.x + b.rw,
      b.y + b.rh
    );
    if (res.hit) {
      state.player.x = res.x;
      state.player.y = res.y;
      state.collisions.object = b;
      state.collisions.label = `Contact: ${b.label}`;
      state.collisions.lastHitTimer = 0.4;
    }
  }

  // Collect spare field decoy pickups when walked over.
  const maxCharges = getMaxDecoyCharges();
  for (const pickup of state.ammoPickups) {
    if (pickup.collected) continue;
    const dist = Math.hypot(state.player.x - pickup.x, state.player.y - pickup.y);
    if (dist <= state.player.radius + 14) {
      if (state.decoyAmmo.charges < maxCharges) {
        pickup.collected = true;
        state.decoyAmmo.charges = Math.min(maxCharges, state.decoyAmmo.charges + pickup.amount);
        spawnContactFlash(pickup.x, pickup.y, '52, 211, 153', 24);
        playDecoySound('land', 'low');
        showBanner(`COLLECTED +${pickup.amount} SPARE DECOY`, '#34d399', 1.6);
      }
    }
  }

  // Update soft room checkpoint when progressing eastward.
  const cps = MAP.checkpoints || [];
  const playerTileX = state.player.x / GAME_CONFIG.tileSize;
  for (let i = state.checkpointIndex + 1; i < cps.length; i += 1) {
    if (playerTileX >= cps[i].minTileX) {
      state.checkpointIndex = i;
      showBanner(`CHECKPOINT: ${cps[i].label}`, '#7dd3fc', 1.8);
    }
  }

  // Check exit zone completion.
  if (!state.levelComplete && MAP.exitZone) {
    const s = GAME_CONFIG.tileSize;
    const ex = MAP.exitZone.x * s;
    const ey = MAP.exitZone.y * s;
    const ew = MAP.exitZone.w * s;
    const eh = MAP.exitZone.h * s;
    if (
      state.player.x >= ex &&
      state.player.x <= ex + ew &&
      state.player.y >= ey &&
      state.player.y <= ey + eh
    ) {
      state.levelComplete = true;
      const nextMsg =
        currentLevelIndex === 0
          ? 'STAGE 01 COMPLETE  —  Press Enter or 2 for Stage 02'
          : currentLevelIndex === 1
            ? 'STAGE 02 COMPLETE  —  Press Enter or 3 for Stage 03'
            : currentLevelIndex === 2
              ? 'STAGE 03 COMPLETE  —  Press Enter or 4 for Stage 04'
              : currentLevelIndex === 3
                ? 'STAGE 04 COMPLETE  —  Press Enter or 5 for Stage 05'
                : currentLevelIndex === 4
                  ? 'STAGE 05 COMPLETE  —  Press Enter or 6 for Finale'
                  : 'BLACKOUT CORE CLEARED!  —  Campaign Complete! Enter / 1 to Replay';
      showBanner(nextMsg, '#34d399', 999);
      playDecoySound('land', 'high');
    }
  }
}

function updateGuardSight(dt) {
  if (state.spottedTimer > 0) {
    state.spottedTimer = Math.max(0, state.spottedTimer - dt);
    if (state.spottedTimer === 0) {
      respawnAtCheckpoint();
      showBanner('RESET TO CHECKPOINT', '#fbbf24', 1.6);
    }
    return;
  }

  if (state.levelComplete) {
    state.sightExposure = 0;
    return;
  }

  const p = state.player;
  let seenByGuard = null;

  if (!p.hiddenSpot) {
    for (const guard of state.guards) {
      const dx = p.x - guard.x;
      const dy = p.y - guard.y;
      const dist = Math.hypot(dx, dy);
      if (dist > GUARD_CONFIG.coneRange) {
        continue;
      }
      const angleToPlayer = Math.atan2(dy, dx);
      if (Math.abs(normalizeAngle(angleToPlayer - guard.angle)) > GUARD_CONFIG.coneHalfAngle) {
        continue;
      }
      const ray = castWallRay(guard.x, guard.y, angleToPlayer, dist);
      if (ray.dist >= dist - p.radius * 0.6 && !isLineBlockedBySteam(guard.x, guard.y, p.x, p.y)) {
        seenByGuard = guard;
        break;
      }
    }
  }

  if (seenByGuard) {
    state.sightExposure = Math.min(1, state.sightExposure + dt / GUARD_CONFIG.sightCatchTime);
    seenByGuard.angle +=
      normalizeAngle(Math.atan2(p.y - seenByGuard.y, p.x - seenByGuard.x) - seenByGuard.angle) *
      (1 - Math.exp(-8 * dt));
    if (state.sightExposure >= 1) {
      state.spottedTimer = 0.75;
      showBanner('SPOTTED! Resetting to Checkpoint', '#f87171', 1.2);
      playDecoySound('land', 'high');
    }
  } else {
    state.sightExposure = Math.max(0, state.sightExposure - dt * GUARD_CONFIG.sightDrainRate);
  }
}

function update(dt) {
  state.elapsed += dt;
  state.frameCount += 1;
  state.fpsTimer += dt;

  if (state.fpsTimer >= 0.5) {
    state.fps = Math.round(state.frameCount / state.fpsTimer);
    state.frameCount = 0;
    state.fpsTimer = 0;
  }

  if (state.spottedTimer <= 0 && !state.levelComplete) {
    updatePlayer(dt);
    updateDecoys(dt);
  }
  updateDynamicLevelElements(dt);
  for (const guard of state.guards) {
    updateGuard(guard, dt);
  }
  resolveSpriteCollisions(dt);
  updateGuardSight(dt);

  for (let i = state.contactFlashes.length - 1; i >= 0; i -= 1) {
    const cf = state.contactFlashes[i];
    cf.life += dt;
    if (cf.life >= cf.duration) {
      state.contactFlashes.splice(i, 1);
      continue;
    }
    cf.radius = 3 + (cf.maxRadius - 3) * (cf.life / cf.duration);
  }

  for (let i = state.noiseEvents.length - 1; i >= 0; i -= 1) {
    const ev = state.noiseEvents[i];
    ev.life += dt;
    if (ev.life >= ev.duration) {
      state.noiseEvents.splice(i, 1);
    }
  }

  for (let i = state.ripples.length - 1; i >= 0; i -= 1) {
    const ripple = state.ripples[i];
    ripple.life += dt;
    if (ripple.life >= ripple.duration) {
      state.ripples.splice(i, 1);
      continue;
    }
    const t = ripple.life / ripple.duration;
    ripple.radius = 5 + (ripple.maxRadius - 5) * (1 - (1 - t) * (1 - t));
  }

  for (const mote of dustMotes) {
    mote.x += mote.vx * dt;
    mote.y += mote.vy * dt;

    if (mote.x < 44) mote.x = GAME_CONFIG.width - 44;
    if (mote.x > GAME_CONFIG.width - 44) mote.x = 44;
    if (mote.y < 44) mote.y = GAME_CONFIG.height - 44;
    if (mote.y > GAME_CONFIG.height - 44) mote.y = 44;
  }
}

function renderDynamicDetails() {
  const s = GAME_CONFIG.tileSize;
  const pulse = (Math.sin(state.elapsed * 2.1) + 1) / 2;

  // Vault Core gentle pulse ring (Stage 02 only)
  if (MAP.vaultDecor) {
    const vaultX = 27.5 * s;
    const vaultY = 9.5 * s;
    ctx.save();
    ctx.strokeStyle = `rgba(245, 158, 11, ${0.14 + pulse * 0.24})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(vaultX, vaultY, 16 + pulse * 10, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = `rgba(245, 158, 11, ${0.4 + pulse * 0.35})`;
    ctx.beginPath();
    ctx.arc(vaultX, vaultY, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Subtle server rack blinking LEDs + shadow alcove breathing highlight
  ctx.save();
  for (let i = 0; i < MAP.hidingSpots.length; i += 1) {
    const spot = MAP.hidingSpots[i];
    const px = tileRectToPx(spot);

    if (spot.type === 'shadow') {
      const alpha = 0.08 + ((Math.sin(state.elapsed * 1.6 + i) + 1) / 2) * 0.14;
      ctx.strokeStyle = `rgba(45, 212, 191, ${alpha})`;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px.x + 2, px.y + 2, px.w - 4, px.h - 4);
    } else if (spot.type === 'server_rack') {
      for (let b = 0; b < 4; b += 1) {
        const blink = Math.sin(state.elapsed * 4.2 + i * 2.1 + b * 1.7) > 0.15;
        ctx.fillStyle = blink
          ? b % 2 === 0
            ? 'rgba(56, 189, 248, 0.95)'
            : 'rgba(52, 211, 153, 0.95)'
          : 'rgba(15, 23, 42, 0.8)';
        ctx.fillRect(px.x + 12 + b * 14, px.y + px.h - 9, 4, 3);
      }
    }
  }
  ctx.restore();

  // Atmospheric dust motes
  ctx.save();
  for (const mote of dustMotes) {
    const alpha = 0.08 + ((Math.sin(state.elapsed * 1.2 + mote.phase) + 1) / 2) * 0.14;
    ctx.fillStyle = `rgba(226, 232, 240, ${alpha})`;
    ctx.beginPath();
    ctx.arc(mote.x, mote.y, mote.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function renderFootstepRipples() {
  if (state.ripples.length === 0) {
    return;
  }

  ctx.save();
  for (const ripple of state.ripples) {
    const t = ripple.life / ripple.duration;
    const alpha = ripple.alpha * (1 - t);
    ctx.strokeStyle = `rgba(${ripple.color}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = ripple.lineWidth || 1.5;
    if (ripple.dashed) {
      ctx.setLineDash([8, 6]);
    } else {
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, ripple.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

function renderDecoyAimPreview() {
  const ammo = state.decoyAmmo;
  if (ammo.charges <= 0 || (!state.input.pointer.inside && !ammo.charging)) {
    return;
  }

  if (!ammo.charging) {
    const py = state.input.pointer.y;
    if (py <= GAME_CONFIG.tileSize || py >= GAME_CONFIG.height - GAME_CONFIG.tileSize) {
      return;
    }
  }

  const raw = getActiveAimRawTarget();
  const strength = getActiveNoiseStrength();
  const sim = simulateThrowTrajectory(raw.x, raw.y);
  const noiseRadius = computeDecoyNoiseRadius(sim.tier, strength);
  const colorRgb = strength.colorRgb;

  ctx.save();
  // Acoustic radius preview centered at the simulated landing point (even after bounces).
  ctx.strokeStyle = `rgba(${colorRgb}, ${ammo.charging ? 0.28 : 0.16})`;
  ctx.fillStyle = `rgba(${colorRgb}, ${ammo.charging ? 0.05 : 0.025})`;
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(sim.landingX, sim.landingY, noiseRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Preview highlight on any guard whose noise detection radius overlaps this throw.
  for (const guard of state.guards) {
    if (canGuardHear(guard, sim.landingX, sim.landingY, noiseRadius)) {
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
      ctx.fillStyle = 'rgba(251, 146, 60, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(guard.x, guard.y, guard.hearingRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Ground shadow projection path along the floor
  if (sim.points.length > 1) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(sim.points[0].x, sim.points[0].y);
    for (let i = 1; i < sim.points.length; i += 1) {
      ctx.lineTo(sim.points[i].x, sim.points[i].y);
    }
    ctx.stroke();

    // True elevated ballistic trajectory arc
    ctx.strokeStyle = `rgba(${colorRgb}, ${ammo.charging ? 0.72 : 0.45})`;
    ctx.lineWidth = ammo.charging ? 2 : 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(sim.points[0].x, sim.points[0].y - sim.points[0].z);
    for (let i = 1; i < sim.points.length; i += 1) {
      ctx.lineTo(sim.points[i].x, sim.points[i].y - sim.points[i].z);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Wall ricochet impact markers along trajectory
  for (const bp of sim.bouncePoints) {
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(bp.x, bp.y - bp.z, 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Landing reticle crosshair
  ctx.strokeStyle = `rgba(${colorRgb}, 0.85)`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(sim.landingX, sim.landingY, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = `rgba(${colorRgb}, 0.9)`;
  ctx.beginPath();
  ctx.arc(sim.landingX, sim.landingY, 2.1, 0, Math.PI * 2);
  ctx.fill();

  // Power ring while holding E/F/Space to dial distance
  if (ammo.charging) {
    const maxR = strength.maxThrowRange;
    const frac = Math.min(
      1,
      Math.max(0, (ammo.chargeDist - DECOY_CONFIG.minThrowRange) / (maxR - DECOY_CONFIG.minThrowRange))
    );
    ctx.strokeStyle = `rgba(${colorRgb}, 0.95)`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(
      sim.landingX,
      sim.landingY,
      11.5,
      -Math.PI / 2,
      -Math.PI / 2 + frac * Math.PI * 2
    );
    ctx.stroke();
  }

  // Compact throw distance + strength label beside landing spot (40px = 1.0m)
  let tag = sim.clamped
    ? `${strength.label} ${(sim.dist / GAME_CONFIG.tileSize).toFixed(1)}m MAX`
    : `${strength.label} ${(sim.dist / GAME_CONFIG.tileSize).toFixed(1)}m`;

  // Highlight if this throw triggers an interactive distraction fixture.
  for (const node of state.distractionNodes) {
    if (node.cooldown <= 0 && Math.hypot(sim.landingX - node.x, sim.landingY - node.y) <= node.triggerRadius) {
      tag = `TRIGGER: ${node.label.toUpperCase()}`;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.triggerRadius, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = `rgba(${colorRgb}, 0.88)`;
  ctx.fillText(tag, sim.landingX, sim.landingY + 11);
  ctx.restore();
}

function renderDecoys() {
  for (const decoy of state.decoys) {
    const drawZ = decoy.phase === 'flying' ? decoy.z : decoy.hopZ;
    const scale = 1 + drawZ * 0.012;
    const shadowAlpha = Math.max(0.18, 0.52 - drawZ * 0.007);
    const activePulse =
      decoy.phase === 'active' ? (Math.sin(state.elapsed * 18) + 1) / 2 : 0;

    ctx.save();
    // Fading trajectory ribbon behind airborne decoy
    if (decoy.trail && decoy.trail.length > 1) {
      for (let i = 1; i < decoy.trail.length; i += 1) {
        const a = decoy.trail[i - 1];
        const b = decoy.trail[i];
        const frac = i / decoy.trail.length;
        ctx.strokeStyle = `rgba(251, 191, 36, ${(frac * 0.48).toFixed(3)})`;
        ctx.lineWidth = 1 + frac * 2.2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y - a.z);
        ctx.lineTo(b.x, b.y - b.z);
        ctx.stroke();
      }
    }

    // Subtle ground drop ring communicating altitude while falling
    if (decoy.phase === 'flying' && drawZ > 1) {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(decoy.x, decoy.y, 4 + drawZ * 0.12, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ground shadow directly beneath current ground coordinate
    ctx.fillStyle = `rgba(2, 6, 23, ${shadowAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(decoy.x + 1.5, decoy.y + 2, 5.5, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fade out gently in final 0.5s of active duration (unless retrievable)
    if (decoy.phase === 'active' && !MAP.retrievableDecoys) {
      const remaining = DECOY_CONFIG.activeDuration - decoy.activeTimer;
      if (remaining < 0.5) {
        ctx.globalAlpha = Math.max(0, remaining / 0.5);
      }
    }

    // Pulsing teal pickup halo for spent retrievable decoys
    if (decoy.phase === 'spent') {
      const rPulse = (Math.sin(state.elapsed * 4.5) + 1) / 2;
      ctx.strokeStyle = `rgba(94, 234, 212, ${(0.45 + rPulse * 0.4).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(decoy.x, decoy.y, 11 + rPulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Elevated decoy puck body (wind-up brass noise chime)
    ctx.translate(decoy.x, decoy.y - drawZ);
    ctx.scale(scale, scale);
    ctx.rotate(decoy.spin);

    ctx.fillStyle = '#334155';
    ctx.strokeStyle = decoy.noiseTier === 'high' ? '#fbbf24' : '#f59e0b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, DECOY_CONFIG.radius + 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Brass chime notch & flashing beacon dot
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-3, -1, 6, 2);

    ctx.fillStyle =
      decoy.phase === 'active' && activePulse > 0.45 ? '#fef08a' : '#f59e0b';
    ctx.beginPath();
    ctx.arc(0, 0, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Impact dust/spark puffs on wall bounce and landing
  if (state.landingSparks.length > 0) {
    ctx.save();
    for (const sp of state.landingSparks) {
      const alpha = 1 - sp.life / sp.duration;
      ctx.fillStyle = `rgba(${sp.colorRgb}, ${(alpha * 0.85).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size * alpha + 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function renderPlayer() {
  const p = state.player;
  const hidden = p.cloakBlend > 0.25;
  const stride = p.moving ? Math.sin(p.walkPhase) : 0;
  const crouchScale = 1 - (p.sneaking ? 0.08 : 0) - p.cloakBlend * 0.06;
  const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * 0.7 : Math.sin(state.elapsed * 2.4) * 0.25;
  const onLoudFloor = p.floor && FLOOR_TYPES[p.floor.type].noise === 'high';

  const accentColor = hidden ? '#5eead4' : onLoudFloor ? '#fbbf24' : '#38bdf8';
  const rimRgb = hidden ? '94, 234, 212' : onLoudFloor ? '245, 158, 11' : '56, 189, 248';

  ctx.save();
  ctx.translate(p.x, p.y);

  // Subtle status ring around feet
  ctx.save();
  ctx.strokeStyle = `rgba(${rimRgb}, ${hidden ? 0.55 : p.sneaking ? 0.42 : 0.28})`;
  ctx.lineWidth = hidden ? 1.8 : 1.25;
  if (p.sneaking && !hidden) {
    ctx.setLineDash([4, 4]);
  }
  ctx.beginPath();
  ctx.arc(0, 0, p.radius + 3.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Ground contact shadow (offset toward bottom-right like wall shadows)
  ctx.fillStyle = `rgba(2, 6, 23, ${hidden ? 0.35 : 0.52})`;
  ctx.beginPath();
  ctx.ellipse(2.5, 3.5, 12.5 * crouchScale, 10.5 * crouchScale, p.angle, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(p.angle);
  ctx.scale(crouchScale + bob * 0.02, crouchScale - bob * 0.015);
  ctx.globalAlpha = 1 - p.cloakBlend * 0.34;

  // Faint forward directional chevron
  ctx.strokeStyle = `rgba(${rimRgb}, ${hidden ? 0.3 : 0.5})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(19, -4);
  ctx.lineTo(23.5, 0);
  ctx.lineTo(19, 4);
  ctx.stroke();

  // Animated boots peeking beneath shoulders during walk cycle
  const footSwing = stride * (p.sneaking ? 3.8 : 6.2);
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(footSwing, -5.5, 4.4, 2.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-footSwing, 5.5, 4.4, 2.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Tactical decoy pack on the operative's back
  ctx.fillStyle = '#111827';
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-12, -6.5, 7.5, 13, 2.5);
  ctx.fill();
  ctx.stroke();

  // Tiny decoy rig status LED on pack (dims when out of charges)
  ctx.fillStyle = state.decoyAmmo.charges > 0 ? accentColor : '#475569';
  ctx.beginPath();
  ctx.arc(-8.5, 0, 1.5, 0, Math.PI * 2);
  ctx.fill();

  // Arms / gloved hands swinging subtly opposite feet
  const armSwing = -stride * (p.sneaking ? 2.2 : 4.2);
  const armReach = p.sneaking ? 7.5 : 5.5;
  ctx.fillStyle = '#293a52';
  ctx.beginPath();
  ctx.ellipse(armReach * 0.4 + armSwing, -9.8, 4.6, 2.6, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(armReach * 0.4 - armSwing, 9.8, 4.6, 2.6, -0.25, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(armReach + armSwing * 0.7, -8.5, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(armReach - armSwing * 0.7, 8.5, 2.4, 0, Math.PI * 2);
  ctx.fill();

  // Broad tapered shoulders / stealth coat
  ctx.fillStyle = hidden ? '#193238' : '#24364e';
  ctx.strokeStyle = hidden ? '#2dd4bf' : '#64748b';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(-6, -9.5);
  ctx.quadraticCurveTo(0, -12, 5.5, -8.5);
  ctx.quadraticCurveTo(8, 0, 5.5, 8.5);
  ctx.quadraticCurveTo(0, 12, -6, 9.5);
  ctx.quadraticCurveTo(-7.8, 0, -6, -9.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Shoulder trim stripes for strong figure-ground contrast
  ctx.strokeStyle = `rgba(${rimRgb}, 0.75)`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-2.5, -9);
  ctx.lineTo(2.5, -7.8);
  ctx.moveTo(-2.5, 9);
  ctx.lineTo(2.5, 7.8);
  ctx.stroke();

  // Hooded head / helmet
  ctx.fillStyle = '#0e1624';
  ctx.strokeStyle = hidden ? '#5eead4' : '#94a3b8';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(1.2, 0, 7.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Helmet specular highlight arc
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0.4, 0, 5.2, Math.PI * 0.75, Math.PI * 1.45);
  ctx.stroke();

  // Glowing tactical stealth visor
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.moveTo(5.6, -4.4);
  ctx.quadraticCurveTo(9.2, 0, 5.6, 4.4);
  ctx.quadraticCurveTo(6.9, 0, 5.6, -4.4);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(7.1, -1.6, 0.9, 0, Math.PI * 2);
  ctx.arc(7.1, 1.6, 0.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function renderGuardHearingRadii() {
  ctx.save();
  for (const guard of state.guards) {
    const flash = guard.hearingFlash;
    const isActive =
      guard.mode === 'alert' ||
      guard.mode === 'investigate' ||
      guard.mode === 'inspect';

    // Subtle dashed noise detection radius around each guard (flares on detection).
    ctx.strokeStyle =
      flash > 0.02
        ? `rgba(251, 146, 60, ${(0.18 + flash * 0.68).toFixed(3)})`
        : isActive
          ? 'rgba(251, 146, 60, 0.24)'
          : 'rgba(251, 191, 36, 0.13)';
    ctx.lineWidth = flash > 0.02 ? 1.6 : 1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(guard.x, guard.y, guard.hearingRadius, 0, Math.PI * 2);
    ctx.stroke();

    if (flash > 0.02) {
      ctx.fillStyle = `rgba(251, 146, 60, ${(flash * 0.08).toFixed(3)})`;
      ctx.fill();
    }

    // Dotted acoustic tether line from detected sound epicenter to guard.
    if (guard.heardFrom && guard.heardLineTimer > 0) {
      const alpha = Math.min(1, guard.heardLineTimer / 0.85) * 0.65;
      ctx.strokeStyle = `rgba(251, 146, 60, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(guard.heardFrom.x, guard.heardFrom.y);
      ctx.lineTo(guard.x, guard.y);
      ctx.stroke();
    }

    // Breadcrumb AI path when redirecting to a noise or returning to patrol.
    if (
      (guard.mode === 'alert' || guard.mode === 'investigate' || guard.mode === 'return') &&
      guard.investigatePath.length > 0
    ) {
      const isReturn = guard.mode === 'return';
      ctx.strokeStyle = isReturn
        ? 'rgba(148, 163, 184, 0.28)'
        : 'rgba(251, 146, 60, 0.34)';
      ctx.lineWidth = 1.3;
      ctx.setLineDash(isReturn ? [3, 6] : [5, 5]);
      ctx.beginPath();
      ctx.moveTo(guard.x, guard.y);
      for (const wp of guard.investigatePath) {
        ctx.lineTo(wp.x, wp.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      const goal = guard.investigatePath[guard.investigatePath.length - 1];
      ctx.fillStyle = isReturn
        ? 'rgba(148, 163, 184, 0.48)'
        : 'rgba(251, 146, 60, 0.65)';
      ctx.beginPath();
      ctx.arc(goal.x, goal.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.setLineDash([]);
  ctx.restore();
}

function renderDistractionNodes() {
  if (state.distractionNodes.length === 0) {
    return;
  }

  ctx.save();
  for (const node of state.distractionNodes) {
    const ready = node.cooldown <= 0;
    const color =
      node.type === 'bell'
        ? '#fde047'
        : node.type === 'steam'
          ? '#67e8f9'
          : '#c084fc';

    ctx.globalAlpha = ready ? 1 : 0.45;

    // Trigger zone ring
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(node.x, node.y, 18 + node.pulse * 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Fixture housing
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(node.x, node.y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crisp symbol per sound fixture type
    ctx.fillStyle = color;
    ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const sym = node.type === 'bell' ? '!' : node.type === 'steam' ? '~' : '♪';
    ctx.fillText(sym, node.x, node.y + 0.5);

    // Cooldown progress arc after activation
    if (!ready && node.cooldownDuration > 0) {
      const frac = 1 - node.cooldown / node.cooldownDuration;
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(node.x, node.y, 16, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function renderSteamClouds() {
  if (state.steamClouds.length === 0) {
    return;
  }
  ctx.save();
  for (const c of state.steamClouds) {
    const t = c.life / c.duration;
    const grow = Math.min(1, c.life / 0.4);
    const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1;
    const r = c.radius * (0.45 + grow * 0.55);

    const grad = ctx.createRadialGradient(c.x, c.y, 8, c.x, c.y, r);
    grad.addColorStop(0, `rgba(207, 250, 254, ${(0.52 * fade).toFixed(3)})`);
    grad.addColorStop(0.65, `rgba(103, 232, 249, ${(0.28 * fade).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(103, 232, 249, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function renderAmmoPickups() {
  if (state.ammoPickups.length === 0) {
    return;
  }
  const pulse = (Math.sin(state.elapsed * 3.8) + 1) / 2;
  ctx.save();
  for (const p of state.ammoPickups) {
    if (p.collected) continue;
    ctx.strokeStyle = `rgba(52, 211, 153, ${(0.42 + pulse * 0.4).toFixed(3)})`;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 12 + pulse * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#6ee7b7';
    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`+${p.amount}`, p.x, p.y + 13);
  }
  ctx.restore();
}

function renderTargets() {
  if (state.targets.length === 0) {
    return;
  }

  const pulse = (Math.sin(state.elapsed * 3.4) + 1) / 2;
  ctx.save();

  // Draw glowing conduit link line between paired timed switches.
  const pairSeen = new Set();
  for (const t of state.targets) {
    if (!t.pairGroup || pairSeen.has(t.pairGroup)) continue;
    pairSeen.add(t.pairGroup);
    const peers = state.targets.filter((p) => p.pairGroup === t.pairGroup);
    if (peers.length === 2) {
      const bothLocked = peers[0].locked && peers[1].locked;
      const anyHit = peers[0].hit || peers[1].hit;
      ctx.strokeStyle = bothLocked
        ? 'rgba(52, 211, 153, 0.55)'
        : anyHit
          ? 'rgba(251, 191, 36, 0.55)'
          : 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(peers[0].x, peers[0].y);
      ctx.lineTo(peers[1].x, peers[1].y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  for (const t of state.targets) {
    const colorRgb = t.locked
      ? '52, 211, 153'
      : t.hit
        ? '125, 211, 252'
        : '251, 191, 36';

    ctx.strokeStyle = `rgba(${colorRgb}, ${(t.hit ? 0.55 : 0.35 + pulse * 0.45).toFixed(3)})`;
    ctx.fillStyle = `rgba(${colorRgb}, ${(t.hit ? 0.16 : 0.08 + pulse * 0.08).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.radius + (t.hit ? 0 : pulse * 4), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Countdown ring for timed paired switches
    if (t.pairGroup && t.hit && !t.locked && t.timeLimit > 0) {
      const frac = Math.max(0, t.timer / t.timeLimit);
      ctx.strokeStyle = frac < 0.3 ? '#fb7185' : '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.radius + 6, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = `rgba(${colorRgb}, 0.78)`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.radius * 0.55, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = t.locked ? '#6ee7b7' : t.hit ? '#bae6fd' : '#fde68a';
    ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const centerText = t.locked
      ? '✓'
      : t.hit && t.timeLimit > 0
        ? `${t.timer.toFixed(1)}s`
        : t.hit
          ? '✓'
          : '◎';
    ctx.fillText(centerText, t.x, t.y + 0.5);
  }
  ctx.restore();
}

function renderBlockersAndGates() {
  ctx.save();

  // Moving armored blockers
  for (const b of state.blockers) {
    const isFast = b.tier === 'fast';
    const accent = isFast ? '#f87171' : '#38bdf8';

    // Contact shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.fillRect(b.x + 4, b.y + 5, b.rw, b.rh);

    // Metallic barrier body
    ctx.fillStyle = isFast ? '#2b1b22' : '#1b283a';
    ctx.fillRect(b.x, b.y, b.rw, b.rh);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.rw - 1, b.rh - 1);

    // Caution chevron stripes
    drawHazardStripes(
      ctx,
      b.x + 3,
      b.y + 4,
      b.rw - 6,
      b.rh - 8,
      isFast ? 'rgba(248, 113, 113, 0.35)' : 'rgba(56, 189, 248, 0.25)'
    );

    // Direction LED indicator pointing toward current motion
    const cx = b.x + b.rw / 2;
    const cy = b.y + b.rh / 2;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (b.axis === 'h') {
      const dir = b.vx >= 0 ? 1 : -1;
      ctx.moveTo(cx - dir * 4, cy - 6);
      ctx.lineTo(cx + dir * 4, cy);
      ctx.lineTo(cx - dir * 4, cy + 6);
    } else {
      const dir = b.vy >= 0 ? 1 : -1;
      ctx.moveTo(cx - 6, cy - dir * 4);
      ctx.lineTo(cx, cy + dir * 4);
      ctx.lineTo(cx + 6, cy - dir * 4);
    }
    ctx.stroke();
  }

  // Sliding security gates (unlock & retract smoothly when training target is hit)
  for (const g of state.gates) {
    if (g.openProgress >= 0.99) {
      continue;
    }
    const closedH = g.h * (1 - g.openProgress);
    const barColor = g.unlocked ? '#34d399' : '#f59e0b';

    ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
    ctx.fillRect(g.baseX + 3, g.baseY + 2, g.w, closedH);

    ctx.fillStyle = g.unlocked ? '#133229' : '#2e2414';
    ctx.fillRect(g.baseX, g.baseY, g.w, closedH);
    ctx.strokeStyle = barColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(g.baseX + 0.5, g.baseY + 0.5, g.w - 1, closedH - 1);

    if (closedH > 20) {
      ctx.fillStyle = barColor;
      ctx.beginPath();
      ctx.arc(g.baseX + g.w / 2, g.baseY + closedH / 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function renderCenterBanner() {
  if (state.bannerTimer <= 0 || !state.bannerText) {
    return;
  }
  const alpha = state.levelComplete
    ? 0.96
    : Math.min(1, state.bannerTimer / 0.5);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  const textW = ctx.measureText(state.bannerText).width;
  const padX = 18;
  const boxW = textW + padX * 2;
  const boxH = 30;
  const boxX = (GAME_CONFIG.width - boxW) / 2;
  const boxY = 48;

  ctx.fillStyle = 'rgba(11, 15, 23, 0.88)';
  ctx.strokeStyle = state.bannerColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = state.bannerColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.bannerText, GAME_CONFIG.width / 2, boxY + boxH / 2 + 0.5);
  ctx.restore();
}

function renderGuardCones() {
  ctx.save();
  for (const guard of state.guards) {
    const pts = guard.conePolygon;
    if (pts.length < 3) {
      continue;
    }

    const investigating =
      guard.mode === 'alert' ||
      guard.mode === 'investigate' ||
      guard.mode === 'inspect';
    const highAlert = state.sightExposure > 0.05;
    const grad = ctx.createRadialGradient(
      guard.x,
      guard.y,
      10,
      guard.x,
      guard.y,
      GUARD_CONFIG.coneRange
    );
    if (highAlert) {
      const rMix = Math.round(251 - state.sightExposure * 12);
      const gMix = Math.round(146 - state.sightExposure * 78);
      grad.addColorStop(0, `rgba(${rMix}, ${gMix}, 60, ${(0.28 + state.sightExposure * 0.22).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(220, 38, 38, ${(0.12 + state.sightExposure * 0.14).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
    } else if (investigating) {
      grad.addColorStop(0, 'rgba(251, 146, 60, 0.3)');
      grad.addColorStop(0.55, 'rgba(234, 88, 12, 0.14)');
      grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
    } else {
      grad.addColorStop(0, 'rgba(251, 191, 36, 0.24)');
      grad.addColorStop(0.55, 'rgba(245, 158, 11, 0.11)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    }

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle crisp beam edge lines
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[1].x, pts[1].y);
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    ctx.stroke();
  }
  ctx.restore();
}

function renderGuards() {
  for (const guard of state.guards) {
    const stride = guard.moving ? Math.sin(guard.walkPhase) : 0;
    const scanning = guard.mode === 'pause' && guard.pauseDuration > 0;
    const bob = guard.moving ? Math.abs(Math.sin(guard.walkPhase)) * 0.6 : 0;
    const ledOn = Math.sin(state.elapsed * 3.8 + guard.ledPhase) > 0.2;

    ctx.save();
    ctx.translate(guard.x, guard.y);

    // Subtle security patrol ring around feet
    ctx.save();
    ctx.strokeStyle = scanning ? 'rgba(248, 113, 113, 0.42)' : 'rgba(245, 158, 11, 0.28)';
    ctx.lineWidth = 1.25;
    if (scanning) {
      ctx.setLineDash([4, 4]);
    }
    ctx.beginPath();
    ctx.arc(0, 0, guard.radius + 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Ground contact shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
    ctx.beginPath();
    ctx.ellipse(2.5, 3.5, 13.5, 11.2, guard.angle, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(guard.angle);
    ctx.scale(1 + bob * 0.015, 1 - bob * 0.015);

    // Scanning chevron cue when paused and sweeping a doorway/room
    if (scanning) {
      const scanPulse = 0.35 + ((Math.sin(state.elapsed * 6) + 1) / 2) * 0.35;
      ctx.strokeStyle = `rgba(251, 191, 36, ${scanPulse.toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(20, -4.5);
      ctx.lineTo(24.5, 0);
      ctx.lineTo(20, 4.5);
      ctx.stroke();
    }

    // Armored boots stride
    const footSwing = stride * 5.2;
    ctx.fillStyle = '#0b101a';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(footSwing, -6, 4.6, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-footSwing, 6, 4.6, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Left arm swinging mildly
    const armSwing = -stride * 3.0;
    ctx.fillStyle = '#312329';
    ctx.beginPath();
    ctx.ellipse(3.5 + armSwing, -10.5, 4.8, 2.8, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(6.5 + armSwing * 0.7, -9.2, 2.4, 0, Math.PI * 2);
    ctx.fill();

    // Right arm holding tactical flashlight forward
    ctx.fillStyle = '#312329';
    ctx.beginPath();
    ctx.ellipse(5.5, 10.2, 5.2, 2.8, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(9.5, 8.6, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Flashlight barrel + glowing lens
    ctx.fillStyle = '#334155';
    ctx.fillRect(8.5, 6.8, 7.5, 3.6);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(15.2, 7.2, 1.8, 2.8);

    // Broad armored torso / security uniform
    ctx.fillStyle = '#2d232b';
    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-6.8, -10.5);
    ctx.quadraticCurveTo(0, -13, 6.2, -9.5);
    ctx.quadraticCurveTo(8.8, 0, 6.2, 9.5);
    ctx.quadraticCurveTo(0, 13, -6.8, 10.5);
    ctx.quadraticCurveTo(-8.4, 0, -6.8, -10.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crimson/amber security shoulder pauldrons
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.roundRect(-3.8, -11.6, 7.4, 4.2, 1.6);
    ctx.roundRect(-3.8, 7.4, 7.4, 4.2, 1.6);
    ctx.fill();

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-1.5, -11.2, 2.8, 1.6);
    ctx.fillRect(-1.5, 9.6, 2.8, 1.6);

    // Back radio unit + tiny blinking standby LED
    ctx.fillStyle = '#141721';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.roundRect(-11.5, -5.2, 5.2, 10.4, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ledOn ? '#ef4444' : '#450a0a';
    ctx.beginPath();
    ctx.arc(-8.9, -2.5, 1.25, 0, Math.PI * 2);
    ctx.fill();

    // Armored security cap + forward brim (distinct silhouette from player hood)
    ctx.fillStyle = '#1a161c';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(1.2, 0, 7.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Forward cap bill / visor brim
    ctx.fillStyle = '#090b10';
    ctx.beginPath();
    ctx.moveTo(5.6, -5.2);
    ctx.quadraticCurveTo(11.4, 0, 5.6, 5.2);
    ctx.quadraticCurveTo(7.4, 0, 5.6, -5.2);
    ctx.closePath();
    ctx.fill();

    // Subtle amber cap badge stripe
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(4.8, -1.6, 1.8, 3.2);

    ctx.restore();

    // Floating AI state badge above guard ('?' alert/investigate, countdown on inspect, '↩' return)
    if (
      guard.mode === 'alert' ||
      guard.mode === 'investigate' ||
      guard.mode === 'inspect' ||
      guard.mode === 'return'
    ) {
      const isReturn = guard.mode === 'return';
      const prof = guard.responseProfile || SOUND_RESPONSES.chime;
      const badgeStroke = isReturn ? '#94a3b8' : prof.badgeColor;
      const floatY = Math.sin(state.elapsed * (isReturn ? 3.5 : 6) + guard.ledPhase) * 1.8;
      const scale = 1 + guard.alertPulse * 0.35;
      ctx.save();
      ctx.translate(guard.x, guard.y - 24 + floatY);
      ctx.scale(scale, scale);

      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = badgeStroke;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 8.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Shrinking radial timer ring while inspecting a noise source
      const inspectTotal = guard.inspectDurationCurrent || GUARD_CONFIG.inspectDuration;
      if (guard.mode === 'inspect' && inspectTotal > 0) {
        const frac = Math.max(0, guard.inspectTimer / inspectTotal);
        ctx.strokeStyle = badgeStroke;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, 11.4, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = isReturn ? '#cbd5e1' : badgeStroke;
      ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isReturn ? '↩' : prof.badge, 0, 0.5);
      ctx.restore();
    }
  }
}

function renderContactFlashes() {
  if (state.contactFlashes.length === 0) {
    return;
  }
  ctx.save();
  for (const cf of state.contactFlashes) {
    const alpha = (1 - cf.life / cf.duration) * 0.85;
    ctx.strokeStyle = `rgba(${cf.colorRgb}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cf.x, cf.y, cf.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function renderHoverInspector() {
  if (!state.input.pointer.inside) {
    if (state.collisions.lastHitTimer > 0 && state.collisions.label) {
      return `${state.collisions.label}  |  Click / Hold E: Throw Decoy`;
    }
    return 'WASD: Move  |  Shift: Sneak  |  Click / Hold E: Aim & Throw';
  }

  const px = state.input.pointer.x;
  const py = state.input.pointer.y;
  for (const guard of state.guards) {
    if (Math.hypot(px - guard.x, py - guard.y) <= guard.radius + 6) {
      const modeLabel =
        guard.mode === 'alert'
          ? 'Alerted by Sound'
          : guard.mode === 'investigate'
            ? guard.investigateSource === 'footstep'
              ? 'Investigating Footstep'
              : 'Investigating Sound'
            : guard.mode === 'inspect'
              ? guard.investigateSource === 'bump'
                ? 'Player Bumped'
                : 'Inspecting Sound'
              : guard.mode === 'return'
                ? 'Returning to Patrol'
                : guard.mode === 'pause'
                  ? 'Scanning'
                  : 'Patrolling';
      const hearMeters = (guard.hearingRadius / GAME_CONFIG.tileSize).toFixed(1);
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(guard.x, guard.y, guard.hearingRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(guard.x, guard.y, guard.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return `Guard: ${guard.label} (${modeLabel} | Hear: ${hearMeters}m)`;
    }
  }

  const s = GAME_CONFIG.tileSize;
  const col = Math.floor(state.input.pointer.x / s);
  const row = Math.floor(state.input.pointer.y / s);

  if (col < 0 || col >= GAME_CONFIG.cols || row < 0 || row >= GAME_CONFIG.rows) {
    return '';
  }

  const spot = getHidingSpotAt(col, row);
  if (spot) {
    const px = tileRectToPx(spot);
    ctx.save();
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 2;
    ctx.fillStyle = 'rgba(45, 212, 191, 0.12)';
    ctx.fillRect(px.x, px.y, px.w, px.h);
    ctx.strokeRect(px.x + 1, px.y + 1, px.w - 2, px.h - 2);
    ctx.restore();
    return `Hide: ${spot.label}  [${col},${row}]`;
  }

  if (isWallTile(col, row)) {
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(col * s + 1, row * s + 1, s - 2, s - 2);
    ctx.restore();
    return `Wall (Solid Cover)  [${col},${row}]`;
  }

  const floor = getFloorAt(col, row);
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(col * s + 0.5, row * s + 0.5, s - 1, s - 1);
  ctx.restore();

  if (floor) {
    const floorMeta = FLOOR_TYPES[floor.type];
    return `${floor.zone} — ${floorMeta.label}  [${col},${row}]`;
  }
  return `Tile [${col},${row}]`;
}

function renderBezelHud(hoverText) {
  const { width, height } = GAME_CONFIG;

  ctx.save();
  ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textBaseline = 'middle';

  // Top outer wall bezel: stage title & compact environment legend
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(`${MAP.title}   [1-6: Stage  Q: Noise  R: Reset]`, 20, 15);

  const legend = [
    { label: 'WALL', color: '#253247' },
    { label: 'QUIET', color: '#2b3b5c' },
    { label: 'GRATE', color: '#92600e' },
    { label: 'HIDE', color: '#2dd4bf' },
    { label: 'GUARD', color: '#dc2626' },
  ];

  let lx = width - 20;
  ctx.textAlign = 'right';
  for (let i = legend.length - 1; i >= 0; i -= 1) {
    const item = legend[i];
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(item.label, lx, 15);
    const labelW = ctx.measureText(item.label).width;
    ctx.fillStyle = item.color;
    ctx.fillRect(lx - labelW - 14, 10, 10, 10);
    lx -= labelW + 30;
  }

  // Bottom outer wall bezel: controls/inspection + player status & FPS
  ctx.textAlign = 'left';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(hoverText, 20, height - 20);

  const p = state.player;
  let statusText = 'EXPOSED';
  let statusColor = '#94a3b8';
  if (p.hiddenSpot) {
    statusText = `HIDDEN (${p.hiddenSpot.label})`;
    statusColor = '#5eead4';
  } else if (p.floor && FLOOR_TYPES[p.floor.type].noise === 'high') {
    statusText = p.sneaking ? 'SNEAK (LOUD GRATE)' : 'LOUD (GRATE)';
    statusColor = '#fbbf24';
  } else if (p.sneaking) {
    statusText = 'SNEAK';
    statusColor = '#7dd3fc';
  } else if (p.floor && FLOOR_TYPES[p.floor.type].noise === 'low') {
    statusText = 'QUIET (CARPET)';
    statusColor = '#93c5fd';
  } else if (p.moving) {
    statusText = 'MOVING';
    statusColor = '#cbd5e1';
  }

  ctx.textAlign = 'right';
  const fpsLabel = `  |  ${state.fps} FPS`;
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(fpsLabel, width - 20, height - 20);
  const fpsW = ctx.measureText(fpsLabel).width;

  // Compact decoy charge pips beside FPS
  const maxCharges = getMaxDecoyCharges();
  const pipsRight = width - 20 - fpsW;
  const pipGap = 11;
  const pipsStartX = pipsRight - maxCharges * pipGap - 6;
  for (let i = 0; i < maxCharges; i += 1) {
    const cx = pipsStartX + i * pipGap + 4;
    const cy = height - 20;
    const filled = i < state.decoyAmmo.charges;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
    if (filled) {
      ctx.fillStyle = state.decoyAmmo.charges === 1 && MAP.noAutoRecharge ? '#fb7185' : '#fbbf24';
      ctx.fill();
    } else {
      ctx.strokeStyle = MAP.noAutoRecharge
        ? 'rgba(248, 113, 113, 0.45)'
        : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Subtle radial fill cue on the currently recharging pip
      if (!MAP.noAutoRecharge && i === state.decoyAmmo.charges && state.decoyAmmo.rechargeTimer > 0) {
        const frac = state.decoyAmmo.rechargeTimer / (MAP.decoyRechargeTime || DECOY_CONFIG.rechargeTime);
        ctx.strokeStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(cx, cy, 3.6, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  const st = getActiveNoiseStrength();
  const noRegenTag = MAP.noAutoRecharge ? ' [NO REGEN]' : '';
  const decoyPrefix = `  |  [Q] ${st.label}${st.cost > 1 ? `(${st.cost}x)` : ''}${noRegenTag} `;
  ctx.fillStyle = st.colorHex;
  ctx.fillText(decoyPrefix, pipsStartX - 2, height - 20);
  const decoyPrefixW = ctx.measureText(decoyPrefix).width;

  const sep = '  |  ';
  ctx.fillStyle = '#64748b';
  ctx.fillText(sep, pipsStartX - 2 - decoyPrefixW, height - 20);
  const sepW = ctx.measureText(sep).width;

  ctx.fillStyle = statusColor;
  ctx.fillText(statusText, pipsStartX - 2 - decoyPrefixW - sepW, height - 20);
  ctx.restore();
}

function renderNoiseEvents() {
  if (state.noiseEvents.length === 0) {
    return;
  }

  ctx.save();
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';

  for (const ev of state.noiseEvents) {
    const t = ev.life / ev.duration;
    const fade = 1 - t;
    const isBounce = ev.source === 'bounce';
    const colorRgb = isBounce
      ? '148, 163, 184'
      : ev.tier === 'high'
        ? '245, 158, 11'
        : ev.tier === 'low'
          ? '125, 211, 252'
          : '251, 191, 36';

    // Fading acoustic range boundary showing exact hearing footprint
    if (!isBounce) {
      ctx.strokeStyle = `rgba(${colorRgb}, ${(0.22 * fade).toFixed(3)})`;
      ctx.fillStyle = `rgba(${colorRgb}, ${(0.04 * fade).toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 7]);
      ctx.beginPath();
      ctx.arc(ev.x, ev.y, ev.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Landing epicenter ping crosshair
    const arm = 7 + t * 5;
    ctx.strokeStyle = `rgba(${colorRgb}, ${(0.7 * fade).toFixed(3)})`;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(ev.x - arm, ev.y);
    ctx.lineTo(ev.x - 3, ev.y);
    ctx.moveTo(ev.x + 3, ev.y);
    ctx.lineTo(ev.x + arm, ev.y);
    ctx.moveTo(ev.x, ev.y - arm);
    ctx.lineTo(ev.x, ev.y - 3);
    ctx.moveTo(ev.x, ev.y + 3);
    ctx.lineTo(ev.x, ev.y + arm);
    ctx.stroke();

    // Brief rising acoustic cue above the landing point
    ctx.fillStyle = `rgba(${colorRgb}, ${(0.92 * fade).toFixed(3)})`;
    ctx.fillText(ev.label, ev.x, ev.y - 12 - t * 18);
  }
  ctx.restore();
}

function render() {
  // Blit cached static environment 1:1 in backing pixels for crispness and speed.
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(staticCanvas, 0, 0);
  ctx.restore();

  renderDynamicDetails();
  renderTargets();
  renderDistractionNodes();
  renderAmmoPickups();
  renderNoiseEvents();
  renderFootstepRipples();
  renderGuardHearingRadii();
  renderDecoyAimPreview();
  renderGuardCones();
  renderBlockersAndGates();
  renderSteamClouds();
  renderDecoys();
  renderGuards();
  renderPlayer();
  renderContactFlashes();
  renderCenterBanner();
  const hoverText = renderHoverInspector();
  renderBezelHud(hoverText);
}

function gameLoop(timestamp) {
  if (!state.running) {
    return;
  }

  if (state.lastTimestamp === 0) {
    state.lastTimestamp = timestamp;
  }

  const rawDelta = (timestamp - state.lastTimestamp) / 1000;
  const dt = Math.min(Math.max(rawDelta, 0), GAME_CONFIG.maxDelta);
  state.lastTimestamp = timestamp;

  update(dt);
  render();

  window.requestAnimationFrame(gameLoop);
}

function init() {
  loadLevel(0);
  resizeCanvas();
  bindEvents();
  state.running = true;
  render();
  window.requestAnimationFrame(gameLoop);
}

init();
