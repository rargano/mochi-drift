import * as THREE from 'three';
import { trackFrame, trackLength } from '@mochi-drift/shared';
import type { TrackDefinition } from '@mochi-drift/shared';
import { createGroundSurface } from './ground-surface';
import { lampCount } from './scenery-kit';
import { addThemeScenery } from './theme-scenery';
import { createBirds, setAtmosphere, updateAtmosphere } from './atmosphere';
import { createAsphaltMaterial, createRoadPaint, createShoreSurface } from './shore-surface';

export function createTrackView(track: TrackDefinition) {
  const group = new THREE.Group();
  setAtmosphere(track);
  const surface = track.environment === 'pattaya' ? createShoreSurface(track) : createGroundSurface(track);
  group.add(surface.mesh);
  const length = trackLength(track), ROAD_STEPS = Math.max(192, Math.ceil(length / 1.6));
  const night = track.environment === 'chiangmai', lamplit = night || track.environment === 'bangkok';
  const roadMaterial = createAsphaltMaterial(track, lamplit ? length / lampCount(track) : 0);
  const lineMaterial = createRoadPaint(track, night ? .16 : 0);
  const accentMaterial = new THREE.MeshStandardMaterial({ color: track.theme.accent, roughness: .45, emissive: track.theme.accent, emissiveIntensity: night ? .35 : 0 });
  const edgeColors = { giza: '#b99a68', pattaya: '#c9b48c', benjakitti: '#a9a394', chiangmai: '#6b4a3c', campus: '#b9b7ae', bangkok: '#8b8880', korat: '#9a958a', khaoyai: '#a39c8c', phahon: '#8d8c88' };
  const softEdgeMaterial = new THREE.MeshStandardMaterial({ color: edgeColors[track.environment], roughness: .75 });

  function ribbon(inner: number, outer: number, height: number, material: THREE.Material) {
    const positions: number[] = [], indices: number[] = [], roadCoords: number[] = [];
    let travelled = 0;
    const count = ROAD_STEPS;
    for (let i = 0; i <= count; i++) {
      const p = trackFrame(track, i / count);
      if (i) { const last = trackFrame(track, (i - 1) / count); travelled += Math.hypot(p.x - last.x, p.z - last.z); }
      for (const offset of [inner, outer]) {
        positions.push(p.x + p.nx * offset, height, p.z + p.nz * offset);
        roadCoords.push(offset, travelled);
      }
      if (i < count) {
        const a = i * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('roadCoord', new THREE.Float32BufferAttribute(roadCoords, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  ribbon(-track.halfWidth, track.halfWidth, .19, roadMaterial);
  for (const side of [-1, 1]) ribbon(side * track.halfWidth - .38, side * track.halfWidth + .38, .195, softEdgeMaterial);
  for (const side of [-1, 1]) ribbon(side * track.halfWidth - .13, side * track.halfWidth + .13, .21, lineMaterial);

  const DASHES = Math.max(40, Math.round(length / 9));
  const dashGeometry = new THREE.BoxGeometry(.2, .03, 1.8);
  const dashes = new THREE.InstancedMesh(dashGeometry, lineMaterial, DASHES);
  const object = new THREE.Object3D();
  for (let i = 0; i < DASHES; i++) {
    const p = trackFrame(track, i / DASHES);
    object.position.set(p.x, .22, p.z);
    object.rotation.set(0, p.heading, 0);
    object.updateMatrix();
    dashes.setMatrixAt(i, object.matrix);
  }
  dashes.name = 'centre dashes';
  group.add(dashes);

  // Transverse gates make the direction and required checkpoints visible.
  for (const [index, p] of track.checkpoints.entries()) {
    const gate = new THREE.Group();
    gate.position.set(p.x, .23, p.z);
    gate.rotation.y = p.heading;
    const line = new THREE.Mesh(new THREE.BoxGeometry(track.halfWidth * 2, .025, .28), index === 0 ? lineMaterial : accentMaterial);
    gate.add(line);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(.14, .2, index === 0 ? 4 : 1.5, 12), accentMaterial);
      post.position.set(side * (track.halfWidth + .5), index === 0 ? 2 : .75, 0);
      gate.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(index === 0 ? .28 : .2, 12, 8), lineMaterial);
      cap.position.set(side * (track.halfWidth + .5), index === 0 ? 4 : 1.5, 0);
      gate.add(cap);
    }
    if (index === 0) {
      const banner = new THREE.Mesh(new THREE.BoxGeometry(track.halfWidth * 2 + 1.3, .65, .25), accentMaterial);
      banner.position.y = 4;
      gate.add(banner);
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 9), lineMaterial);
        ear.position.set(side * 1.05, 4.75, 0);
        ear.scale.set(.28, .85, .18);
        ear.rotation.z = side * -.18;
        gate.add(ear);
      }
      for (let i = 0; i < 12; i++) {
        const tile = new THREE.Mesh(new THREE.BoxGeometry(track.halfWidth / 6, .04, .6), i % 2 ? accentMaterial : lineMaterial);
        tile.position.set(-track.halfWidth + (i + .5) * track.halfWidth / 6, .03, 0);
        gate.add(tile);
      }
    }
    gate.traverse(object => { object.castShadow = object.receiveShadow = true; });
    group.add(gate);
  }

  const animate = addThemeScenery(group, track);
  const birds = night ? undefined : createBirds(track);
  if (birds) group.add(birds.mesh);
  return {
    group,
    /** Moves water, boats, trains, sky lanterns and people, who keep clear of `karts`. */
    update(dt: number, camera?: THREE.Camera, karts?: Parameters<typeof animate>[2]) { updateAtmosphere(dt); surface.update(dt); animate(dt, camera, karts); birds?.update(dt); },
    dispose() {
      const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
      group.traverse(object => {
        if (object instanceof THREE.Mesh) {
          geometries.add(object.geometry);
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
          object.customDepthMaterial?.dispose();
          if (object instanceof THREE.InstancedMesh) object.dispose();
        }
      });
      geometries.forEach(geometry => geometry.dispose());
      const textures = new Set<THREE.Texture>(surface.textures);
      materials.forEach(material => {
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
        material.dispose();
      });
      textures.forEach(texture => texture.dispose());
      group.removeFromParent();
    },
  };
}
