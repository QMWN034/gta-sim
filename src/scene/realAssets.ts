import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface AssetManifestEntry {
  id: string;
  url: string;
  position?: [number, number, number];
  rotationDeg?: [number, number, number];
  scale?: number | [number, number, number];
  optional?: boolean;
}

export interface AssetManifest {
  version: number;
  region: string;
  hideProceduralBuildingsWhenLoaded?: boolean;
  groundTexture?: string;
  assets: AssetManifestEntry[];
}

export interface LoadedAssetPack {
  group: THREE.Group;
  loadedIds: string[];
  hideProceduralBuildings: boolean;
  dispose: () => void;
}

export async function loadAssetPack(manifestUrl = '/models/manifest.json'): Promise<LoadedAssetPack> {
  const group = new THREE.Group();
  group.name = 'RealAssetPack';

  const loadedIds: string[] = [];
  const disposableSet = new Set<{ dispose: () => void }>();
  const track = (d?: { dispose?: () => void } | null) => { if (d && typeof d.dispose === "function") disposableSet.add(d as { dispose: () => void }); };

  let manifest: AssetManifest | null = null;
  try {
    const res = await fetch(manifestUrl, { cache: 'no-store' });
    if (res.ok) manifest = (await res.json()) as AssetManifest;
  } catch {
    manifest = null;
  }

  if (!manifest) {
    return { group, loadedIds, hideProceduralBuildings: false, dispose: () => {} };
  }

  if (manifest.groundTexture) {
    try {
      const texRes = await fetch(manifest.groundTexture, { method: 'HEAD' });
      if (texRes.ok) {
        const loader = new THREE.TextureLoader();
        const tex = await new Promise<THREE.Texture>((resolve, reject) => {
          loader.load(manifest!.groundTexture!, resolve, undefined, reject);
        });
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        track(tex);

        const planeGeo = new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2);
        const planeMat = new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.95,
          polygonOffset: true,
          polygonOffsetFactor: -3,
        });
        track(planeGeo); track(planeMat);

        const groundOverlay = new THREE.Mesh(planeGeo, planeMat);
        groundOverlay.position.set(0, 0.08, 0);
        group.add(groundOverlay);
      }
    } catch {
      // Leave base ground plane untouched if texture isn't present yet
    }
  }

  const gltfLoader = new GLTFLoader();
  const entries = Array.isArray(manifest.assets) ? manifest.assets : [];

  await Promise.allSettled(
    entries.map(async (entry) => {
      try {
        const gltf = await gltfLoader.loadAsync(entry.url);
        const root = gltf.scene;

        const [px, py, pz] = entry.position ?? [0, 0, 0];
        const [rx, ry, rz] = entry.rotationDeg ?? [0, 0, 0];
        root.position.set(px, py, pz);
        root.rotation.set(
          THREE.MathUtils.degToRad(rx),
          THREE.MathUtils.degToRad(ry),
          THREE.MathUtils.degToRad(rz)
        );

        if (Array.isArray(entry.scale)) {
          root.scale.set(entry.scale[0], entry.scale[1], entry.scale[2]);
        } else if (typeof entry.scale === 'number') {
          root.scale.setScalar(entry.scale);
        }

        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = false;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (m && 'dispose' in m) track(m);
            }
            track(obj.geometry);
          }
        });

        group.add(root);
        loadedIds.push(entry.id);
      } catch {
        if (!entry.optional) {
          console.warn(`[realAssets] Failed to load required asset "${entry.id}" from ${entry.url}`);
        }
      }
    })
  );

  return {
    group,
    loadedIds,
    hideProceduralBuildings: Boolean(manifest.hideProceduralBuildingsWhenLoaded && loadedIds.length > 0),
    dispose: () => {
      for (const d of disposableSet) d.dispose();
    },
  };
}
