import * as THREE from 'three';

export type VehicleKind = 'starship' | 'submarine' | 'train' | 'boat';

export interface VehicleRigOptions {
  scale?: number;
  facing?: 1 | -1;
  accentColor?: string;
}

export interface VehicleMotionRig {
  kind: VehicleKind;
  group: THREE.Group;
  hull: THREE.Group;
  thrusterMat?: THREE.MeshBasicMaterial;
  propeller?: THREE.Group;
  wheels: THREE.Group[];
  wakeMeshes: THREE.Mesh[];
  facing: 1 | -1;
}

/**
 * Creates a procedural 2.5D silhouette vehicle rig for Sci-Fi, Oceanic, Noir-Rail,
 * or Maritime shadow-theater scenes.
 */
export function createVehicleMotionRig(
  kind: VehicleKind,
  silhouetteMaterial: THREE.Material,
  options: VehicleRigOptions = {}
): VehicleMotionRig {
  const { scale = 1.0, facing = 1, accentColor = '#9bd8ff' } = options;
  const group = new THREE.Group();
  group.name = `VehicleRig_${kind}`;
  group.scale.set(facing * scale, scale, scale);

  const hull = new THREE.Group();
  group.add(hull);

  const wheels: THREE.Group[] = [];
  const wakeMeshes: THREE.Mesh[] = [];
  let thrusterMat: THREE.MeshBasicMaterial | undefined;
  let propeller: THREE.Group | undefined;

  if (kind === 'starship') {
    const s = new THREE.Shape();
    s.moveTo(-1.35, -0.18);
    s.lineTo(-1.55, 0.36);
    s.lineTo(-0.95, 0.24);
    s.lineTo(-0.35, 0.34);
    s.lineTo(0.45, 0.22);
    s.lineTo(1.55, -0.02);
    s.lineTo(0.72, -0.26);
    s.lineTo(-0.85, -0.28);
    s.closePath();
    hull.add(new THREE.Mesh(new THREE.ShapeGeometry(s, 1), silhouetteMaterial));

    const canopy = new THREE.Shape();
    canopy.moveTo(0.15, 0.22);
    canopy.quadraticCurveTo(0.55, 0.42, 0.92, 0.14);
    canopy.closePath();
    hull.add(new THREE.Mesh(new THREE.ShapeGeometry(canopy, 8), silhouetteMaterial));

    thrusterMat = new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const plume = new THREE.Mesh(new THREE.CircleGeometry(0.28, 12), thrusterMat);
    plume.scale.set(2.4, 0.55, 1);
    plume.position.set(-1.72, 0.04, -0.02);
    plume.userData.castShadow = false;
    hull.add(plume);
  } else if (kind === 'submarine') {
    const s = new THREE.Shape();
    s.moveTo(-1.45, 0.0);
    s.quadraticCurveTo(-1.1, 0.36, 0.0, 0.38);
    s.quadraticCurveTo(1.25, 0.36, 1.55, 0.0);
    s.quadraticCurveTo(1.25, -0.34, 0.0, -0.36);
    s.quadraticCurveTo(-1.1, -0.32, -1.45, 0.0);
    s.closePath();
    hull.add(new THREE.Mesh(new THREE.ShapeGeometry(s, 14), silhouetteMaterial));

    const tower = new THREE.Shape();
    tower.moveTo(-0.18, 0.32);
    tower.lineTo(-0.08, 0.72);
    tower.lineTo(0.32, 0.72);
    tower.lineTo(0.42, 0.32);
    tower.closePath();
    hull.add(new THREE.Mesh(new THREE.ShapeGeometry(tower, 1), silhouetteMaterial));

    propeller = new THREE.Group();
    propeller.position.set(-1.55, 0, 0.01);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.34), silhouetteMaterial);
      blade.rotation.z = (b / 3) * Math.PI * 2;
      propeller.add(blade);
    }
    hull.add(propeller);

    thrusterMat = new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      toneMapped: false,
    });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.2, 16, 1, true), thrusterMat);
    beam.rotation.z = Math.PI * 0.5;
    beam.position.set(3.05, 0.02, -0.05);
    beam.userData.castShadow = false;
    hull.add(beam);
  } else if (kind === 'train') {
    const body = new THREE.Shape();
    body.moveTo(-1.55, 0.24);
    body.lineTo(1.42, 0.24);
    body.lineTo(1.58, 0.04);
    body.lineTo(1.58, 0.78);
    body.lineTo(1.28, 0.78);
    body.lineTo(1.28, 1.06);
    body.lineTo(1.06, 1.06);
    body.lineTo(1.04, 0.78);
    body.lineTo(-0.72, 0.78);
    body.lineTo(-0.72, 1.18);
    body.lineTo(-1.55, 1.18);
    body.closePath();
    hull.add(new THREE.Mesh(new THREE.ShapeGeometry(body, 1), silhouetteMaterial));

    for (const wx of [-1.15, -0.42, 0.35, 1.05]) {
      const wGroup = new THREE.Group();
      wGroup.position.set(wx, 0.22, 0.02);
      wGroup.add(new THREE.Mesh(new THREE.RingGeometry(0.14, 0.22, 16), silhouetteMaterial));
      wGroup.add(new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.035), silhouetteMaterial));
      wGroup.add(new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.38), silhouetteMaterial));
      group.add(wGroup);
      wheels.push(wGroup);
    }
  } else {
    // Boat / ship hull + twin billowing sails
    const s = new THREE.Shape();
    s.moveTo(-1.45, 0.28);
    s.lineTo(1.48, 0.32);
    s.quadraticCurveTo(1.25, -0.22, 0.85, -0.28);
    s.lineTo(-1.05, -0.26);
    s.closePath();
    hull.add(new THREE.Mesh(new THREE.ShapeGeometry(s, 8), silhouetteMaterial));

    const mast = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 1.95), silhouetteMaterial);
    mast.position.set(0.05, 1.18, 0.01);
    hull.add(mast);

    const sail = new THREE.Shape();
    sail.moveTo(0.08, 0.42);
    sail.quadraticCurveTo(0.95, 1.15, 0.08, 2.02);
    sail.quadraticCurveTo(0.32, 1.18, 0.08, 0.42);
    hull.add(new THREE.Mesh(new THREE.ShapeGeometry(sail, 10), silhouetteMaterial));
  }

  return {
    kind,
    group,
    hull,
    thrusterMat,
    propeller,
    wheels,
    wakeMeshes,
    facing,
  };
}

/**
 * Deterministically updates vehicle chassis motion, rotating wheels/propellers, thruster pulses,
 * or ocean pitch/heave from closed-form time `t`.
 */
export function updateVehicleMotion(
  rig: VehicleMotionRig,
  t: number,
  params: { speed?: number; waveHeight?: number; waveSlope?: number } = {}
): void {
  const speed = params.speed ?? 1.5;

  if (rig.kind === 'starship') {
    rig.hull.position.y = Math.sin(t * 2.2) * 0.06;
    rig.hull.rotation.z = Math.sin(t * 1.4) * 0.03;
    if (rig.thrusterMat) {
      rig.thrusterMat.opacity = 0.68 + 0.28 * Math.sin(t * 26.0);
    }
  } else if (rig.kind === 'submarine') {
    rig.hull.position.y = Math.sin(t * 1.1) * 0.08;
    rig.hull.rotation.z = Math.cos(t * 0.9) * 0.035;
    if (rig.propeller) {
      rig.propeller.rotation.z = t * speed * 9.0;
    }
    if (rig.thrusterMat) {
      rig.thrusterMat.opacity = 0.22 + 0.06 * Math.sin(t * 3.1);
    }
  } else if (rig.kind === 'train') {
    rig.hull.position.y = Math.abs(Math.sin(t * speed * 4.5)) * 0.022;
    for (const w of rig.wheels) {
      w.rotation.z = -t * speed * 4.5;
    }
  } else {
    rig.hull.position.y = (params.waveHeight ?? 0) + Math.sin(t * 1.8) * 0.04;
    rig.hull.rotation.z = (params.waveSlope ?? 0) * 0.45 + Math.sin(t * 1.4) * 0.04;
  }
}
