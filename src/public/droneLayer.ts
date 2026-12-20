import * as THREE from 'three';
import * as maplibregl from 'maplibre-gl';
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl';

export type DronePose = {
  id: string;
  lng: number;
  lat: number;
  alt: number;
  heading: number;
  color: string;
  failed: boolean;
  selected: boolean;
};

function makeDrone(color: string): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.45, 1.6),
    new THREE.MeshLambertMaterial({ color }),
  );
  group.add(body);
  const armMat = new THREE.MeshLambertMaterial({ color: '#0f172a' });
  const rotorMat = new THREE.MeshLambertMaterial({ color: '#e2e8f0' });
  const offsets: Array<[number, number]> = [[1.3, 1.3], [1.3, -1.3], [-1.3, 1.3], [-1.3, -1.3]];
  for (const [x, z] of offsets) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.16), armMat);
    arm.position.set(x * 0.45, 0, z * 0.45);
    arm.rotation.y = Math.atan2(z, x);
    group.add(arm);
    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.04, 12), rotorMat);
    rotor.position.set(x, 0.28, z);
    rotor.name = 'rotor';
    group.add(rotor);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 8), new THREE.MeshLambertMaterial({ color: '#f8fafc' }));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.1, 1.1);
  group.add(nose);
  group.traverse((child) => {
    child.frustumCulled = false;
  });
  return group;
}

function mercatorMatrix(pose: DronePose, ground: number): THREE.Matrix4 {
  const merc = maplibregl.MercatorCoordinate.fromLngLat([pose.lng, pose.lat], ground + Math.max(pose.alt, 1.5));
  const scale = merc.meterInMercatorCoordinateUnits() * 7 * (pose.selected ? 1.15 : 1);
  return new THREE.Matrix4()
    .makeTranslation(merc.x, merc.y, merc.z)
    .scale(new THREE.Vector3(scale, -scale, scale))
    .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2))
    .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, 1, 0), (-pose.heading * Math.PI) / 180));
}

export function createDroneLayer(getPoses: () => DronePose[], quality: 'low' | 'normal' | 'high'): CustomLayerInterface & { setMap: (map: MapLibreMap) => void } {
  let map: MapLibreMap | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.Camera | null = null;
  const models = new Map<string, THREE.Group>();

  return {
    id: 'teams-drones',
    type: 'custom',
    renderingMode: '3d',
    setMap(next) { map = next; },
    onAdd(_map, gl) {
      scene = new THREE.Scene();
      camera = new THREE.Camera();
      scene.add(new THREE.AmbientLight(0xffffff, 0.9));
      const sun = new THREE.DirectionalLight(0xffffff, 0.85);
      sun.position.set(0, -70, 100);
      scene.add(sun);
      const fill = new THREE.DirectionalLight(0xffffff, 0.45);
      fill.position.set(0, 70, 100);
      scene.add(fill);
      renderer = new THREE.WebGLRenderer({ canvas: _map.getCanvas(), context: gl as WebGLRenderingContext, antialias: quality !== 'low' });
      renderer.autoClear = false;
    },
    render(_gl, options: CustomRenderMethodInput) {
      if (!renderer || !scene || !camera || !map) return;
      const poses = getPoses();
      const live = new Set(poses.map((pose) => pose.id));
      for (const [id, model] of models) {
        if (!live.has(id)) {
          scene.remove(model);
          models.delete(id);
        }
      }
      const spin = quality === 'low' ? 0 : performance.now() / 40;
      const projection = options.defaultProjectionData?.mainMatrix ?? options.modelViewProjectionMatrix;
      const base = new THREE.Matrix4().fromArray(Array.from(projection as ArrayLike<number>));
      for (const model of models.values()) model.visible = false;
      for (const pose of poses) {
        let model = models.get(pose.id);
        const color = pose.failed ? '#ef4444' : pose.color;
        if (!model) {
          model = makeDrone(color);
          models.set(pose.id, model);
          scene.add(model);
        }
        model.visible = true;
        model.traverse((child) => {
          if (child instanceof THREE.Mesh && child.name !== 'rotor' && child.material instanceof THREE.MeshLambertMaterial && child.geometry instanceof THREE.BoxGeometry) {
            child.material.color.set(color);
          }
          if (child.name === 'rotor') child.rotation.y = spin;
        });
        const ground = map.queryTerrainElevation([pose.lng, pose.lat]) ?? 0;
        camera.projectionMatrix = base.clone().multiply(mercatorMatrix(pose, ground));
        camera.projectionMatrixInverse = camera.projectionMatrix.clone().invert();
        renderer.resetState();
        renderer.render(scene, camera);
        model.visible = false;
      }
      for (const model of models.values()) model.visible = true;
      if (quality !== 'low') map.triggerRepaint();
    },
    onRemove() {
      models.clear();
      renderer?.dispose();
      renderer = null;
      scene = null;
    },
  };
}
