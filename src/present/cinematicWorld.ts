import * as THREE from 'three';
import type { SimSnapshot } from '../sim/engine';
import { colorOf } from '../public/SimMap';

const ORIGIN = { lat: 37.5018, lng: 127.003 };

export type CinematicView = {
  snap: SimSnapshot | null;
  scene: number;
  reveal: number;
  winnerId: string | null;
  lostId: string | null;
};

function toLocal(lat: number, lng: number): { x: number; z: number } {
  const x = (lng - ORIGIN.lng) * 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
  const z = -(lat - ORIGIN.lat) * 111_320;
  return { x, z };
}

function terrainHeight(x: number, z: number): number {
  return (
    Math.sin(x * 0.012) * 16
    + Math.cos(z * 0.01) * 12
    + Math.sin((x + z) * 0.006) * 10
    + Math.cos(x * 0.03) * 3
  );
}

function makeDrone(color: string): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 1.6, 5.2),
    new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.38, emissive: color, emissiveIntensity: 0.18 }),
  );
  body.name = 'body';
  group.add(body);
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(1.3, 3.2, 8),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.2, roughness: 0.4 }),
  );
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 3.6;
  group.add(nose);
  const armMat = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.4, roughness: 0.45 });
  const rotorMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.1, roughness: 0.3, transparent: true, opacity: 0.85 });
  for (const [x, z] of [[4.4, 4.4], [4.4, -4.4], [-4.4, 4.4], [-4.4, -4.4]] as Array<[number, number]>) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.35, 0.45), armMat);
    arm.position.set(x * 0.45, 0.2, z * 0.45);
    arm.rotation.y = Math.atan2(x, z);
    group.add(arm);
    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.12, 16), rotorMat);
    rotor.position.set(x, 0.7, z);
    rotor.name = 'rotor';
    group.add(rotor);
  }
  const lamp = new THREE.PointLight(color, 1.4, 28);
  lamp.position.y = 1.2;
  lamp.name = 'lamp';
  group.add(lamp);
  const scan = new THREE.Mesh(
    new THREE.RingGeometry(6, 16, 28),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
  );
  scan.rotation.x = -Math.PI / 2;
  scan.position.y = -2;
  scan.name = 'scan';
  group.add(scan);
  return group;
}

export function createCinematicWorld(canvas: HTMLCanvasElement, quality: 'low' | 'normal') {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1 : 1.6));
  renderer.setClearColor('#050814', 1);
  renderer.shadowMap.enabled = quality !== 'low';

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#050814', 280, 920);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.5, 2400);
  camera.position.set(0, 180, 320);

  scene.add(new THREE.AmbientLight('#9fb7d6', 0.55));
  const key = new THREE.DirectionalLight('#dbeafe', 1.15);
  key.position.set(-80, 160, 60);
  key.castShadow = quality !== 'low';
  scene.add(key);
  const rim = new THREE.DirectionalLight('#22d3ee', 0.45);
  rim.position.set(90, 40, -70);
  scene.add(rim);

  const terrainGeo = new THREE.PlaneGeometry(860, 860, quality === 'low' ? 48 : 84, quality === 'low' ? 48 : 84);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    pos.setY(i, terrainHeight(pos.getX(i), pos.getZ(i)));
  }
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({ color: '#102033', metalness: 0.15, roughness: 0.82, flatShading: quality === 'low' }),
  );
  terrain.receiveShadow = true;
  scene.add(terrain);

  const grid = new THREE.GridHelper(860, quality === 'low' ? 22 : 36, '#155e75', '#0f2740');
  grid.position.y = 0.4;
  scene.add(grid);

  const contourMat = new THREE.LineBasicMaterial({ color: '#67e8f9', transparent: true, opacity: 0.28 });
  for (let level = -10; level <= 28; level += 8) {
    const points: THREE.Vector3[] = [];
    for (let a = 0; a <= 64; a += 1) {
      const t = (a / 64) * Math.PI * 2;
      const radius = 90 + level * 4;
      const x = Math.cos(t) * radius;
      const z = Math.sin(t) * radius * 0.82;
      points.push(new THREE.Vector3(x, terrainHeight(x, z) + 0.8, z));
    }
    scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), contourMat));
  }

  const zoneGroup = new THREE.Group();
  const cellGroup = new THREE.Group();
  const trailGroup = new THREE.Group();
  const linkGroup = new THREE.Group();
  scene.add(zoneGroup, cellGroup, trailGroup, linkGroup);

  const drones = new Map<string, THREE.Group>();
  const camGoal = { pos: new THREE.Vector3(0, 180, 320), look: new THREE.Vector3(0, 8, 0) };
  const look = new THREE.Vector3(0, 8, 0);

  const resize = () => {
    const width = canvas.clientWidth || 1;
    const height = canvas.clientHeight || 1;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };

  const clearGroup = (group: THREE.Group) => {
    while (group.children.length) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((node) => {
        if (node instanceof THREE.Mesh || node instanceof THREE.Line) {
          node.geometry.dispose();
          const material = node.material;
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material.dispose();
        }
      });
    }
  };

  const updateZones = (snap: SimSnapshot, sceneIndex: number) => {
    clearGroup(zoneGroup);
    if (sceneIndex < 1) return;
    snap.partitions.forEach((part, index) => {
      const shape = new THREE.Shape();
      part.path.forEach((point, pointIndex) => {
        const local = toLocal(point.lat, point.lng);
        if (pointIndex === 0) shape.moveTo(local.x, -local.z);
        else shape.lineTo(local.x, -local.z);
      });
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      const lost = snap.drones.some((drone) => drone.partitionId === part.id && (drone.lost || drone.fault));
      const color = lost && sceneIndex >= 5 ? '#ef4444' : colorOf(index);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: sceneIndex >= 3 ? 0.22 : 0.1, side: THREE.DoubleSide }));
      mesh.position.y = 2.2;
      zoneGroup.add(mesh);
    });
  };

  const updateCells = (snap: SimSnapshot, sceneIndex: number) => {
    clearGroup(cellGroup);
    if (sceneIndex < 4) return;
    for (const cell of snap.cells) {
      if (cell.state !== 'photographed' && cell.state !== 'confirmed' && cell.state !== 'reviewing') continue;
      const a = toLocal(cell.south, cell.west);
      const b = toLocal(cell.north, cell.east);
      const w = Math.abs(b.x - a.x);
      const d = Math.abs(b.z - a.z);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.max(2, w * 0.86), Math.max(2, d * 0.86)),
        new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.34 }),
      );
      mesh.rotation.x = -Math.PI / 2;
      const cx = (a.x + b.x) / 2;
      const cz = (a.z + b.z) / 2;
      mesh.position.set(cx, terrainHeight(cx, cz) + 1.4, cz);
      cellGroup.add(mesh);
    }
  };

  const updateLinks = (view: CinematicView) => {
    clearGroup(linkGroup);
    const snap = view.snap;
    if (!snap || view.scene < 6 || view.scene > 7) return;
    const lost = snap.drones.find((drone) => drone.id === view.lostId) ?? snap.drones.find((drone) => drone.lost || drone.fault);
    const part = snap.partitions.find((item) => item.id === (lost?.partitionId ?? snap.partitions[0]?.id)) ?? snap.partitions[0];
    if (!part) return;
    const target = toLocal(part.center.lat, part.center.lng);
    for (const drone of snap.drones) {
      if (drone.lost || drone.fault) continue;
      const from = toLocal(drone.lat, drone.lng);
      const selected = drone.id === view.winnerId;
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(from.x, drone.alt + 8, from.z),
        new THREE.Vector3(target.x, 18, target.z),
      ]);
      linkGroup.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: selected ? '#f8fafc' : '#67e8f9', transparent: true, opacity: selected ? 0.95 : 0.35 })));
    }
  };

  const frame = (view: CinematicView, dt: number) => {
    const snap = view.snap;
    terrain.visible = view.reveal > 0.08;
    grid.visible = view.reveal > 0.04;
    terrain.scale.y = Math.max(0.02, Math.min(1, view.reveal));
    grid.position.y = 0.4 * terrain.scale.y;
    if (snap) {
      updateZones(snap, view.scene);
      updateCells(snap, view.scene);
      updateLinks(view);
      const live = new Set(snap.drones.map((drone) => drone.id));
      for (const [id, model] of drones) {
        if (!live.has(id)) {
          scene.remove(model);
          drones.delete(id);
        }
      }
      snap.drones.forEach((drone, index) => {
        let model = drones.get(drone.id);
        const failed = drone.lost || drone.fault;
        const color = failed ? '#ef4444' : colorOf(index);
        if (!model) {
          model = makeDrone(color);
          drones.set(drone.id, model);
          scene.add(model);
        }
        const local = toLocal(drone.lat, drone.lng);
        const ground = terrainHeight(local.x, local.z);
        const lift = view.scene < 2 ? 1.5 : Math.max(drone.alt, drone.flying ? 8 : 2);
        model.position.set(local.x, ground + lift, local.z);
        model.rotation.y = THREE.MathUtils.degToRad(-drone.heading);
        model.visible = view.scene >= 2;
        model.traverse((child) => {
          if (child.name === 'rotor') child.rotation.y += dt * (failed ? 0 : 18);
          if (child.name === 'scan') child.visible = drone.flying && !failed && view.scene >= 4;
          if (child instanceof THREE.Mesh && child.name === 'body' && child.material instanceof THREE.MeshStandardMaterial) {
            child.material.color.set(color);
            child.material.emissive.set(color);
          }
        });
        if (drone.trail.length > 1 && view.scene >= 3) {
          const points = drone.trail.slice(-40).map((point) => {
            const p = toLocal(point.lat, point.lng);
            return new THREE.Vector3(p.x, terrainHeight(p.x, p.z) + Math.max(drone.alt, 6), p.z);
          });
          const existing = trailGroup.getObjectByName(drone.id);
          if (existing) trailGroup.remove(existing);
          const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(points),
            new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 }),
          );
          line.name = drone.id;
          trailGroup.add(line);
        }
      });
    }

    const focus = snap?.drones.find((drone) => drone.id === (view.lostId ?? view.winnerId)) ?? snap?.drones[0];
    const focusLocal = focus ? toLocal(focus.lat, focus.lng) : { x: 0, z: 0 };
    if (view.scene <= 1) {
      camGoal.pos.set(Math.sin(view.reveal * 1.4) * 40, 150, 340);
      camGoal.look.set(0, 10, 0);
    } else if (view.scene === 2) {
      camGoal.pos.set(focusLocal.x + 28, 26, focusLocal.z + 36);
      camGoal.look.set(focusLocal.x, 10, focusLocal.z);
    } else if (view.scene === 5 || view.scene === 6) {
      camGoal.pos.set(focusLocal.x + 46, 38, focusLocal.z + 52);
      camGoal.look.set(focusLocal.x, 8, focusLocal.z);
    } else if (view.scene === 4) {
      const heading = ((focus?.heading ?? 0) * Math.PI) / 180;
      camGoal.pos.set(focusLocal.x - Math.sin(heading) * 34, 28, focusLocal.z - Math.cos(heading) * 34);
      camGoal.look.set(focusLocal.x, 8, focusLocal.z);
    } else if (view.scene === 7) {
      camGoal.pos.set(0, 132, 210);
      camGoal.look.set(0, 8, 0);
    } else if (view.scene === 8) {
      camGoal.pos.set(focusLocal.x + 40, 36, focusLocal.z - 46);
      camGoal.look.set(focusLocal.x, 6, focusLocal.z);
    } else if (view.scene >= 9) {
      camGoal.pos.set(0, 230, 310);
      camGoal.look.set(0, 6, 0);
    } else {
      camGoal.pos.set(0, 168, 250);
      camGoal.look.set(0, 8, 0);
    }
    camera.position.lerp(camGoal.pos, 1 - Math.exp(-dt * 1.6));
    look.lerp(camGoal.look, 1 - Math.exp(-dt * 1.8));
    camera.lookAt(look);
    renderer.render(scene, camera);
  };

  return {
    resize,
    frame,
    dispose() {
      clearGroup(zoneGroup);
      clearGroup(cellGroup);
      clearGroup(trailGroup);
      clearGroup(linkGroup);
      renderer.dispose();
    },
  };
}
