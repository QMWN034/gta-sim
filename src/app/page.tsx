'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  axisOfVector,
  clampToCorridors,
  getDirectionSignal,
  loadBakedMap,
  type BakedBuilding,
  type RoadCorridor,
} from '@/sim/mapLoader';
import {
  isSafeSidewalkPoint,
  sanitizeRoadNetwork,
  type IntersectionNode,
} from '@/sim/roadNetwork';
import {
  buildCityMeshes,
  type CrowdTrafficRig,
  type HeroParkingSpot,
} from '@/scene/cityBuilder';
import { buildTorontoDistrict, lakeOntarioShoreZ } from '@/scene/torontoDistrict';
import { buildGtaHubs, type GtaHubsScene } from '@/scene/gtaHubsBuilder';
import { GTA_HUB_DESTINATIONS, type GtaHubDestination } from '@/sim/gtaHighways';
import { buildTrafficCrowd, type TrafficCrowdSystem } from '@/scene/trafficCrowd';
import { buildStoreInterior, INTERIOR_ORIGIN_Y } from '@/scene/storeInterior';
import { createSkyAtmosphere, getSunDirection } from '@/scene/skyAtmosphere';
import { loadAssetPack, type LoadedAssetPack } from '@/scene/realAssets';
import {
  buildDetailedVehicle,
  buildGoTrain,
  buildTtcBus,
  buildTtcStreetcar,
  type VehicleRig,
} from '@/scene/vehiclesMesh';
import { buildArticulatedHuman, type ArticulatedHuman, type CombatMove } from '@/scene/characterMesh';
import {
  PERSONAL_CAR_IDS,
  PLAYER_VEHICLES,
  VEHICLE_ORDER,
  type VehicleId,
} from '@/sim/vehicles';
import {
  TORONTO_STOREFRONTS,
  pickGigForStore,
  type ActiveGig,
  type StoreItem,
  type TorontoStorefront,
} from '@/sim/storefronts';
import {
  SimControlsHud,
  type ApproachingSignalInfo,
  type TimeOfDay,
} from '@/components/SimControlsHud';
import { CityPhone, type PersonalCarInfo } from '@/components/CityPhone';
import { LoadingScreen } from '@/components/LoadingScreen';
import {
  DEFAULT_ACCIDENT_SETTINGS,
  PED_ACCIDENT_STORY,
  type AccidentSettings,
  type PedStoryNode,
  type StoryChoice,
} from '@/sim/accidentStory';
import {
  createTorontoNpcProfile,
  playCarHorn,
  playTorontoSfx,
  type DialogueOption,
  type TorontoNpcProfile,
} from '@/sim/torontoSocial';

const CAMERA_MODES = ['CHASE', 'HOOD', 'ORBIT'] as const;

interface PedActor {
  id: number;
  human: ArticulatedHuman;
  corridor: RoadCorridor;
  t: number;
  dir: 1 | -1;
  side: 1 | -1;
  edgeOffset: number;
  x: number;
  z: number;
  y: number;
  yaw: number;
  walkSpeed: number;
  profile: TorontoNpcProfile;
  hostile: boolean;
  cooldown: number;
  spokenRecently: number;
  startleTimer: number;
}

interface TrafficActor {
  rig: VehicleRig;
  corridor: RoadCorridor;
  t: number;
  dir: 1 | -1;
  speed: number;
  maxSpeed: number;
  laneOff: number;
  isHighway: boolean;
}

interface TtcActor {
  rig: VehicleRig;
  routeName: string;
  kind: 'streetcar' | 'bus';
  corridor: RoadCorridor;
  t: number;
  dir: 1 | -1;
  speed: number;
  maxSpeed: number;
  stopTimer: number;
  distSinceStop: number;
}

interface PersonalCarActor {
  id: VehicleId;
  lotName: string;
  rig: VehicleRig;
  halo: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  yaw: number;
  color: string;
}

interface GoTrainActor {
  rig: VehicleRig;
  x: number;
  z: number;
  dir: 1 | -1;
  speed: number;
  stopTimer: number;
  stoppedAtUnion: boolean;
}

function filterBuildingsClearOfHighways(buildings: BakedBuilding[], corridors: RoadCorridor[]) {
  const hw = corridors.filter((c) => c.isElevated || c.isRamp);
  return buildings.filter((b) => {
    const fp = b.footprint || b.pts;
    if (!fp || fp.length < 3) return false;
    let cx = 0;
    let cz = 0;
    for (const [x, z] of fp) {
      cx += x;
      cz += z;
    }
    cx /= fp.length;
    cz /= fp.length;

    const samples: [number, number][] = [[cx, cz], ...fp];
    for (const [sx, sz] of samples) {
      for (let i = 0; i < hw.length; i++) {
        const seg = hw[i];
        const vx = seg.bx - seg.ax;
        const vz = seg.bz - seg.az;
        const lenSq = vx * vx + vz * vz || 1e-6;
        const u = Math.max(0, Math.min(1, ((sx - seg.ax) * vx + (sz - seg.az) * vz) / lenSq));
        const d = Math.hypot(sx - (seg.ax + vx * u), sz - (seg.az + vz * u));
        if (d < seg.halfW + 7.5) return false;
      }
    }
    return true;
  });
}

// Pre-allocated scratch vectors (zero GC per frame)
const _camTarget = new THREE.Vector3();
const _camLook = new THREE.Vector3();

export default function Home() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  const [vehicleId, setVehicleId] = useState<VehicleId>('bmw');
  const [paintColor, setPaintColor] = useState<string>(PLAYER_VEHICLES.bmw.accentColor);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('sunset');
  const [camIdx, setCamIdx] = useState(0);
  const [showMinimap, setShowMinimap] = useState(true);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [onShift, setOnShift] = useState(false);
  const [deliveriesDone, setDeliveriesDone] = useState(0);
  const [nearbyPersonalCar, setNearbyPersonalCar] = useState<{ id: VehicleId; label: string } | null>(null);
  const [personalCarsState, setPersonalCarsState] = useState<PersonalCarInfo[]>([]);

  const [mode, setMode] = useState<'driving' | 'foot' | 'ttc'>('driving');
  const [life, setLife] = useState(100);
  const [respect, setRespect] = useState(50);
  const [cash, setCash] = useState(250);
  const [demerits, setDemerits] = useState(0);
  const [impoundSec, setImpoundSec] = useState(0);
  const [streak, setStreak] = useState(0);

  const [activeNpc, setActiveNpc] = useState<TorontoNpcProfile | null>(null);
  const [openStore, setOpenStore] = useState<TorontoStorefront | null>(null);
  const [nearbyStore, setNearbyStore] = useState<TorontoStorefront | null>(null);
  const [activeGig, setActiveGig] = useState<ActiveGig | null>(null);
  const [gigDistM, setGigDistM] = useState<number | null>(null);
  const [waypoint, setWaypoint] = useState<{ x: number; z: number; label: string } | null>(null);
  const [subtitle, setSubtitle] = useState<{ speaker: string; text: string } | null>(null);
  const [toast, setToast] = useState<{
    title: string;
    detail?: string;
    tone: 'neutral' | 'warn' | 'good';
  } | null>(null);
  const [trafficDensity, setTrafficDensity] = useState<number>(0.6);
  const [minimapMode, setMinimapMode] = useState<'city' | 'gta'>('city');
  const [contextLost, setContextLost] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [mapReady, setMapReady] = useState(false);
  const [showRulesDrawer, setShowRulesDrawer] = useState(false);
  const [accidentSettings, setAccidentSettings] = useState<AccidentSettings>(DEFAULT_ACCIDENT_SETTINGS);
  const [policeActive, setPoliceActive] = useState(false);
  const [policeTimer, setPoliceTimer] = useState(0);
  const [policeDist, setPoliceDist] = useState<number | null>(null);
  const [pedStory, setPedStory] = useState<PedStoryNode | null>(null);

  const [hud, setHud] = useState<{
    speedKmh: number;
    speedLimit: number;
    streetName: string;
    gear: string;
    approachingSignal: ApproachingSignalInfo | null;
  }>({
    speedKmh: 0,
    speedLimit: 50,
    streetName: 'Bremner Boulevard',
    gear: 'P',
    approachingSignal: null,
  });

  const vehicleRef = useRef<VehicleId>(vehicleId);
  const paintRef = useRef<string>(paintColor);
  const timeRef = useRef<TimeOfDay>(timeOfDay);
  const camIdxRef = useRef<number>(camIdx);
  const modeRef = useRef<'driving' | 'foot' | 'ttc'>(mode);
  const activeNpcRef = useRef<TorontoNpcProfile | null>(activeNpc);
  const openStoreRef = useRef<TorontoStorefront | null>(openStore);
  const nearbyStoreRef = useRef<TorontoStorefront | null>(nearbyStore);
  const activeGigRef = useRef<ActiveGig | null>(activeGig);
  const waypointRef = useRef<{ x: number; z: number; label: string } | null>(waypoint);
  const boostTimerRef = useRef<number>(0);
  const gigSeedRef = useRef<number>(1);
  const impoundRef = useRef<number>(impoundSec);
  const trafficDensityRef = useRef<number>(trafficDensity);
  const clearGraceRef = useRef<number>(0);
  const minimapVisibleRef = useRef<boolean>(showMinimap);
  const loadingRef = useRef<boolean>(isLoading);
  const accidentSettingsRef = useRef<AccidentSettings>(accidentSettings);
  const policeActiveRef = useRef<boolean>(policeActive);
  const pedStoryRef = useRef<PedStoryNode | null>(pedStory);
  const startPoliceChaseRef = useRef<() => void>(() => {});
  const clearPoliceChaseRef = useRef<() => void>(() => {});
  const phoneOpenRef = useRef<boolean>(phoneOpen);
  const onShiftRef = useRef<boolean>(onShift);
  const nearbyPersonalCarRef = useRef<{ id: VehicleId; label: string } | null>(nearbyPersonalCar);
  const repaintPersonalCarRef = useRef<(id: VehicleId, hex: string) => void>(() => {});
  const setTrafficDensityFnRef = useRef<(level: number) => void>(() => {});
  const autoAssignTimerRef = useRef<number>(0);
  const assignDeliveryRef = useRef<() => void>(() => {});
  const boardPersonalCarRef = useRef<() => void>(() => {});
  const minimapModeRef = useRef<'city' | 'gta'>(minimapMode);
  const teleportHubRef = useRef<(hub: GtaHubDestination) => void>(() => {});
  const toastTimerRef = useRef<number>(0);
  const subtitleTimerRef = useRef<number>(0);
  const actionQueueRef = useRef<
    Array<'jab' | 'hook' | 'kick' | 'choose1' | 'choose2' | 'choose3' | 'toggleFoot' | 'talk' | 'horn'>
  >([]);

  useEffect(() => {
    vehicleRef.current = vehicleId;
  }, [vehicleId]);
  useEffect(() => {
    minimapModeRef.current = minimapMode;
  }, [minimapMode]);
  useEffect(() => {
    paintRef.current = paintColor;
  }, [paintColor]);
  useEffect(() => {
    timeRef.current = timeOfDay;
  }, [timeOfDay]);
  useEffect(() => {
    camIdxRef.current = camIdx;
  }, [camIdx]);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    activeNpcRef.current = activeNpc;
  }, [activeNpc]);
  useEffect(() => {
    openStoreRef.current = openStore;
  }, [openStore]);
  useEffect(() => {
    nearbyStoreRef.current = nearbyStore;
  }, [nearbyStore]);
  useEffect(() => {
    activeGigRef.current = activeGig;
  }, [activeGig]);
  useEffect(() => {
    waypointRef.current = waypoint;
  }, [waypoint]);
  useEffect(() => {
    impoundRef.current = impoundSec;
  }, [impoundSec]);
  useEffect(() => {
    trafficDensityRef.current = trafficDensity;
    setTrafficDensityFnRef.current(trafficDensity);
  }, [trafficDensity]);
  useEffect(() => {
    minimapVisibleRef.current = showMinimap;
  }, [showMinimap]);
  useEffect(() => {
    loadingRef.current = isLoading;
  }, [isLoading]);
  useEffect(() => {
    accidentSettingsRef.current = accidentSettings;
  }, [accidentSettings]);
  useEffect(() => {
    policeActiveRef.current = policeActive;
  }, [policeActive]);
  useEffect(() => {
    pedStoryRef.current = pedStory;
  }, [pedStory]);
  useEffect(() => {
    phoneOpenRef.current = phoneOpen;
  }, [phoneOpen]);
  useEffect(() => {
    onShiftRef.current = onShift;
  }, [onShift]);
  useEffect(() => {
    nearbyPersonalCarRef.current = nearbyPersonalCar;
  }, [nearbyPersonalCar]);

  const showToast = useCallback(
    (title: string, detail: string | undefined, tone: 'neutral' | 'warn' | 'good' = 'neutral') => {
      setToast({ title, detail, tone });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
    },
    []
  );

  const showSubtitle = useCallback((speaker: string, text: string) => {
    setSubtitle({ speaker, text });
    if (subtitleTimerRef.current) window.clearTimeout(subtitleTimerRef.current);
    subtitleTimerRef.current = window.setTimeout(() => setSubtitle(null), 5500);
  }, []);

  const addDemerits = useCallback(
    (delta: number, reason: string) => {
      if (delta === 0) return;
      setDemerits((prev) => {
        const next = Math.max(0, Math.min(15, prev + delta));
        if (next >= 15 && impoundRef.current <= 0) {
          setImpoundSec(10);
          impoundRef.current = 10;
          setStreak(0);
          showToast('VEHICLE IMPOUNDED', '10s hold · Browse Phone [P] or chat with locals', 'warn');
          return 0;
        }
        if (delta > 0) {
          setStreak(0);
          showToast(`${reason.toUpperCase()} · +${delta} PTS`, `${next}/15 demerit points`, 'warn');
        }
        return next;
      });
    },
    [showToast]
  );

  const applyChoice = useCallback(
    (opt: DialogueOption) => {
      setLife((prev) => Math.max(0, Math.min(100, prev + opt.lifeDelta)));
      setRespect((prev) => Math.max(0, Math.min(100, prev + opt.respectDelta)));
      if (opt.demeritDelta !== 0) addDemerits(opt.demeritDelta, 'Street Altercation');
      const speaker = activeNpcRef.current?.name ?? 'Torontoman';
      showSubtitle(speaker, opt.reply);
    },
    [addDemerits, showSubtitle]
  );

  const buyStoreItem = useCallback(
    (item: StoreItem) => {
      if (cash < item.price) {
        showToast('NOT ENOUGH CAD', `Need $${item.price} — complete a delivery gig`, 'warn');
        return;
      }
      setCash((prev) => prev - item.price);
      if (item.lifeDelta) {
        setLife((prev) => Math.max(0, Math.min(100, prev + item.lifeDelta!)));
      }
      if (item.respectDelta) {
        setRespect((prev) => Math.max(0, Math.min(100, prev + item.respectDelta!)));
      }
      if (item.demeritDelta) {
        addDemerits(item.demeritDelta, item.name);
      }
      if (item.boostSec) {
        boostTimerRef.current = Math.max(boostTimerRef.current, item.boostSec);
      }
      showToast(`BOUGHT ${item.name.toUpperCase()}`, `-$${item.price} CAD${item.boostSec ? ` · ${item.boostSec}s boost` : ''}`, 'good');
    },
    [addDemerits, cash, showToast]
  );

  const acceptGig = useCallback(
    (store: TorontoStorefront) => {
      const gig = pickGigForStore(store, gigSeedRef.current++);
      if (!gig) return;
      setOnShift(true);
      onShiftRef.current = true;
      setActiveGig(gig);
      activeGigRef.current = gig;
      setWaypoint(null);
      setOpenStore(null);
      showToast(`SHIFT ORDER · +$${gig.payout}`, `Follow gold beacon to ${gig.targetName}`, 'good');
    },
    [showToast]
  );

  const assignRandomDelivery = useCallback(() => {
    const gigStores = TORONTO_STOREFRONTS.filter((s) => s.gigLabel && s.gigPayout);
    if (gigStores.length === 0) return;
    const store = gigStores[gigSeedRef.current % gigStores.length];
    const gig = pickGigForStore(store, gigSeedRef.current++);
    if (!gig) return;
    setActiveGig(gig);
    activeGigRef.current = gig;
    setWaypoint(null);
    showToast(`NEW DELIVERY · +$${gig.payout}`, `Drop off at ${gig.targetName}`, 'good');
  }, [showToast]);

  const toggleShift = useCallback(() => {
    setOnShift((prev) => {
      const next = !prev;
      onShiftRef.current = next;
      if (next) {
        if (!activeGigRef.current) assignRandomDelivery();
        showToast('SHIFT STARTED', 'Deliver orders across downtown for CAD', 'good');
      } else {
        if (autoAssignTimerRef.current) {
          window.clearTimeout(autoAssignTimerRef.current);
          autoAssignTimerRef.current = 0;
        }
        setActiveGig(null);
        activeGigRef.current = null;
        setGigDistM(null);
        showToast('CLOCKED OUT', 'Delivery shift paused — enjoy free roam', 'neutral');
      }
      return next;
    });
  }, [assignRandomDelivery, showToast]);

  useEffect(() => {
    assignDeliveryRef.current = assignRandomDelivery;
  }, [assignRandomDelivery]);

  const handleStoryChoice = useCallback(
    (choice: StoryChoice) => {
      if (choice.lifeDelta) {
        setLife((prev) => Math.max(0, Math.min(100, prev + choice.lifeDelta)));
      }
      if (choice.respectDelta) {
        setRespect((prev) => Math.max(0, Math.min(100, prev + choice.respectDelta)));
      }
      if (choice.cashDelta) {
        setCash((prev) => Math.max(0, prev + choice.cashDelta));
      }
      if (choice.demeritDelta) {
        addDemerits(choice.demeritDelta, 'Pedestrian Incident');
      }
      showSubtitle('Accident Scene', choice.outcomeText);
      if (choice.triggersPolice && accidentSettingsRef.current.policeEnabled) {
        startPoliceChaseRef.current();
      }
      if (choice.advancesTo && PED_ACCIDENT_STORY[choice.advancesTo]) {
        setPedStory(PED_ACCIDENT_STORY[choice.advancesTo]);
      } else {
        setPedStory(null);
      }
    },
    [addDemerits, showSubtitle]
  );

  const applyChoiceRef = useRef(applyChoice);
  const handleStoryChoiceRef = useRef(handleStoryChoice);
  const addDemeritsRef = useRef(addDemerits);
  const showToastRef = useRef(showToast);
  const showSubtitleRef = useRef(showSubtitle);

  useEffect(() => {
    applyChoiceRef.current = applyChoice;
    handleStoryChoiceRef.current = handleStoryChoice;
    addDemeritsRef.current = addDemerits;
    showToastRef.current = showToast;
    showSubtitleRef.current = showSubtitle;
  }, [applyChoice, handleStoryChoice, addDemerits, showToast, showSubtitle]);

  // Impound countdown timer
  useEffect(() => {
    if (impoundSec <= 0) return;
    const id = window.setInterval(() => {
      setImpoundSec((prev) => {
        const next = Math.max(0, prev - 1);
        impoundRef.current = next;
        if (next === 0) {
          showToast('CAR RELEASED', 'Press F near your vehicle to drive', 'good');
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [impoundSec, showToast]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;

    // Detect software WebGL strictly for rendering cost (identical scene content!)
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#b87660');
    scene.fog = new THREE.FogExp2('#b87660', 0.00062);

    const camera = new THREE.PerspectiveCamera(
      62,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.75,
      9800
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Zero-dependency procedural environment map for realistic car & skyscraper reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // 3-point warm/cool outdoor lighting rig + procedural gradient sky dome
    const sky = createSkyAtmosphere(timeRef.current);
    scene.add(sky.dome);

    const hemi = new THREE.HemisphereLight('#d9907d', '#2e3342', 0.85);
    const sun = new THREE.DirectionalLight('#ffb578', 1.85);
    sun.position.set(-180, 120, 120);
    sun.castShadow = !isSoftwareGl;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 450;
    const shD = 120;
    sun.shadow.camera.left = -shD;
    sun.shadow.camera.right = shD;
    sun.shadow.camera.top = shD;
    sun.shadow.camera.bottom = -shD;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    scene.add(sun.target);

    const rim = new THREE.DirectionalLight('#7aa2d8', 0.55);
    rim.position.set(120, 90, -140);
    scene.add(hemi, sun, rim);

    let lastTod: TimeOfDay = timeRef.current;
    sky.applyTimeOfDay(lastTod, scene, renderer, sun, hemi, rim);

    const district = buildTorontoDistrict();
    scene.add(district.group);

    // Enterable single-context 3D storefront interior room (lives cleanly at y = -180)
    const storeInterior = buildStoreInterior();
    scene.add(storeInterior.group);

    const interiorHuman = buildArticulatedHuman({
      jacketColor: '#1d4ed8',
      pantsColor: '#18181b',
      hatColor: '#0f172a',
      isPlayer: true,
    });
    interiorHuman.root.position.set(0, INTERIOR_ORIGIN_Y, 2.8);
    interiorHuman.root.visible = false;
    scene.add(interiorHuman.root);
    let insideStoreId: string | null = null;
    let inX = 0;
    let inZ = 2.8;
    let inYaw = Math.PI;

    const carAnchor = new THREE.Group();
    scene.add(carAnchor);

    let currentVehicleId: VehicleId = vehicleRef.current;
    let currentPaint: string = paintRef.current;
    let carRig = buildDetailedVehicle(PLAYER_VEHICLES[currentVehicleId], false, currentPaint);
    carAnchor.add(carRig.root);

    const playerHuman = buildArticulatedHuman({
      jacketColor: '#1d4ed8',
      pantsColor: '#18181b',
      hatColor: '#0f172a',
      isPlayer: true,
    });
    playerHuman.root.visible = false;
    scene.add(playerHuman.root);

    let corridors: RoadCorridor[] = [];
    let groundCorridors: RoadCorridor[] = [];
    let intersections: IntersectionNode[] = [];
    let heroParkingSpots: HeroParkingSpot[] = [];
    let cityDispose: (() => void) | null = null;
    const corridorById = new Map<number, RoadCorridor>();
    let facadeMats: THREE.MeshStandardMaterial[] = [];
    let crowdRig: CrowdTrafficRig | null = null;
    let trafficCrowd: TrafficCrowdSystem | null = null;
    let gtaHubs: GtaHubsScene | null = null;
    let assetPack: LoadedAssetPack | null = null;

    // Shared glowing gold halo marking Interactive NPCs vs. plain Ambient NPC Bots
    const npcHaloGeo = new THREE.RingGeometry(0.28, 0.4, 16).rotateX(-Math.PI / 2);
    const npcHaloMat = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });

    // Shared glowing gold halo hovering above the player's 4 personal cars in parking lots!
    const carHaloGeo = new THREE.TorusGeometry(1.05, 0.11, 10, 28).rotateX(Math.PI / 2);
    const carHaloMat = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.92,
    });
    const personalCars: PersonalCarActor[] = [];

    const syncPersonalCarsState = () => {
      setPersonalCarsState(
        personalCars.map((pc) => ({
          id: pc.id,
          lotName: pc.lotName,
          x: pc.x,
          z: pc.z,
          color: pc.color,
          isCurrent: modeRef.current === 'driving' && currentVehicleId === pc.id,
        }))
      );
    };

    const parkCurrentCar = () => {
      const parked = personalCars.find((pc) => pc.id === currentVehicleId);
      if (parked) {
        parked.x = carX;
        parked.y = carY;
        parked.z = carZ;
        parked.yaw = carYaw;
        parked.rig.root.position.set(carX, carY, carZ);
        parked.rig.root.rotation.y = carYaw;
        parked.rig.root.visible = true;
      }
      carAnchor.visible = false;
    };

    // Toronto Police Pursuit Cruiser with flashing red/blue lightbar
    const policeCruiser = buildDetailedVehicle(PLAYER_VEHICLES.bmw, false, '#0f172a');
    policeCruiser.root.visible = false;
    const barBase = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.14, 0.3),
      new THREE.MeshBasicMaterial({ color: '#111827' })
    );
    barBase.position.set(0, 1.56, 0.08);
    const redLightMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const blueLightMat = new THREE.MeshBasicMaterial({ color: '#3b82f6' });
    const redBulb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.24), redLightMat);
    redBulb.position.set(-0.34, 1.62, 0.08);
    const blueBulb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.24), blueLightMat);
    blueBulb.position.set(0.34, 1.62, 0.08);
    policeCruiser.root.add(barBase, redBulb, blueBulb);
    scene.add(policeCruiser.root);

    let policeX = 0;
    let policeY = 0.62;
    let policeZ = 0;
    let policeYaw = 0;
    let policeTimeLeft = 0;
    let policeElapsed = 0;
    let hitCooldown = 0;
    let pedHitCooldown = 0;

    const peds: PedActor[] = [];
    const traffic: TrafficActor[] = [];
    const ttcActors: TtcActor[] = [];
    const goTrains: GoTrainActor[] = [];
    let boardedTtc: TtcActor | null = null;

    // 3D GPS Waypoint / Gig Beacon
    const beaconGroup = new THREE.Group();
    beaconGroup.visible = false;
    const beaconBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 2.2, 68, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#e5a00d',
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beaconBeam.position.y = 34;
    const beaconRing = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 5.5, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      })
    );
    beaconRing.position.y = 0.72;
    beaconGroup.add(beaconBeam, beaconRing);
    scene.add(beaconGroup);

    // Two full-length GO Transit Lakeshore trains running cleanly on raised viaduct (y=6.5)
    const goEast = buildGoTrain('GO LAKESHORE E');
    goEast.root.position.set(-120, 6.5, 81.5);
    goEast.root.rotation.y = Math.PI / 2;
    scene.add(goEast.root);
    goTrains.push({ rig: goEast, x: -120, z: 81.5, dir: 1, speed: 22, stopTimer: 0, stoppedAtUnion: false });

    const goWest = buildGoTrain('GO LAKESHORE W');
    goWest.root.position.set(320, 6.5, 74.5);
    goWest.root.rotation.y = -Math.PI / 2;
    scene.add(goWest.root);
    goTrains.push({ rig: goWest, x: 320, z: 74.5, dir: -1, speed: 22, stopTimer: 0, stoppedAtUnion: false });

    let carX = -17;
    let carZ = 158;
    let carY = 0.66;
    let carYaw = Math.PI * 0.35;
    let carPitch = 0;
    let speed = 0;
    let steerAngle = 0;

    let footX = carX;
    let footZ = carZ;
    let footY = 0.62;
    let footYaw = carYaw;
    let footVy = 0;

    const insideIntersectionSet = new Set<number>();
    const lastPenaltyByNode = new Map<number, number>();
    let cleanStreakCount = 0;

    const clearPoliceChase = () => {
      policeActiveRef.current = false;
      policeTimeLeft = 0;
      policeElapsed = 0;
      policeCruiser.root.visible = false;
      setPoliceActive(false);
      setPoliceTimer(0);
      setPoliceDist(null);
    };

    const startPoliceChase = () => {
      if (!accidentSettingsRef.current.policeEnabled) return;
      const baseX = modeRef.current === 'foot' ? footX : carX;
      const baseZ = modeRef.current === 'foot' ? footZ : carZ;
      const baseY = modeRef.current === 'foot' ? footY : carY;
      const baseYaw = modeRef.current === 'foot' ? footYaw : carYaw;
      policeX = baseX - Math.sin(baseYaw) * 56;
      policeZ = baseZ - Math.cos(baseYaw) * 56;
      policeY = baseY;
      policeYaw = baseYaw;
      policeTimeLeft = 22;
      policeElapsed = 0;
      policeActiveRef.current = true;
      policeCruiser.root.visible = true;
      policeCruiser.root.position.set(policeX, policeY, policeZ);
      policeCruiser.root.rotation.y = policeYaw;
      setPoliceActive(true);
      setPoliceTimer(22);
      setPoliceDist(56);
      showToastRef.current(
        'TORONTO POLICE DISPATCHED',
        `Escape within 22s or face -$${accidentSettingsRef.current.escapeFineCad} & +${accidentSettingsRef.current.escapeDemerits} pts`,
        'warn'
      );
    };

    startPoliceChaseRef.current = startPoliceChase;
    clearPoliceChaseRef.current = clearPoliceChase;

    teleportHubRef.current = (hub: GtaHubDestination) => {
      setOpenStore(null);
      openStoreRef.current = null;
      setActiveNpc(null);
      clearPoliceChase();
      clearGraceRef.current = 3.0;
      carX = hub.x;
      carY = hub.y;
      carZ = hub.z;
      carYaw = hub.yaw;
      carPitch = 0;
      speed = 0;
      footX = hub.x;
      footY = hub.y;
      footZ = hub.z;
      footYaw = hub.yaw;
      carAnchor.position.set(carX, carY, carZ);
      carAnchor.rotation.set(0, carYaw, 0);
      carAnchor.visible = true;
      playerHuman.root.visible = false;
      boardedTtc = null;
      modeRef.current = 'driving';
      setMode('driving');
      const pc = personalCars.find((c) => c.id === currentVehicleId);
      if (pc) pc.rig.root.visible = false;
      showToastRef.current(hub.label.toUpperCase(), `${hub.subtitle} (${hub.distanceLabel})`, 'good');
    };

    loadBakedMap('/maps/downtown-core.json')
      .then((data) => {
        if (disposed) return;
        const clean = sanitizeRoadNetwork(data.roads);
        corridors = clean.corridors;
        groundCorridors = clean.groundCorridors;
        intersections = clean.intersections;
        corridorById.clear();
        for (const c of corridors) corridorById.set(c.id, c);
        setMapReady(true);

        const safeBuildings = filterBuildingsClearOfHighways(data.buildings ?? [], clean.corridors);
        const city = buildCityMeshes({
          roads: clean.roads,
          corridors: clean.corridors,
          walls: clean.walls,
          turnFillets: clean.turnFillets,
          intersections: clean.intersections,
          boundaryLocks: clean.boundaryLocks,
          potholes: clean.potholes,
          constructionZones: clean.constructionZones,
          rampRibbons: clean.rampRibbons,
          piers: clean.piers,
          highwaySigns: clean.highwaySigns,
          gardinerLights: clean.gardinerLights,
          ttcRoutes: clean.ttcRoutes,
          buildings: safeBuildings,
          maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
        });
        facadeMats = city.facadeMats;
        crowdRig = city.crowdRig;
        heroParkingSpots = city.heroParkingSpots ?? [];
        cityDispose = city.dispose;
        scene.add(city.group);

        // Life-sized 1:1 GTA highway ring + Sherway Gardens, Pearson Airport YYZ & Square One hubs!
        gtaHubs = buildGtaHubs(clean.gtaNetwork);
        scene.add(gtaHubs.group);

        // Spawn the player's 4 personal cars (BMW, Honda, Toyota, Volvo) with glowing gold halos in downtown lots!
        for (let i = 0; i < PERSONAL_CAR_IDS.length; i++) {
          const vid = PERSONAL_CAR_IDS[i];
          const spec = PLAYER_VEHICLES[vid];
          const spot = heroParkingSpots[i] ?? {
            lotName: `Downtown Lot ${i + 1}`,
            x: clean.spawn.x + i * 8,
            y: 0.62,
            z: clean.spawn.z + (i % 2 === 0 ? 0 : 12),
            yaw: clean.spawn.yaw,
          };
          const rig = buildDetailedVehicle(spec, false, spec.accentColor);
          const halo = new THREE.Mesh(carHaloGeo, carHaloMat);
          halo.position.set(0, 2.75, 0);
          rig.root.add(halo);
          rig.root.position.set(spot.x, spot.y, spot.z);
          rig.root.rotation.y = spot.yaw;
          // Hide parked rig for the initial driven car so there's zero double mesh
          rig.root.visible = vid !== currentVehicleId;
          scene.add(rig.root);
          personalCars.push({
            id: vid,
            lotName: spot.lotName,
            rig,
            halo,
            x: spot.x,
            y: spot.y,
            z: spot.z,
            yaw: spot.yaw,
            color: spec.accentColor,
          });
        }

        // Start player inside their first gold-halo car (BMW M340i) cleanly in an open downtown lot/road
        const startSpot = personalCars[0];
        carX = startSpot ? startSpot.x : clean.spawn.x;
        carY = startSpot ? startSpot.y : clean.spawn.y;
        carZ = startSpot ? startSpot.z : clean.spawn.z;
        carYaw = startSpot ? startSpot.yaw : clean.spawn.yaw;
        footX = carX;
        footZ = carZ;
        footY = carY;
        footYaw = carYaw;
        carAnchor.position.set(carX, carY, carZ);
        carAnchor.rotation.set(0, carYaw, 0);
        syncPersonalCarsState();

        repaintPersonalCarRef.current = (id: VehicleId, hex: string) => {
          const target = personalCars.find((pc) => pc.id === id);
          if (target) {
            target.color = hex;
            target.rig.setPaint(hex);
          }
          if (id === currentVehicleId) {
            currentPaint = hex;
            paintRef.current = hex;
            setPaintColor(hex);
            carRig.setPaint(hex);
          }
          syncPersonalCarsState();
        };

        boardPersonalCarRef.current = () => {
          actionQueueRef.current.push('toggleFoot');
        };

        // Spawn 200 interactive articulated Torontomans strictly on verified raised sidewalks
        const jackets = ['#dc2626', '#059669', '#d97706', '#7c3aed', '#0284c7', '#18181b', '#e11d48', '#0f766e'];
        const hats = ['#111827', '#dc2626', '#1d4ed8', '#f59e0b', null, null];
        const walkable = groundCorridors.filter((c) => Math.hypot(c.bx - c.ax, c.bz - c.az) > 14);

        const maxPedTries = walkable.length * 6;
        for (let i = 0; peds.length < 200 && i < maxPedTries && walkable.length > 0; i++) {
          const c = walkable[(i * 3) % walkable.length];
          const tPos = ((i * 0.27 + 0.11) % 0.72) + 0.14;
          const side: 1 | -1 = i % 2 === 0 ? 1 : -1;
          const edgeOffset = c.halfW + 1.45 + (i % 2) * 0.75;
          const dx = c.bx - c.ax;
          const dz = c.bz - c.az;
          const len = Math.hypot(dx, dz) || 1;
          const px = c.ax + dx * tPos + (-dz / len) * side * edgeOffset;
          const pz = c.az + dz * tPos + (dx / len) * side * edgeOffset;
          if (!isSafeSidewalkPoint(px, pz, groundCorridors, intersections, 0.7)) continue;

          const human = buildArticulatedHuman({
            jacketColor: jackets[peds.length % jackets.length],
            pantsColor: peds.length % 3 === 0 ? '#334155' : '#18181b',
            hatColor: hats[peds.length % hats.length],
          });
          const halo = new THREE.Mesh(npcHaloGeo, npcHaloMat);
          halo.position.set(0, 2.22, 0);
          human.root.add(halo);
          human.root.position.set(px, 0.56, pz);
          scene.add(human.root);
          peds.push({
            id: peds.length + 1,
            human,
            corridor: c,
            t: tPos,
            dir: i % 3 === 0 ? -1 : 1,
            side,
            edgeOffset,
            x: px,
            z: pz,
            y: 0.56,
            yaw: Math.atan2(dx, dz),
            walkSpeed: peds.length % 6 === 0 ? 0 : 1.35 + (i % 4) * 0.25,
            profile: createTorontoNpcProfile(peds.length + 1, c.name || 'Downtown Toronto'),
            hostile: false,
            cooldown: 0,
            spokenRecently: 0,
            startleTimer: 0,
          });
        }

        // Spawn road-locked TTC Flexity streetcars & Nova Bus LFS city buses strictly on connected groundCorridors!
        const transitSegs = groundCorridors.filter((c) => Math.hypot(c.bx - c.ax, c.bz - c.az) > 18);
        const streetcarLabels = ['504 KING', '501 QUEEN', '509 HARBOUR', '510 SPADINA'];
        const busLabels = ['29 DUFFERIN', '6 BAY', '72 PAPE', '121 ESPLANADE'];

        for (let k = 0; k < 14 && transitSegs.length > 0; k++) {
          const seg = transitSegs[(k * 5) % transitSegs.length];
          const routeName = streetcarLabels[k % streetcarLabels.length];
          const rig = buildTtcStreetcar(routeName);
          scene.add(rig.root);
          ttcActors.push({
            rig,
            routeName,
            kind: 'streetcar',
            corridor: seg,
            t: ((k * 0.29) % 0.7) + 0.15,
            dir: seg.oneway || k % 2 === 0 ? 1 : -1,
            speed: 8.8,
            maxSpeed: 10.6,
            stopTimer: 0,
            distSinceStop: (k * 45) % 180,
          });
        }

        for (let k = 0; k < 16 && transitSegs.length > 0; k++) {
          const seg = transitSegs[(k * 7 + 3) % transitSegs.length];
          const routeName = busLabels[k % busLabels.length];
          const rig = buildTtcBus(routeName);
          scene.add(rig.root);
          ttcActors.push({
            rig,
            routeName,
            kind: 'bus',
            corridor: seg,
            t: ((k * 0.37) % 0.7) + 0.15,
            dir: seg.oneway || k % 2 === 1 ? 1 : -1,
            speed: 9.8,
            maxSpeed: 11.8,
            stopTimer: 0,
            distSinceStop: (k * 55) % 165,
          });
        }

        // Spawn detailed hero Toronto traffic cars (BMW, Honda, Toyota, Volvo, VW, Ford, Sienna, Beck Taxi)
        const npcIds: VehicleId[] = [
          ...VEHICLE_ORDER,
          'taxi',
          'taxi',
          'toyota',
          'honda',
          'bmw',
          'volvo',
          'sienna',
          'ford',
        ];
        const npcColors = ['#e5e7eb', '#334155', '#181c24', '#2563eb', '#b91c1c', '#d97706', '#64748b', '#047857', '#0f172a', '#cbd5e1'];
        const highwaySegs = corridors.filter((c) => c.isElevated && Math.hypot(c.bx - c.ax, c.bz - c.az) > 8);
        const citySegs = groundCorridors.filter((c) => Math.hypot(c.bx - c.ax, c.bz - c.az) > 12);

        const spawnTrafficOn = (pool: RoadCorridor[], count: number, isHighway: boolean) => {
          for (let i = 0; i < count && pool.length > 0; i++) {
            const c = pool[(i * 7) % pool.length];
            const vid = npcIds[(traffic.length + i) % npcIds.length];
            const spec = PLAYER_VEHICLES[vid];
            const paint = vid === 'taxi' ? undefined : npcColors[(traffic.length + i) % npcColors.length];
            const rig = buildDetailedVehicle(spec, false, paint);
            scene.add(rig.root);
            const dir: 1 | -1 = isHighway || c.oneway ? 1 : i % 2 === 0 ? 1 : -1;
            const laneOff = isHighway ? ((i % 3) - 1) * 3.2 : c.oneway ? 0 : c.halfW * 0.42;
            traffic.push({
              rig,
              corridor: c,
              t: ((i * 0.37) % 0.85) + 0.05,
              dir,
              speed: isHighway ? 22 : 10,
              maxSpeed: isHighway ? 26 + (i % 4) * 2.5 : 11.2 + (i % 4) * 1.4,
              laneOff,
              isHighway,
            });
          }
        };
        spawnTrafficOn(highwaySegs, 12, true);
        spawnTrafficOn(citySegs, 24, false);

        // High-performance instanced 2,400 smart non-overlapping LHD vehicles + 240 cyclists in green bike lanes!
        trafficCrowd = buildTrafficCrowd({
          corridors,
          groundCorridors,
          corridorById,
          vehicleCount: 2400,
          bikeCount: 240,
        });
        trafficCrowd.setDensity(trafficDensityRef.current);
        setTrafficDensityFnRef.current = (level: number) => {
          trafficCrowd?.setDensity(level);
        };
        scene.add(trafficCrowd.group);

        if (!isSoftwareGl) {
          renderer.compile(scene, camera);
        }

        loadAssetPack('/models/manifest.json')
          .then((pack) => {
            if (disposed) {
              pack.dispose();
              return;
            }
            assetPack = pack;
            scene.add(pack.group);
          })
          .catch(() => {});
      })
      .catch(() => {});

    let comboStep = 0;
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveNpc(null);
        setOpenStore(null);
        setShowRulesDrawer(false);
        setPhoneOpen(false);
        return;
      }
      if (e.key === '7') {
        if (loadingRef.current) {
          loadingRef.current = false;
          setIsLoading(false);
        } else {
          setShowRulesDrawer((v) => !v);
        }
        return;
      }
      const k = e.key.toLowerCase();
      keys.add(k);
      if (k === 'p') setPhoneOpen((prev) => !prev);
      if (k === 'c') setCamIdx((prev) => (prev + 1) % CAMERA_MODES.length);
      if (k === 'm') setShowMinimap((prev) => !prev);
      if (k === 'h') actionQueueRef.current.push('horn');
      if (k === 'r' && modeRef.current === 'driving') void playTorontoSfx('rev');
      if (k === 'f') actionQueueRef.current.push('toggleFoot');
      if (k === 'e') actionQueueRef.current.push('talk');
      if (k === 'k') actionQueueRef.current.push('kick');
      if (k === 'j' || k === ' ') {
        if (k === ' ') e.preventDefault();
        comboStep = (comboStep + 1) % 3;
        actionQueueRef.current.push(comboStep === 1 ? 'jab' : comboStep === 2 ? 'hook' : 'kick');
      }
      if (k === '1') actionQueueRef.current.push('choose1');
      if (k === '2') actionQueueRef.current.push('choose2');
      if (k === '3') actionQueueRef.current.push('choose3');
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    let activeMove: CombatMove = 'none';
    let moveTimer = 0;
    let moveDuration = 0.34;
    let speedTicketCooldown = 0;
    let ambientVoiceCooldown = 0;
    let hudTimer = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const findNearestPed = (x: number, z: number, maxDist: number) => {
      let best: PedActor | null = null;
      let bestD = maxDist;
      for (const p of peds) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      return best;
    };

    const findNearestTtc = (x: number, z: number, maxDist: number) => {
      let best: TtcActor | null = null;
      let bestD = maxDist;
      for (const tr of ttcActors) {
        const d = Math.hypot(tr.rig.root.position.x - x, tr.rig.root.position.z - z);
        if (d < bestD) {
          bestD = d;
          best = tr;
        }
      }
      return best;
    };

    const drawMinimap = (px: number, pz: number, pyaw: number, elapsedSec: number) => {
      const canvas = minimapRef.current;
      if (!canvas || !minimapVisibleRef.current) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const cx = w * 0.5;
      const cy = h * 0.5;

      // ── GTA 1:1 Regional Overview Mode (toggle by clicking minimap!) ──
      if (minimapModeRef.current === 'gta') {
        ctx.fillStyle = '#0e131b';
        ctx.fillRect(0, 0, w, h);

        // Fit entire [-25000..+6000] x [-14500..+8200] region
        const minX = -24500;
        const maxX = 5500;
        const minZ = -14800;
        const maxZ = 8600;
        const mapX = (wx: number) => ((wx - minX) / (maxX - minX)) * (w - 16) + 8;
        const mapY = (wz: number) => ((wz - minZ) / (maxZ - minZ)) * (h - 16) + 8;

        // Lake Ontario south polygon
        ctx.fillStyle = '#0e4f7a';
        ctx.beginPath();
        ctx.moveTo(0, mapY(lakeOntarioShoreZ(minX)));
        for (let sx = minX; sx <= maxX; sx += 2500) {
          ctx.lineTo(mapX(sx), mapY(lakeOntarioShoreZ(sx)));
        }
        ctx.lineTo(w, h + 10);
        ctx.lineTo(0, h + 10);
        ctx.closePath();
        ctx.fill();

        // All GTA expressways (401, 427, 403, QEW, DVP, Gardiner) in crisp amber
        ctx.strokeStyle = '#e5a00d';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i < corridors.length; i += 2) {
          const c = corridors[i];
          if (!c.isElevated && !c.name.includes('Ring Rd')) continue;
          ctx.moveTo(mapX(c.ax), mapY(c.az));
          ctx.lineTo(mapX(c.bx), mapY(c.bz));
        }
        ctx.stroke();

        // Key hub dots + crisp labels
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        const markers: Array<[string, number, number, string]> = [
          ['DT', 0, 0, '#38bdf8'],
          ['SW', -14350, 4140, '#f59e0b'],
          ['YYZ', -19660, -3670, '#a78bfa'],
          ['SQ1', -21120, 6170, '#34d399'],
          ['404', 3380, -12780, '#fb923c'],
        ];
        for (const [lbl, mx, mz, col] of markers) {
          const sx = mapX(mx);
          const sy = mapY(mz);
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(lbl, sx, sy - 5);
        }

        // Player live position dot
        const plX = mapX(px);
        const plY = mapY(pz);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(plX, plY, 4.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        return;
      }

      const scale = 0.24; // meters -> px

      ctx.fillStyle = '#0e131b';
      ctx.fillRect(0, 0, w, h);

      // Lake Ontario waterfront polygon south of Queens Quay West shoreline
      const worldLeft = px - cx / scale;
      const worldRight = px + cx / scale;
      const shoreLeftY = cy + (lakeOntarioShoreZ(worldLeft) - pz) * scale;
      const shoreRightY = cy + (lakeOntarioShoreZ(worldRight) - pz) * scale;
      ctx.fillStyle = '#0e4f7a';
      ctx.beginPath();
      ctx.moveTo(0, shoreLeftY);
      ctx.lineTo(w, shoreRightY);
      ctx.lineTo(w, h + 10);
      ctx.lineTo(0, h + 10);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, shoreLeftY);
      ctx.lineTo(w, shoreRightY);
      ctx.stroke();

      // Ground roads
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const c of groundCorridors) {
        const x1 = cx + (c.ax - px) * scale;
        const y1 = cy + (c.az - pz) * scale;
        const x2 = cx + (c.bx - px) * scale;
        const y2 = cy + (c.bz - pz) * scale;
        if ((x1 < -15 && x2 < -15) || (x1 > w + 15 && x2 > w + 15)) continue;
        if ((y1 < -15 && y2 < -15) || (y1 > h + 15 && y2 > h + 15)) continue;
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();

      // Gardiner Expressway (distinctive amber strip)
      ctx.strokeStyle = '#e5a00d';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (const c of corridors) {
        if (!c.isElevated && !c.isRamp) continue;
        const x1 = cx + (c.ax - px) * scale;
        const y1 = cy + (c.az - pz) * scale;
        const x2 = cx + (c.bx - px) * scale;
        const y2 = cy + (c.bz - pz) * scale;
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();

      // Live traffic signal dots
      for (const node of intersections) {
        const sx = cx + (node.x - px) * scale;
        const sy = cy + (node.z - pz) * scale;
        if (sx < -6 || sx > w + 6 || sy < -6 || sy > h + 6) continue;
        if (node.isStopSign) {
          ctx.fillStyle = '#a1a1aa';
          ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
        } else {
          const ns = getDirectionSignal(node.idx, elapsedSec, 'NS');
          ctx.fillStyle = ns.through === 'green' ? '#22c55e' : ns.through === 'yellow' ? '#fbbf24' : '#ef4444';
          ctx.beginPath();
          ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // GO Transit Lakeshore rail viaduct line
      ctx.strokeStyle = '#006341';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const railY = cy + (78 - pz) * scale;
      ctx.moveTo(cx + (-960 - px) * scale, railY);
      ctx.lineTo(cx + (960 - px) * scale, railY);
      ctx.stroke();

      // Enterable ground-floor storefronts (Walmart, IKEA, Tim Hortons, etc.)
      for (const st of TORONTO_STOREFRONTS) {
        const sx = cx + (st.x - px) * scale;
        const sy = cy + (st.z - pz) * scale;
        if (sx < -6 || sx > w + 6 || sy < -6 || sy > h + 6) continue;
        ctx.fillStyle = st.color;
        ctx.fillRect(sx - 2.5, sy - 2.5, 5, 5);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 0.7;
        ctx.strokeRect(sx - 2.5, sy - 2.5, 5, 5);
      }

      // Red TTC streetcars & orange-red TTC buses
      for (const tr of ttcActors) {
        const tx = cx + (tr.rig.root.position.x - px) * scale;
        const ty = cy + (tr.rig.root.position.z - pz) * scale;
        if (tx < -6 || tx > w + 6 || ty < -6 || ty > h + 6) continue;
        ctx.fillStyle = tr.kind === 'streetcar' ? '#da291c' : '#fb923c';
        ctx.fillRect(tx - 2.2, ty - 2.2, 4.4, 4.4);
      }

      // Active GO Trains
      ctx.fillStyle = '#78be20';
      for (const gt of goTrains) {
        const gx = cx + (gt.x - px) * scale;
        const gy = cy + (gt.z - pz) * scale;
        if (gx < -24 || gx > w + 24 || gy < -10 || gy > h + 10) continue;
        ctx.fillRect(gx - 9, gy - 2, 18, 4);
      }

      // Personal 4 Gold-Halo Cars parked around downtown
      for (const pc of personalCars) {
        if (modeRef.current === 'driving' && pc.id === currentVehicleId) continue;
        const cxCar = cx + (pc.x - px) * scale;
        const cyCar = cy + (pc.z - pz) * scale;
        if (cxCar < -8 || cxCar > w + 8 || cyCar < -8 || cyCar > h + 8) continue;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(cxCar, cyCar, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      // Active Gig or GPS Waypoint route line + golden target beacon
      const gpsTarget = activeGigRef.current
        ? { x: activeGigRef.current.targetX, z: activeGigRef.current.targetZ }
        : waypointRef.current;
      if (gpsTarget) {
        const gx = Math.max(8, Math.min(w - 8, cx + (gpsTarget.x - px) * scale));
        const gy = Math.max(8, Math.min(h - 8, cy + (gpsTarget.z - pz) * scale));
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(gx, gy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(gx, gy, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Flashing Toronto Police cruiser dot during active pursuit
      if (policeActiveRef.current) {
        const polX = Math.max(6, Math.min(w - 6, cx + (policeX - px) * scale));
        const polY = Math.max(6, Math.min(h - 6, cy + (policeZ - pz) * scale));
        ctx.fillStyle = Math.floor(elapsedSec * 8) % 2 === 0 ? '#ef4444' : '#3b82f6';
        ctx.beginPath();
        ctx.arc(polX, polY, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Player heading arrow
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-pyaw + Math.PI);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4.5, 5);
      ctx.lineTo(0, 2.5);
      ctx.lineTo(-4.5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    // Frame pacing helper for software WebGL (never starves main thread)
    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          timeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timeoutId = window.setTimeout(cb, 80);
        }
      };
      timeoutId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      const elapsedSec = (now - startTime) * 0.001;
      lastTime = now;

      if (speedTicketCooldown > 0) speedTicketCooldown -= dt;
      if (ambientVoiceCooldown > 0) ambientVoiceCooldown -= dt;
      if (hitCooldown > 0) hitCooldown -= dt;
      if (pedHitCooldown > 0) pedHitCooldown -= dt;
      if (clearGraceRef.current > 0) clearGraceRef.current = Math.max(0, clearGraceRef.current - dt);
      if (boostTimerRef.current > 0) boostTimerRef.current = Math.max(0, boostTimerRef.current - dt);

      // Force player out of car cleanly if impounded (and ALWAYS park the personal car at this exact spot!)
      if (impoundRef.current > 0 && modeRef.current === 'driving') {
        parkCurrentCar();
        footX = carX + Math.cos(carYaw) * 2.8;
        footZ = carZ - Math.sin(carYaw) * 2.8;
        footY = carY;
        footYaw = carYaw;
        speed = 0;
        playerHuman.root.visible = true;
        setMode('foot');
        modeRef.current = 'foot';
        syncPersonalCarsState();
      }

      // Sync enterable 3D Store Interior visibility & walkable camera
      const activeStore = openStoreRef.current;
      if (activeStore && insideStoreId !== activeStore.id) {
        insideStoreId = activeStore.id;
        storeInterior.applyTheme(activeStore);
        storeInterior.group.visible = true;
        inX = 0;
        inZ = 2.8;
        inYaw = Math.PI;
        interiorHuman.root.position.set(inX, INTERIOR_ORIGIN_Y, inZ);
        interiorHuman.root.rotation.y = inYaw;
        interiorHuman.root.visible = true;
      } else if (!activeStore && insideStoreId !== null) {
        insideStoreId = null;
        storeInterior.group.visible = false;
        interiorHuman.root.visible = false;
      }

      if (activeStore) {
        const moveF =
          (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
          (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
        const turn =
          (keys.has('a') || keys.has('arrowleft') ? 1 : 0) -
          (keys.has('d') || keys.has('arrowright') ? 1 : 0);
        inYaw += turn * 2.6 * dt;
        const walkV = moveF * 4.8;
        inX = Math.max(
          storeInterior.bounds.minX,
          Math.min(storeInterior.bounds.maxX, inX + Math.sin(inYaw) * walkV * dt)
        );
        inZ = Math.max(
          storeInterior.bounds.minZ,
          Math.min(storeInterior.bounds.maxZ, inZ + Math.cos(inYaw) * walkV * dt)
        );
        interiorHuman.root.position.set(inX, INTERIOR_ORIGIN_Y, inZ);
        interiorHuman.root.rotation.y = inYaw;
        interiorHuman.animate(dt, Math.abs(walkV), 'none', 0);

        // Walking into the glowing green EXIT door steps you cleanly back outside
        if (Math.hypot(inX - storeInterior.exitDoor.x, inZ - storeInterior.exitDoor.z) < 0.95 && moveF > 0) {
          setOpenStore(null);
          openStoreRef.current = null;
        }

        // Smooth interior follow camera pointing toward counter/menu board
        camera.position.set(
          THREE.MathUtils.damp(camera.position.x, inX * 0.55, 7, dt),
          THREE.MathUtils.damp(camera.position.y, INTERIOR_ORIGIN_Y + 2.85, 7, dt),
          THREE.MathUtils.damp(camera.position.z, Math.min(5.6, inZ + 3.6), 7, dt)
        );
        camera.lookAt(inX * 0.4, INTERIOR_ORIGIN_Y + 1.85, -3.4);
        renderer.render(scene, camera);

        if (isSoftwareGl) afterDraw(tick);
        else rafId = requestAnimationFrame(tick);
        return;
      }

      // Swap vehicle mesh or repaint seamlessly from Garage
      if (vehicleRef.current !== currentVehicleId || paintRef.current !== currentPaint) {
        currentVehicleId = vehicleRef.current;
        currentPaint = paintRef.current;
        carAnchor.remove(carRig.root);
        carRig = buildDetailedVehicle(PLAYER_VEHICLES[currentVehicleId], false, currentPaint);
        carAnchor.add(carRig.root);
      }

      // Smooth time-of-day sky & lighting updates
      if (timeRef.current !== lastTod) {
        lastTod = timeRef.current;
        sky.applyTimeOfDay(lastTod, scene, renderer, sun, hemi, rim);
      }
      const tod = timeRef.current;
      const targetFacadeGlow = tod === 'night' ? 0.65 : tod === 'sunset' ? 0.28 : 0.04;
      for (const m of facadeMats) {
        m.emissiveIntensity = THREE.MathUtils.damp(m.emissiveIntensity, targetFacadeGlow, 3.0, dt);
      }
      district.update(tod, elapsedSec);
      gtaHubs?.update(elapsedSec);

      // Animate hovering gold halos above the 4 parked personal cars
      const haloBob = Math.sin(elapsedSec * 3.0) * 0.14;
      for (const pc of personalCars) {
        if (!pc.rig.root.visible) continue;
        pc.halo.position.y = 2.72 + haloBob;
        pc.halo.rotation.z = elapsedSec * 0.9;
      }

      // Update live traffic signals + 1,400 signal-obeying instanced sidewalk pedestrians!
      crowdRig?.update(elapsedSec, dt);

      // Update 2,400 smart non-overlapping LHD vehicles + 240 cyclists (brakes for player!)
      trafficCrowd?.update(elapsedSec, dt, {
        x: modeRef.current === 'foot' ? footX : carX,
        y: modeRef.current === 'foot' ? footY : carY,
        z: modeRef.current === 'foot' ? footZ : carZ,
        radius: modeRef.current === 'foot' ? 1.6 : 3.0,
      });

      // ── Update GO Transit Trains on raised Lakeshore Rail Corridor (y=6.5, stops at Union x=100) ──
      for (const gt of goTrains) {
        if (gt.stopTimer > 0) {
          gt.stopTimer -= dt;
          gt.speed = THREE.MathUtils.damp(gt.speed, 0, 4.0, dt);
        } else {
          const distUnion = Math.abs(gt.x - 100);
          if (distUnion < 12 && !gt.stoppedAtUnion) {
            gt.stoppedAtUnion = true;
            gt.stopTimer = 4.5;
          }
          if (distUnion > 120) gt.stoppedAtUnion = false;
          gt.speed = THREE.MathUtils.damp(gt.speed, 24, 1.4, dt);
        }
        gt.x += gt.dir * gt.speed * dt;
        if (gt.dir === 1 && gt.x > 960) gt.x = -960;
        if (gt.dir === -1 && gt.x < -960) gt.x = 960;
        gt.rig.root.position.set(gt.x, 6.5, gt.z);
      }

      // ── Update Road-Locked TTC Streetcars & Buses (strictly follow connected groundCorridors!) ──
      for (let ti = 0; ti < ttcActors.length; ti++) {
        const tr = ttcActors[ti];
        const c = tr.corridor;
        const dx = c.bx - c.ax;
        const dz = c.bz - c.az;
        const segLen = Math.hypot(dx, dz) || 1;
        const axis = axisOfVector(dx, dz);

        let mustStop = false;
        if (tr.dir === 1 && c.endIntersection !== undefined && tr.t > 0.62 && tr.t < 0.94) {
          const st = getDirectionSignal(c.endIntersection, elapsedSec, axis);
          if (!st.isStopSign && st.through !== 'green') mustStop = true;
        } else if (tr.dir === -1 && c.startIntersection !== undefined && tr.t < 0.38 && tr.t > 0.06) {
          const st = getDirectionSignal(c.startIntersection, elapsedSec, axis);
          if (!st.isStopSign && st.through !== 'green') mustStop = true;
        }

        // Stop briefly at transit boarding intervals
        if (tr.stopTimer > 0) {
          tr.stopTimer -= dt;
          mustStop = true;
        } else if (tr.distSinceStop > 210) {
          tr.stopTimer = 2.4;
          tr.distSinceStop = 0;
        }

        const targetSpeed = mustStop ? 0 : tr.maxSpeed;
        tr.speed = THREE.MathUtils.damp(tr.speed, targetSpeed, mustStop ? 4.8 : 2.2, dt);
        const step = tr.speed * dt;
        tr.distSinceStop += step;
        tr.t += (step / segLen) * tr.dir;

        if (tr.dir === 1 && tr.t >= 1) {
          const nextPool = (c.nextIds ?? [])
            .map((id) => corridorById.get(id))
            .filter((seg): seg is RoadCorridor => Boolean(seg && !seg.isElevated && !seg.isRamp));
          if (nextPool.length > 0) {
            tr.corridor = nextPool[(ti + Math.floor(elapsedSec * 0.1)) % nextPool.length];
            tr.t = 0.02;
            tr.dir = 1;
          } else {
            tr.dir = -1;
            tr.t = 0.96;
          }
        } else if (tr.dir === -1 && tr.t <= 0) {
          const prevPool = (c.prevIds ?? [])
            .map((id) => corridorById.get(id))
            .filter((seg): seg is RoadCorridor => Boolean(seg && !seg.isElevated && !seg.isRamp && !seg.oneway));
          if (prevPool.length > 0) {
            tr.corridor = prevPool[(ti + Math.floor(elapsedSec * 0.1)) % prevPool.length];
            tr.t = 0.98;
            tr.dir = -1;
          } else {
            tr.dir = 1;
            tr.t = 0.04;
          }
        }

        const nc = tr.corridor;
        const ndx = nc.bx - nc.ax;
        const ndz = nc.bz - nc.az;
        const nlen = Math.hypot(ndx, ndz) || 1;
        const laneOff = nc.oneway ? 0 : nc.halfW * 0.42;
        const signedOff = laneOff * tr.dir;
        const px = nc.ax + ndx * tr.t + (-ndz / nlen) * signedOff;
        const pz = nc.az + ndz * tr.t + (ndx / nlen) * signedOff;
        const py = nc.yStart + (nc.yEnd - nc.yStart) * tr.t + 0.04;
        tr.rig.root.position.set(px, py, pz);
        tr.rig.root.rotation.y = Math.atan2(ndx * tr.dir, ndz * tr.dir);
        if (tr.kind === 'bus') tr.rig.spinWheels(step);
      }

      // ── Update NPC Traffic Cars (bidirectional Canadian LHD lanes + stopping at red lights!) ──
      const heroTrafficActive = Math.max(2, Math.round(traffic.length * trafficDensityRef.current));
      const heroSpeedFactor =
        trafficDensityRef.current >= 0.85 ? 0.34 : trafficDensityRef.current >= 0.45 ? 0.92 : 1.18;
      for (let i = 0; i < traffic.length; i++) {
        const tr = traffic[i];
        tr.rig.root.visible = i < heroTrafficActive;
        if (i >= heroTrafficActive) continue;
        const c = tr.corridor;
        const dx = c.bx - c.ax;
        const dz = c.bz - c.az;
        const segLen = Math.hypot(dx, dz) || 1;
        const axis = axisOfVector(dx, dz);

        let targetSpeed = tr.maxSpeed * heroSpeedFactor;

        // Check signal at approaching end of ground segment
        if (!tr.isHighway) {
          if (tr.dir === 1 && c.endIntersection !== undefined && tr.t > 0.72 && tr.t < 0.95) {
            const st = getDirectionSignal(c.endIntersection, elapsedSec, axis);
            if (st.isStopSign) {
              if (tr.t > 0.78 && tr.t < 0.89) targetSpeed = 1.6;
            } else if (st.through !== 'green') {
              targetSpeed = 0;
            }
          } else if (tr.dir === -1 && c.startIntersection !== undefined && tr.t < 0.28 && tr.t > 0.05) {
            const st = getDirectionSignal(c.startIntersection, elapsedSec, axis);
            if (st.isStopSign) {
              if (tr.t < 0.22 && tr.t > 0.11) targetSpeed = 1.6;
            } else if (st.through !== 'green') {
              targetSpeed = 0;
            }
          }
        }

        // Simple lane headway check so cars don't stack inside the car directly ahead
        const desiredGap = trafficDensityRef.current >= 0.85 ? 7.8 : 10.2;
        for (let j = 0; j < heroTrafficActive; j += 2) {
          if (i === j) continue;
          const other = traffic[j];
          if (other.corridor.id !== c.id || other.dir !== tr.dir) continue;
          const aheadGap = (other.t - tr.t) * tr.dir * segLen;
          if (aheadGap > 0 && aheadGap < desiredGap) {
            targetSpeed = Math.min(targetSpeed, other.speed * 0.65);
            break;
          }
        }

        tr.speed = THREE.MathUtils.damp(tr.speed, targetSpeed, targetSpeed === 0 ? 5.2 : 2.5, dt);
        tr.t += ((tr.speed * dt) / segLen) * tr.dir;

        if (tr.dir === 1 && tr.t >= 1) {
          const nextIds = c.nextIds;
          if (!tr.isHighway && nextIds && nextIds.length > 0) {
            const pickId = nextIds[(i + Math.floor(elapsedSec * 0.2)) % nextIds.length];
            const nextSeg = corridorById.get(pickId);
            if (nextSeg) {
              tr.corridor = nextSeg;
              tr.t = 0.02;
              tr.dir = 1;
              tr.laneOff = nextSeg.oneway ? 0 : nextSeg.halfW * 0.42;
            } else {
              tr.t = 0;
            }
          } else if (tr.isHighway) {
            // Advance seamlessly across Gardiner E/W decks AND both U-turn turnaround loops!
            const cdx = c.bx - c.ax;
            const cdz = c.bz - c.az;
            const clen = Math.hypot(cdx, cdz) || 1;
            let found: RoadCorridor | null = null;
            let bestScore = Infinity;
            for (const cand of corridors) {
              if (!cand.isElevated || cand.id === c.id) continue;
              const d = Math.hypot(cand.ax - c.bx, cand.az - c.bz);
              if (d > 8) continue;
              const ndx = cand.bx - cand.ax;
              const ndz = cand.bz - cand.az;
              const nlen = Math.hypot(ndx, ndz) || 1;
              const align = (cdx * ndx + cdz * ndz) / (clen * nlen);
              if (align < -0.1) continue;
              const score = d - align * 2.0;
              if (score < bestScore) {
                bestScore = score;
                found = cand;
              }
            }
            if (found) {
              tr.corridor = found;
              tr.t = 0;
              if (found.name === 'Gardiner Turnaround Loop') {
                tr.laneOff = Math.max(-2.6, Math.min(2.6, tr.laneOff * 0.7));
              }
            } else {
              tr.t = 0;
            }
          } else {
            tr.t = 0;
          }
        } else if (tr.dir === -1 && tr.t <= 0) {
          const prevIds = c.prevIds;
          if (prevIds && prevIds.length > 0) {
            const pickId = prevIds[(i + Math.floor(elapsedSec * 0.2)) % prevIds.length];
            const prevSeg = corridorById.get(pickId);
            if (prevSeg && !prevSeg.oneway) {
              tr.corridor = prevSeg;
              tr.t = 0.98;
              tr.dir = -1;
              tr.laneOff = prevSeg.halfW * 0.42;
            } else {
              tr.t = 0.98;
            }
          } else {
            tr.t = 0.98;
          }
        }

        const nc = tr.corridor;
        const ndx = nc.bx - nc.ax;
        const ndz = nc.bz - nc.az;
        const nlen = Math.hypot(ndx, ndz) || 1;
        // Canadian right-hand side offset flips cleanly when traveling dir === -1!
        const signedOff = tr.laneOff * tr.dir;
        const px = nc.ax + ndx * tr.t + (-ndz / nlen) * signedOff;
        const pz = nc.az + ndz * tr.t + (ndx / nlen) * signedOff;
        const py = nc.yStart + (nc.yEnd - nc.yStart) * tr.t + 0.04;
        tr.rig.root.position.set(px, py, pz);
        tr.rig.root.rotation.y = Math.atan2(ndx * tr.dir, ndz * tr.dir);
        tr.rig.spinWheels(tr.speed * dt);
      }

      // ── Process Queued Actions ──
      while (actionQueueRef.current.length > 0) {
        const act = actionQueueRef.current.shift()!;
        if (act === 'horn') {
          playCarHorn();
          const px = modeRef.current === 'foot' ? footX : carX;
          const pz = modeRef.current === 'foot' ? footZ : carZ;
          for (const p of peds) {
            if (Math.hypot(p.x - px, p.z - pz) < 16) {
              p.startleTimer = 0.75;
            }
          }
        } else if (act === 'toggleFoot') {
          if (modeRef.current === 'ttc') {
            if (boardedTtc) {
              footX = boardedTtc.rig.root.position.x + Math.cos(boardedTtc.rig.root.rotation.y) * 3.2;
              footZ = boardedTtc.rig.root.position.z - Math.sin(boardedTtc.rig.root.rotation.y) * 3.2;
              footY = 0.62;
            }
            boardedTtc = null;
            playerHuman.root.visible = true;
            setMode('foot');
            modeRef.current = 'foot';
            syncPersonalCarsState();
          } else if (modeRef.current === 'driving') {
            // Park current personal car cleanly right where you stepped out with its gold halo!
            parkCurrentCar();
            footX = carX + Math.cos(carYaw) * 2.8;
            footZ = carZ - Math.sin(carYaw) * 2.8;
            footY = carY;
            footYaw = carYaw;
            playerHuman.root.visible = true;
            setMode('foot');
            modeRef.current = 'foot';
            syncPersonalCarsState();
          } else {
            const nearTtc = findNearestTtc(footX, footZ, 16);
            // Check nearest of the 4 gold-halo personal cars first!
            let nearPersonal: PersonalCarActor | null = null;
            let bestCarD = 9.0;
            for (const pc of personalCars) {
              const d = Math.hypot(footX - pc.x, footZ - pc.z);
              if (d < bestCarD) {
                bestCarD = d;
                nearPersonal = pc;
              }
            }
            if (nearPersonal) {
              if (impoundRef.current > 0) {
                showToastRef.current(
                  'CAR IMPOUNDED',
                  `${impoundRef.current}s left · Use Phone [P] or chat`,
                  'warn'
                );
              } else {
                currentVehicleId = nearPersonal.id;
                currentPaint = nearPersonal.color;
                vehicleRef.current = nearPersonal.id;
                paintRef.current = nearPersonal.color;
                setVehicleId(nearPersonal.id);
                setPaintColor(nearPersonal.color);
                carAnchor.remove(carRig.root);
                carRig = buildDetailedVehicle(PLAYER_VEHICLES[currentVehicleId], false, currentPaint);
                carAnchor.add(carRig.root);
                carAnchor.visible = true;
                carX = nearPersonal.x;
                carY = nearPersonal.y;
                carZ = nearPersonal.z;
                carYaw = nearPersonal.yaw;
                speed = 0;
                carAnchor.position.set(carX, carY, carZ);
                carAnchor.rotation.set(0, carYaw, 0);
                nearPersonal.rig.root.visible = false;
                playerHuman.root.visible = false;
                setActiveNpc(null);
                setMode('driving');
                modeRef.current = 'driving';
                syncPersonalCarsState();
                showToastRef.current(
                  `DRIVING ${PLAYER_VEHICLES[currentVehicleId].label.toUpperCase()}`,
                  'Open Phone [P] for Delivery Job & Traffic',
                  'good'
                );
              }
            } else if (nearTtc) {
              boardedTtc = nearTtc;
              playerHuman.root.visible = false;
              setActiveNpc(null);
              setMode('ttc');
              modeRef.current = 'ttc';
              void playTorontoSfx('ttc_bell');
              showToastRef.current(nearTtc.routeName.toUpperCase(), 'Presto accepted · Press F to exit', 'good');
            }
          }
        } else if (act === 'talk') {
          if (openStoreRef.current) {
            setOpenStore(null);
            openStoreRef.current = null;
            continue;
          }
          if (nearbyStoreRef.current) {
            setOpenStore(nearbyStoreRef.current);
            setActiveNpc(null);
            continue;
          }
          const px = modeRef.current === 'foot' ? footX : carX;
          const pz = modeRef.current === 'foot' ? footZ : carZ;
          const near = findNearestPed(px, pz, 13);
          if (near) {
            setActiveNpc(near.profile);
            showSubtitleRef.current(near.profile.name, near.profile.greeting);
          }
        } else if (act === 'jab' || act === 'hook' || act === 'kick') {
          activeMove = act;
          void playTorontoSfx('hit');
          moveDuration = act === 'kick' ? 0.42 : 0.3;
          moveTimer = moveDuration;
          const near = findNearestPed(footX, footZ, 4.8);
          if (modeRef.current === 'foot' && near) {
            near.hostile = true;
            near.cooldown = 1.2;
            near.x += Math.sin(footYaw) * (act === 'kick' ? 2.2 : 1.2);
            near.z += Math.cos(footYaw) * (act === 'kick' ? 2.2 : 1.2);
            near.human.root.position.set(near.x, near.y, near.z);
            setActiveNpc(near.profile);
            showSubtitleRef.current(near.profile.name, 'Ayo! Watch the hands — square up!');
            setRespect((r) => Math.max(0, r - 6));
            addDemeritsRef.current(2, 'Street Fight');
          }
        } else if (act === 'choose1' || act === 'choose2' || act === 'choose3') {
          const idx = act === 'choose1' ? 0 : act === 'choose2' ? 1 : 2;
          const story = pedStoryRef.current;
          if (story) {
            const ch = story.choices[idx];
            if (ch) handleStoryChoiceRef.current(ch);
            continue;
          }
          const npc = activeNpcRef.current;
          if (npc) {
            const opt = npc.options[idx];
            if (opt) {
              applyChoiceRef.current(opt);
              if (opt.startsFight) {
                const target = peds.find((p) => p.id === npc.id);
                if (target) target.hostile = true;
              }
            }
          }
        }
      }

      let streetName = 'Bremner Boulevard';
      let speedLimit = 50;
      let approachingSignal: ApproachingSignalInfo | null = null;

      if (modeRef.current === 'ttc' && boardedTtc) {
        footX = boardedTtc.rig.root.position.x;
        footZ = boardedTtc.rig.root.position.z;
        footY = boardedTtc.rig.root.position.y + 1.4;
        footYaw = boardedTtc.rig.root.rotation.y;
        streetName = boardedTtc.routeName;
      } else if (modeRef.current === 'driving') {
        const spec = PLAYER_VEHICLES[currentVehicleId];
        const accel =
          (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
          (keys.has('s') || keys.has('arrowdown') ? 0.8 : 0);
        const steer =
          (keys.has('a') || keys.has('arrowleft') ? 1 : 0) -
          (keys.has('d') || keys.has('arrowright') ? 1 : 0);
        steerAngle = THREE.MathUtils.damp(steerAngle, steer * 0.42, 10, dt);

        const boostMult = boostTimerRef.current > 0 ? 1.24 : 1.0;
        const slopeAccel = -9.81 * Math.sin(carPitch) * 1.4;
        const driveForce = accel * (spec.accel * 1.95 * (boostTimerRef.current > 0 ? 1.3 : 1.0));
        speed += (driveForce + slopeAccel) * dt;
        speed *= Math.pow(0.46, dt);
        const maxMps = (spec.maxSpeedKmh * boostMult) / 3.6;
        speed = Math.max(-16, Math.min(maxMps, speed));

        if (Math.abs(speed) > 0.35) {
          carYaw += steer * 2.1 * dt * Math.sign(speed);
        }

        const stepDist = speed * dt;
        let nextX = carX + Math.sin(carYaw) * stepDist;
        let nextZ = carZ + Math.cos(carYaw) * stepDist;

        if (corridors.length > 0) {
          const snapped = clampToCorridors(nextX, nextZ, carY, corridors);
          if (snapped) {
            const targetY = snapped.y + 0.04;
            carY = THREE.MathUtils.damp(carY, targetY, 16, dt);

            const segDx = snapped.seg.bx - snapped.seg.ax;
            const segDz = snapped.seg.bz - snapped.seg.az;
            const segLen = Math.hypot(segDx, segDz) || 1;
            const segSlope = (snapped.seg.yEnd - snapped.seg.yStart) / segLen;
            const align = (segDx / segLen) * Math.sin(carYaw) + (segDz / segLen) * Math.cos(carYaw);
            const targetPitch = -Math.atan(segSlope * align);
            carPitch = THREE.MathUtils.damp(carPitch, targetPitch, 10, dt);

            const inParkingLot =
              carY < 2.2 &&
              (heroParkingSpots.some((sp) => Math.hypot(nextX - sp.x, nextZ - sp.z) < 20) ||
                GTA_HUB_DESTINATIONS.some(
                  (h) => h.id !== 'downtown' && h.y < 2.2 && Math.hypot(nextX - h.x, nextZ - h.z) < 620
                ));
            if (snapped.clamped && !snapped.seg.isRamp && !inParkingLot) {
              nextX = snapped.x;
              nextZ = snapped.z;
              if (Math.abs(speed) > 10) void playTorontoSfx('crash');
              speed *= 0.68;
            }
            streetName = inParkingLot && snapped.seg.name.includes('Downtown')
              ? 'Downtown Parking Lot'
              : snapped.seg.name || 'Downtown Toronto';
            speedLimit = snapped.seg.isElevated ? 100 : snapped.seg.isRamp ? 60 : 50;
          }
        }

        // Exact 4-phase NS/EW Red Light Enforcement + Approaching Signal HUD!
        if (intersections.length > 0 && carY < 4.5) {
          const fwdX = Math.sin(carYaw);
          const fwdZ = Math.cos(carYaw);
          const travelAxis = axisOfVector(fwdX, fwdZ);
          let bestAheadDist = 52;

          for (const node of intersections) {
            const toNx = node.x - nextX;
            const toNz = node.z - nextZ;
            const dist = Math.hypot(toNx, toNz);
            const dot = (toNx * fwdX + toNz * fwdZ) / Math.max(0.01, dist);

            // Track upcoming signal for the bottom-right signal-ahead indicator
            if (dist < bestAheadDist && dist > node.boxHalfW - 2 && dot > 0.55) {
              bestAheadDist = dist;
              const sig = getDirectionSignal(node.idx, elapsedSec, travelAxis);
              approachingSignal = {
                through: sig.through,
                left: sig.left,
                isStopSign: sig.isStopSign,
                distM: Math.max(0, Math.round(dist - node.boxHalfW)),
              };
            }

            // Detect entry crossing across the stop line into the intersection box!
            const wasInside = insideIntersectionSet.has(node.idx);
            const nowInside = dist < node.boxHalfW - 0.6;
            if (nowInside && !wasInside) {
              insideIntersectionSet.add(node.idx);
              if (!node.isStopSign && Math.abs(speed) > 2.2) {
                const sig = getDirectionSignal(node.idx, elapsedSec, travelAxis);
                const lastPen = lastPenaltyByNode.get(node.idx) ?? -99;
                if (sig.through === 'red' && sig.left !== 'green' && elapsedSec - lastPen > 4.5) {
                  lastPenaltyByNode.set(node.idx, elapsedSec);
                  cleanStreakCount = 0;
                  setStreak(0);
                  addDemeritsRef.current(3, 'Red Light');
                } else if (sig.through === 'green') {
                  cleanStreakCount += 1;
                  setStreak(cleanStreakCount);
                  if (cleanStreakCount % 3 === 0) {
                    setRespect((r) => Math.min(100, r + 4));
                    showToastRef.current('GREEN WAVE', `${cleanStreakCount} clean lights · +4 Respect`, 'good');
                  }
                }
              }
            } else if (!nowInside && wasInside && dist > node.boxHalfW + 3.5) {
              insideIntersectionSet.delete(node.idx);
            }
          }
        }

        const kmhNow = Math.abs(speed) * 3.6;
        if (
          accidentSettingsRef.current.strictSpeeding &&
          kmhNow > speedLimit + 28 &&
          speedTicketCooldown <= 0
        ) {
          speedTicketCooldown = 8.0;
          addDemeritsRef.current(3, `Speeding ${Math.round(kmhNow)} km/h`);
        }

        // ── Accident Detection: Vehicle Hit (-20 Respect + Police Pursuit) & Ped Help Story ──
        if (
          accidentSettingsRef.current.enabled &&
          clearGraceRef.current <= 0 &&
          !pedStoryRef.current &&
          !loadingRef.current
        ) {
          if (hitCooldown <= 0 && Math.abs(speed) > 5.0) {
            let hitCar = Boolean(trafficCrowd?.checkPlayerHit(nextX, carY, nextZ, 2.38));
            if (!hitCar) {
              for (let ti = 0; ti < heroTrafficActive; ti++) {
                if (!traffic[ti].rig.root.visible) continue;
                const tPos = traffic[ti].rig.root.position;
                if (Math.abs(tPos.y - carY) > 3.0) continue;
                if (Math.hypot(tPos.x - nextX, tPos.z - nextZ) < 2.45) {
                  hitCar = true;
                  break;
                }
              }
            }
            if (hitCar) {
              hitCooldown = 2.4;
              speed *= -0.32;
              void playTorontoSfx('crash');
              const loss = accidentSettingsRef.current.carHitRespectLoss;
              setRespect((r) => Math.max(0, r - loss));
              if (accidentSettingsRef.current.policeEnabled && !policeActiveRef.current) {
                startPoliceChase();
              } else {
                showToastRef.current('VEHICLE COLLISION', `-${loss} Social Points`, 'warn');
              }
            }
          }

          if (pedHitCooldown <= 0 && Math.abs(speed) > 2.8 && carY < 2.2) {
            const bumped = findNearestPed(nextX, nextZ, 2.2);
            if (bumped) {
              pedHitCooldown = 3.5;
              speed *= 0.08;
              bumped.startleTimer = 1.4;
              setRespect((r) => Math.max(0, r - 10));
              void playTorontoSfx('crash');
              if (accidentSettingsRef.current.pedStoryEnabled) {
                setPedStory(PED_ACCIDENT_STORY.start);
                setActiveNpc(null);
              } else {
                showToastRef.current('PEDESTRIAN BUMP', '-10 Social Points', 'warn');
              }
            }
          }
        }

        carX = nextX;
        carZ = nextZ;
        carAnchor.position.set(carX, carY, carZ);
        carAnchor.rotation.set(carPitch, carYaw, steer * -0.025, 'YXZ');
        carRig.setSteer(steerAngle);
        carRig.spinWheels(stepDist);
      } else {
        const moveF =
          (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
          (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
        const turn =
          (keys.has('a') || keys.has('arrowleft') ? 1 : 0) -
          (keys.has('d') || keys.has('arrowright') ? 1 : 0);
        footYaw += turn * 2.85 * dt;
        const walkVel = moveF * 7.2;
        footX += Math.sin(footYaw) * walkVel * dt;
        footZ += Math.cos(footYaw) * walkVel * dt;

        let targetGroundY = 0.62;
        if (corridors.length > 0) {
          const snapped = clampToCorridors(footX, footZ, footY, corridors);
          if (snapped && !snapped.clamped) {
            targetGroundY = snapped.y;
            streetName = snapped.seg.name || 'Downtown Toronto';
          }
        }
        if (footY > targetGroundY + 0.18) {
          footVy -= 26 * dt;
          footY = Math.max(targetGroundY, footY + footVy * dt);
        } else {
          footVy = 0;
          footY = THREE.MathUtils.damp(footY, targetGroundY, 16, dt);
        }

        playerHuman.root.position.set(footX, footY, footZ);
        playerHuman.root.rotation.y = footYaw;
        if (moveTimer > 0) moveTimer = Math.max(0, moveTimer - dt);
        else activeMove = 'none';
        const progress = moveDuration > 0 ? 1 - moveTimer / moveDuration : 0;
        playerHuman.animate(dt, Math.abs(walkVel), activeMove, progress);
      }

      // ── Update 200 Interactive Sidewalk Torontomans (obey crosswalk lights!) ──
      const refX = modeRef.current === 'foot' ? footX : carX;
      const refZ = modeRef.current === 'foot' ? footZ : carZ;

      for (const p of peds) {
        if (p.cooldown > 0) p.cooldown -= dt;
        if (p.spokenRecently > 0) p.spokenRecently -= dt;
        if (p.startleTimer > 0) p.startleTimer -= dt;

        const dx = refX - p.x;
        const dz = refZ - p.z;
        const dist = Math.hypot(dx, dz);

        if (
          modeRef.current === 'foot' &&
          dist < 6.5 &&
          ambientVoiceCooldown <= 0 &&
          p.spokenRecently <= 0 &&
          !activeNpcRef.current
        ) {
          ambientVoiceCooldown = 8.0;
          p.spokenRecently = 25;
          showSubtitleRef.current(p.profile.name, p.profile.ambientLine);
        }

        if (p.hostile && modeRef.current === 'foot') {
          if (dist > 1.5) {
            p.x += (dx / dist) * 4.4 * dt;
            p.z += (dz / dist) * 4.4 * dt;
            p.yaw = Math.atan2(dx, dz);
            p.human.root.position.set(p.x, p.y, p.z);
            p.human.root.rotation.y = p.yaw;
            p.human.animate(dt, 4.4, 'none', 0);
          } else {
            const npcSwing = p.cooldown > 1.05;
            p.human.animate(dt, 0, npcSwing ? 'hook' : 'none', npcSwing ? (1.4 - p.cooldown) / 0.35 : 0);
            if (p.cooldown <= 0) {
              p.cooldown = 1.45;
              setLife((prev) => {
                const next = Math.max(0, prev - 14);
                if (next <= 0) {
                  showToastRef.current('ST. MICHAEL’S HOSPITAL', 'Discharged with 100 HP', 'neutral');
                  footX = carX;
                  footZ = carZ;
                  p.hostile = false;
                  return 100;
                }
                return next;
              });
            }
          }
        } else if (p.startleTimer > 0) {
          // Turn toward horn & hop slightly
          p.yaw = Math.atan2(dx, dz);
          p.human.root.position.set(p.x, p.y + Math.sin(p.startleTimer * 16) * 0.14, p.z);
          p.human.root.rotation.y = p.yaw;
          p.human.animate(dt, 0, 'none', 0);
        } else if (p.walkSpeed > 0) {
          const c = p.corridor;
          const cdx = c.bx - c.ax;
          const cdz = c.bz - c.az;
          const clen = Math.hypot(cdx, cdz) || 1;
          const axis = axisOfVector(cdx, cdz);

          let walking = true;
          if (p.t > 0.88 && p.dir > 0 && c.endIntersection !== undefined) {
            const st = getDirectionSignal(c.endIntersection, elapsedSec, axis);
            if (!st.isStopSign && !st.pedWalk) walking = false;
          } else if (p.t < 0.12 && p.dir < 0 && c.startIntersection !== undefined) {
            const st = getDirectionSignal(c.startIntersection, elapsedSec, axis);
            if (!st.isStopSign && !st.pedWalk) walking = false;
          }

          if (walking) {
            const nextT = Math.max(0.05, Math.min(0.95, p.t + ((p.walkSpeed * dt) / clen) * p.dir));
            const nx = c.ax + cdx * nextT + (-cdz / clen) * p.side * p.edgeOffset;
            const nz = c.az + cdz * nextT + (cdx / clen) * p.side * p.edgeOffset;
            if (!isSafeSidewalkPoint(nx, nz, groundCorridors, intersections, 0.65)) {
              p.dir = p.dir === 1 ? -1 : 1;
            } else {
              p.t = nextT;
              if (p.t >= 0.95) p.dir = -1;
              else if (p.t <= 0.05) p.dir = 1;
            }
          }
          p.x = c.ax + cdx * p.t + (-cdz / clen) * p.side * p.edgeOffset;
          p.z = c.az + cdz * p.t + (cdx / clen) * p.side * p.edgeOffset;
          p.yaw = Math.atan2(cdx * p.dir, cdz * p.dir);
          p.human.root.position.set(p.x, p.y, p.z);
          p.human.root.rotation.y = p.yaw;
          p.human.animate(dt, walking ? p.walkSpeed : 0, 'none', 0);
        } else {
          p.human.animate(dt, 0, 'none', 0);
        }
      }

      // ── Update Toronto Police Pursuit Cruiser ──
      if (policeActiveRef.current) {
        if (!accidentSettingsRef.current.policeEnabled) {
          clearPoliceChase();
        } else {
          policeElapsed += dt;
          policeTimeLeft -= dt;
          const chaseTargetX = modeRef.current === 'foot' ? footX : carX;
          const chaseTargetZ = modeRef.current === 'foot' ? footZ : carZ;
          const chaseTargetY = modeRef.current === 'driving' && carY > 4.5 ? carY : 0.62;
          const pdx = chaseTargetX - policeX;
          const pdz = chaseTargetZ - policeZ;
          const pDist = Math.hypot(pdx, pdz);
          if (pDist > 1) {
            const pSpeed = 19.2;
            policeX += (pdx / pDist) * pSpeed * dt;
            policeZ += (pdz / pDist) * pSpeed * dt;
            policeYaw = Math.atan2(pdx, pdz);
          }
          policeY = THREE.MathUtils.damp(policeY, chaseTargetY, 8, dt);
          policeCruiser.root.position.set(policeX, policeY, policeZ);
          policeCruiser.root.rotation.y = policeYaw;
          policeCruiser.spinWheels(19.2 * dt);

          const flash = Math.floor(elapsedSec * 10) % 2 === 0;
          redLightMat.color.set(flash ? '#ff2a2a' : '#450a0a');
          blueLightMat.color.set(flash ? '#172554' : '#3b82f6');

          if (policeElapsed > 2.5 && pDist < 8.5) {
            const fine = accidentSettingsRef.current.escapeFineCad;
            const dem = accidentSettingsRef.current.escapeDemerits;
            clearPoliceChase();
            speed = 0;
            setCash((c) => Math.max(0, c - fine));
            addDemeritsRef.current(dem, 'Busted by Toronto Police');
            showToastRef.current(
              'BUSTED BY POLICE',
              `-$${fine} CAD & +${dem} demerit points`,
              'warn'
            );
          } else if (policeTimeLeft <= 0 || (policeElapsed > 6 && pDist > 140)) {
            const fine = accidentSettingsRef.current.escapeFineCad;
            const dem = accidentSettingsRef.current.escapeDemerits;
            clearPoliceChase();
            setCash((c) => Math.max(0, c - fine));
            addDemeritsRef.current(dem, 'Evaded Police');
            showToastRef.current(
              'ESCAPED PURSUIT',
              `Plate logged: -$${fine} CAD & +${dem} demerits`,
              'warn'
            );
          }
        }
      }

      // ── Dynamic Camera Choreography + Sky/Sun Tracking ──
      const targetX = modeRef.current === 'driving' ? carX : footX;
      const targetY = modeRef.current === 'driving' ? carY + 1.4 : footY + 1.55;
      const targetZ = modeRef.current === 'driving' ? carZ : footZ;
      const targetYaw = modeRef.current === 'driving' ? carYaw : footYaw;
      const camMode = CAMERA_MODES[camIdxRef.current];

      // Subtle dynamic FOV widening at high highway speed
      const speedKmhNow = modeRef.current === 'driving' ? Math.abs(speed) * 3.6 : 0;
      const targetFov = modeRef.current === 'driving' ? 60 + Math.min(14, speedKmhNow * 0.08) : 60;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 4, dt);
        camera.updateProjectionMatrix();
      }

      if (camMode === 'HOOD') {
        camera.position.set(targetX, targetY + 0.52, targetZ);
        _camLook.set(
          targetX + Math.sin(targetYaw) * 32,
          targetY + 0.15,
          targetZ + Math.cos(targetYaw) * 32
        );
        camera.lookAt(_camLook);
      } else if (camMode === 'ORBIT') {
        _camTarget.set(targetX - 10, targetY + 34, targetZ + 32);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTarget.x, 4.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTarget.y, 4.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTarget.z, 4.5, dt);
        camera.lookAt(targetX, targetY, targetZ);
      } else {
        const dist = modeRef.current === 'foot' ? 7.0 : modeRef.current === 'ttc' ? 19.5 : 13.0;
        const height = modeRef.current === 'foot' ? 2.8 : modeRef.current === 'ttc' ? 6.8 : 4.9;
        _camTarget.set(
          targetX - Math.sin(targetYaw) * dist,
          targetY + height,
          targetZ - Math.cos(targetYaw) * dist
        );
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTarget.x, 6.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTarget.y, 6.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTarget.z, 6.5, dt);
        _camLook.set(
          targetX + Math.sin(targetYaw) * 8,
          targetY + 0.6,
          targetZ + Math.cos(targetYaw) * 8
        );
        camera.lookAt(_camLook);
      }

      // Keep sky dome & directional sun shadow frustum centered around player
      sky.updateCenter(targetX, targetZ, elapsedSec);
      const sunDir = getSunDirection(tod);
      sun.position.set(targetX + sunDir.x * 200, Math.max(45, sunDir.y * 220), targetZ + sunDir.z * 200);
      sun.target.position.set(targetX, 0, targetZ);

      // Animate 3D GPS Waypoint / Gig Beacon
      const beaconTarget = activeGigRef.current
        ? { x: activeGigRef.current.targetX, z: activeGigRef.current.targetZ }
        : waypointRef.current;
      if (beaconTarget) {
        beaconGroup.visible = true;
        beaconGroup.position.set(beaconTarget.x, 0, beaconTarget.z);
        const pulse = 1 + Math.sin(elapsedSec * 4) * 0.14;
        beaconRing.scale.set(pulse, pulse, 1);
      } else {
        beaconGroup.visible = false;
      }

      renderer.render(scene, camera);

      hudTimer += dt;
      if (hudTimer >= 0.09) {
        hudTimer = 0;
        drawMinimap(targetX, targetZ, targetYaw, elapsedSec);

        if (policeActiveRef.current) {
          setPoliceTimer(Math.max(0, Math.ceil(policeTimeLeft)));
          setPoliceDist(Math.round(Math.hypot(targetX - policeX, targetZ - policeZ)));
        }

        // Nearby enterable ground-floor storefront detection
        let closestStore: TorontoStorefront | null = null;
        let closestStoreD = 18;
        for (const st of TORONTO_STOREFRONTS) {
          const d = Math.hypot(st.x - targetX, st.z - targetZ);
          if (d < closestStoreD) {
            closestStoreD = d;
            closestStore = st;
          }
        }
        if (closestStore?.id !== nearbyStoreRef.current?.id) {
          nearbyStoreRef.current = closestStore;
          setNearbyStore(closestStore);
        }

        // Nearby personal gold-halo car prompt while walking
        let closestCar: { id: VehicleId; label: string } | null = null;
        if (modeRef.current === 'foot') {
          let bestD = 8.5;
          for (const pc of personalCars) {
            const d = Math.hypot(pc.x - targetX, pc.z - targetZ);
            if (d < bestD) {
              bestD = d;
              closestCar = { id: pc.id, label: PLAYER_VEHICLES[pc.id].label };
            }
          }
        }
        if (closestCar?.id !== nearbyPersonalCarRef.current?.id) {
          nearbyPersonalCarRef.current = closestCar;
          setNearbyPersonalCar(closestCar);
        }

        // Delivery gig progress, payout & auto-chain when Delivery Driver shift is ON
        const gig = activeGigRef.current;
        if (gig) {
          const dGig = Math.hypot(gig.targetX - targetX, gig.targetZ - targetZ);
          if (dGig < 16) {
            activeGigRef.current = null;
            setActiveGig(null);
            setGigDistM(null);
            setDeliveriesDone((n) => n + 1);
            setCash((prev) => prev + gig.payout);
            setRespect((prev) => Math.min(100, prev + 6));
            showToastRef.current(
              'DELIVERY COMPLETE',
              `+$${gig.payout} CAD · +6 Respect${onShiftRef.current ? ' · Next order incoming' : ''}`,
              'good'
            );
            if (onShiftRef.current) {
              if (autoAssignTimerRef.current) window.clearTimeout(autoAssignTimerRef.current);
              autoAssignTimerRef.current = window.setTimeout(() => {
                if (onShiftRef.current && !activeGigRef.current) {
                  assignDeliveryRef.current();
                }
              }, 1400);
            }
          } else {
            setGigDistM(Math.round(dGig));
          }
        } else if (waypointRef.current) {
          if (Math.hypot(waypointRef.current.x - targetX, waypointRef.current.z - targetZ) < 16) {
            showToastRef.current('ARRIVED', waypointRef.current.label, 'good');
            waypointRef.current = null;
            setWaypoint(null);
          }
        }

        const kmh =
          modeRef.current === 'driving'
            ? Math.abs(speed) * 3.6
            : modeRef.current === 'ttc' && boardedTtc
              ? boardedTtc.speed * 3.6
              : 0;
        setHud({
          speedKmh: kmh,
          speedLimit,
          streetName,
          approachingSignal,
          gear:
            modeRef.current === 'ttc'
              ? boardedTtc?.kind === 'bus'
                ? 'BUS'
                : 'TTC'
              : modeRef.current === 'foot'
                ? 'FT'
                : speed < -0.5
                  ? 'R'
                  : kmh < 1
                    ? 'P'
                    : `D${Math.min(6, Math.floor(kmh / 32) + 1)}`,
        });
      }

      if (isSoftwareGl) afterDraw(tick);
      else rafId = requestAnimationFrame(tick);
    };

    if (isSoftwareGl) rafId = requestAnimationFrame(tick);
    else rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      trafficCrowd?.dispose();
      gtaHubs?.dispose();
      storeInterior.dispose();
      cityDispose?.();
      carHaloGeo.dispose();
      carHaloMat.dispose();
      npcHaloGeo.dispose();
      npcHaloMat.dispose();
      if (autoAssignTimerRef.current) window.clearTimeout(autoAssignTimerRef.current);
      barBase.geometry.dispose();
      (barBase.material as THREE.Material).dispose();
      redBulb.geometry.dispose();
      blueBulb.geometry.dispose();
      redLightMat.dispose();
      blueLightMat.dispose();
      assetPack?.dispose();
      sky.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b0e13]">
      <div ref={mountRef} className="h-full w-full" />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0e13] text-zinc-200">
          <div className="text-center">
            <div className="font-display text-2xl font-semibold">Graphics Context Paused</div>
            <p className="mt-1 text-sm text-zinc-400">Restoring the Toronto skyline…</p>
          </div>
        </div>
      )}

      {isLoading && (
        <LoadingScreen
          ready={mapReady}
          onSkip={() => {
            loadingRef.current = false;
            setIsLoading(false);
          }}
        />
      )}

      {policeActive && (
        <div className="pointer-events-none fixed top-20 left-1/2 z-30 flex -translate-x-1/2 items-center gap-4 rounded-xl border border-red-500/60 bg-[#0d131d]/95 px-5 py-2.5 text-zinc-100 shadow-2xl">
          <div className="h-2.5 w-2.5 rounded-full bg-red-500 animate-ping" />
          <div className="text-center">
            <div className="font-display text-sm font-bold tracking-wider text-white">
              TORONTO POLICE PURSUIT
            </div>
            <div className="text-[11px] text-zinc-300 tabular-nums">
              {policeTimer}s remaining · Cruiser {policeDist ?? '--'}m away · Escape penalty: -${accidentSettings.escapeFineCad} & +{accidentSettings.escapeDemerits} pts
            </div>
          </div>
          <div className="h-2.5 w-2.5 rounded-full bg-blue-500 animate-ping" />
        </div>
      )}

      <SimControlsHud
        timeOfDay={timeOfDay}
        onSelectTime={setTimeOfDay}
        speedKmh={hud.speedKmh}
        speedLimit={hud.speedLimit}
        streetName={hud.streetName}
        gear={hud.gear}
        cameraMode={CAMERA_MODES[camIdx]}
        showMinimap={showMinimap}
        minimapRef={minimapRef}
        life={life}
        respect={respect}
        cash={cash}
        demerits={demerits}
        impoundSec={impoundSec}
        streak={streak}
        mode={mode}
        approachingSignal={hud.approachingSignal}
        nearbyStore={nearbyStore}
        onEnterStore={(st) => {
          setOpenStore(st);
          setActiveNpc(null);
        }}
        nearbyPersonalCarLabel={nearbyPersonalCar?.label ?? null}
        onBoardPersonalCar={() => boardPersonalCarRef.current()}
        activeGig={activeGig}
        gigDistM={gigDistM}
        onShift={onShift}
        onSetWaypoint={(x, z, label) => {
          setWaypoint({ x, z, label });
          showToast('GPS SET', `Follow gold beacon to ${label}`, 'neutral');
        }}
        toast={policeActive ? null : toast}
        onTogglePhone={() => setPhoneOpen((v) => !v)}
        phoneOpen={phoneOpen}
        trafficDensity={trafficDensity}
        onChangeTrafficDensity={setTrafficDensity}
        insideStore={Boolean(openStore)}
        onTeleportHub={(hub) => teleportHubRef.current(hub)}
        minimapMode={minimapMode}
        onToggleMinimapMode={() => setMinimapMode((m) => (m === 'city' ? 'gta' : 'city'))}
      />

      <CityPhone
        open={phoneOpen}
        onClose={() => setPhoneOpen(false)}
        cash={cash}
        respect={respect}
        demerits={demerits}
        impoundSec={impoundSec}
        trafficDensity={trafficDensity}
        onChangeTrafficDensity={setTrafficDensity}
        onShift={onShift}
        onToggleShift={toggleShift}
        deliveriesDone={deliveriesDone}
        activeGig={activeGig}
        gigDistM={gigDistM}
        onNewDelivery={assignRandomDelivery}
        personalCars={personalCarsState}
        onRepaintCar={(id, hex) => repaintPersonalCarRef.current(id, hex)}
        onSetWaypoint={(x, z, label) => {
          setWaypoint({ x, z, label });
          showToast('GPS SET', `Follow gold beacon to ${label}`, 'neutral');
        }}
        onOpenRules={() => setShowRulesDrawer(true)}
        onRevTest={() => void playTorontoSfx('rev')}
        onHornTest={() => actionQueueRef.current.push('horn')}
      />

      {/* Pedestrian Collision Branching Help Story */}
      {pedStory && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-amber-400/60 bg-[#0d131d] text-zinc-100 shadow-2xl">
            <div className="border-b border-white/10 bg-amber-500/10 px-5 py-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-amber-400">
                {pedStory.speaker}
              </div>
              <h2 className="mt-0.5 font-display text-2xl font-bold text-white">{pedStory.title}</h2>
            </div>
            <div className="p-5">
              <p className="text-sm leading-relaxed text-zinc-200">{pedStory.prompt}</p>
              <div className="mt-4 flex flex-col gap-2">
                {pedStory.choices.map((ch) => (
                  <button
                    key={ch.key}
                    type="button"
                    onClick={() => handleStoryChoice(ch)}
                    className="flex items-start justify-between gap-3 border border-zinc-700 bg-zinc-900/80 px-3.5 py-2.5 text-left text-xs transition-colors hover:border-amber-400 hover:bg-zinc-800 cursor-pointer"
                  >
                    <span>
                      <span className="mr-2 font-bold text-amber-400">[{ch.key}]</span>
                      {ch.label}
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-zinc-400">
                      {ch.respectDelta >= 0 ? `+${ch.respectDelta}` : ch.respectDelta} Rep
                      {ch.cashDelta !== 0 ? ` · ${ch.cashDelta}$` : ''}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Key [7] Accident Logic, Police Rules & Recovery Settings Drawer */}
      {showRulesDrawer && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-white/15 bg-[#0d131d] text-zinc-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 bg-[#131b29] px-5 py-4">
              <div>
                <h2 className="font-display text-xl font-bold text-white">Accident &amp; Police Rules</h2>
                <p className="text-[11px] text-zinc-400">Toggle with key [7] at any time</p>
              </div>
              <button
                type="button"
                onClick={() => setShowRulesDrawer(false)}
                className="rounded-md px-2 py-1 font-mono text-xs text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                ESC
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              {(
                [
                  ['enabled', 'Vehicle & Pedestrian Accidents'],
                  ['policeEnabled', 'Toronto Police Pursuit on Hits'],
                  ['pedStoryEnabled', 'Stop & Help Pedestrian Story'],
                  ['strictSpeeding', 'Speeding Ticket Enforcement'],
                ] as const
              ).map(([key, label]) => {
                const on = accidentSettings[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      setAccidentSettings((prev) => ({ ...prev, [key]: !prev[key] }))
                    }
                    className="flex w-full items-center justify-between border border-zinc-800 bg-zinc-900/70 px-3.5 py-2.5 text-left hover:border-zinc-600 cursor-pointer"
                  >
                    <span className="text-zinc-200">{label}</span>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-bold ${
                        on ? 'bg-emerald-700 text-white' : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {on ? 'ON' : 'OFF'}
                    </span>
                  </button>
                );
              })}

              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="border border-zinc-800 bg-zinc-900/50 p-2 text-center">
                  <div className="text-[10px] text-zinc-400">Car Hit Rep</div>
                  <div className="mt-1 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setAccidentSettings((p) => ({
                          ...p,
                          carHitRespectLoss: Math.max(0, p.carHitRespectLoss - 5),
                        }))
                      }
                      className="px-1.5 bg-zinc-800 hover:bg-zinc-700 cursor-pointer"
                    >
                      -
                    </button>
                    <span className="font-bold tabular-nums">-{accidentSettings.carHitRespectLoss}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAccidentSettings((p) => ({
                          ...p,
                          carHitRespectLoss: Math.min(50, p.carHitRespectLoss + 5),
                        }))
                      }
                      className="px-1.5 bg-zinc-800 hover:bg-zinc-700 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="border border-zinc-800 bg-zinc-900/50 p-2 text-center">
                  <div className="text-[10px] text-zinc-400">Escape Fine</div>
                  <div className="mt-1 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setAccidentSettings((p) => ({
                          ...p,
                          escapeFineCad: Math.max(0, p.escapeFineCad - 25),
                        }))
                      }
                      className="px-1.5 bg-zinc-800 hover:bg-zinc-700 cursor-pointer"
                    >
                      -
                    </button>
                    <span className="font-bold tabular-nums">${accidentSettings.escapeFineCad}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAccidentSettings((p) => ({
                          ...p,
                          escapeFineCad: Math.min(500, p.escapeFineCad + 25),
                        }))
                      }
                      className="px-1.5 bg-zinc-800 hover:bg-zinc-700 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="border border-zinc-800 bg-zinc-900/50 p-2 text-center">
                  <div className="text-[10px] text-zinc-400">Escape Pts</div>
                  <div className="mt-1 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setAccidentSettings((p) => ({
                          ...p,
                          escapeDemerits: Math.max(0, p.escapeDemerits - 1),
                        }))
                      }
                      className="px-1.5 bg-zinc-800 hover:bg-zinc-700 cursor-pointer"
                    >
                      -
                    </button>
                    <span className="font-bold tabular-nums">+{accidentSettings.escapeDemerits}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAccidentSettings((p) => ({
                          ...p,
                          escapeDemerits: Math.min(14, p.escapeDemerits + 1),
                        }))
                      }
                      className="px-1.5 bg-zinc-800 hover:bg-zinc-700 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex gap-2 border-t border-zinc-800 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setDemerits(0);
                    impoundRef.current = 0;
                    setImpoundSec(0);
                    clearPoliceChaseRef.current();
                    clearGraceRef.current = 3.0;
                    showToast('RECORD CLEARED', 'Walk to your gold-halo car & press F to drive', 'good');
                  }}
                  className="flex-1 bg-amber-500 px-3 py-2 font-bold text-zinc-950 hover:bg-amber-400 cursor-pointer"
                >
                  Clear Record &amp; Police
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowRulesDrawer(false);
                    setIsLoading(true);
                  }}
                  className="border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                >
                  Instructions
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Enterable 3D Storefront Docked Counter Panel (keeps 3D interior room visible!) */}
      {openStore && (
        <div className="fixed top-20 right-5 z-30 flex max-h-[calc(100vh-140px)] w-[320px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0d131d]/92 text-zinc-100 shadow-2xl backdrop-blur-md">
          <div className="flex items-start justify-between border-b border-white/10 bg-[#131b29]/90 px-4 py-3.5">
            <div>
              <div className="font-display text-xl font-bold tracking-wide text-white">
                {openStore.name}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-400">
                {openStore.street} · {openStore.tagline}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpenStore(null)}
              className="rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300 transition-colors hover:bg-emerald-600/35 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Exit [E]
            </button>
          </div>

          <div className="overflow-y-auto p-4">
            <div className="mb-2.5 flex items-center justify-between text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-zinc-400">
                At the Counter
              </span>
              <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                ${cash} CAD
              </span>
            </div>
            <div className="flex flex-col gap-2">
              {openStore.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => buyStoreItem(item)}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-zinc-900/75 px-3 py-2.5 text-left transition-colors hover:border-amber-400/60 hover:bg-zinc-800/80 cursor-pointer"
                >
                  <div>
                    <div className="font-display text-sm font-semibold text-zinc-100">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-zinc-400">{item.desc}</div>
                  </div>
                  <span className="font-mono text-sm font-bold text-amber-400 tabular-nums shrink-0">
                    ${item.price}
                  </span>
                </button>
              ))}
            </div>

            {openStore.gigLabel && openStore.gigPayout && (
              <div className="mt-3.5 border-t border-white/10 pt-3.5">
                <button
                  type="button"
                  onClick={() => acceptGig(openStore)}
                  className="flex w-full items-center justify-between rounded-xl bg-amber-500 px-3.5 py-2.5 text-left text-zinc-950 transition-colors hover:bg-amber-400 cursor-pointer"
                >
                  <div>
                    <div className="font-display text-sm font-bold tracking-wide">
                      {openStore.gigLabel}
                    </div>
                    <div className="text-[11px] font-medium text-zinc-900/80">
                      Delivery Gig · Follow gold beacon
                    </div>
                  </div>
                  <span className="font-mono text-sm font-bold tabular-nums">
                    +${openStore.gigPayout}
                  </span>
                </button>
              </div>
            )}

            <div className="mt-3 text-center text-[10px] text-zinc-500">
              Walk with WASD · Step through EXIT door or press E
            </div>
          </div>
        </div>
      )}

      {/* Clean Subtitle Bar (subtitles only — no TTS voices) */}
      {subtitle && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-30 max-w-lg -translate-x-1/2 rounded-xl border border-white/10 bg-[#0b0e13]/92 px-4 py-2 text-center text-sm text-zinc-100 shadow-lg backdrop-blur-sm">
          <span className="mr-2 font-display font-semibold tracking-wide text-amber-400">
            {subtitle.speaker}
          </span>
          <span>“{subtitle.text}”</span>
        </div>
      )}

      {/* Clean Street Conversation Card (positioned above speedometer) */}
      {activeNpc && (
        <div className="fixed bottom-28 right-5 z-30 w-80 overflow-hidden rounded-2xl border border-white/15 bg-[#0d131d]/95 p-4 text-sm text-zinc-100 shadow-2xl backdrop-blur-md">
          <div className="flex items-start justify-between border-b border-white/10 pb-2.5">
            <div>
              <div className="font-display text-lg font-semibold leading-tight tracking-wide">{activeNpc.name}</div>
              <div className="text-[11px] text-zinc-400">
                {activeNpc.spot}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveNpc(null)}
              className="rounded-md px-2 py-0.5 font-mono text-[11px] text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              ESC
            </button>
          </div>
          <div className="mt-2.5 flex flex-col gap-1.5">
            {activeNpc.options.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => applyChoice(opt)}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-900/70 px-3 py-2 text-left text-xs transition-colors hover:border-amber-400/50 hover:bg-zinc-800 cursor-pointer"
              >
                <span>
                  <span className="mr-1.5 font-mono font-semibold text-amber-400">{opt.key}</span>
                  {opt.label}
                </span>
                <span className={`font-mono text-[11px] tabular-nums shrink-0 ${opt.lifeDelta >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {opt.lifeDelta >= 0 ? `+${opt.lifeDelta}` : opt.lifeDelta}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
