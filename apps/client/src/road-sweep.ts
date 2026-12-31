import * as THREE from 'three';
import { trackFrame, trackLength, type TrackDefinition } from '@mochi-drift/shared';

type SweepOptions = Readonly<{ step?: number; color?: string | ((index: number) => string); side: 1 | -1 }>;
/**
 * Runs a cross-section along the whole road, so rails, kerbs and pavements bend without gaps.
 * The profile lists [distance outside the road edge, height] from the road outwards.
 */
export function sweepAlong(track: TrackDefinition, profile: readonly (readonly [number, number])[], { step = 1.5, color = '#ffffff', side }: SweepOptions) {
  // An even count lets two colours alternate cleanly across the start line.
  const count = Math.round(trackLength(track) / step / 2) * 2, positions: number[] = [], colors: number[] = [], tone = new THREE.Color();
  const section = side > 0 ? profile : [...profile].reverse();
  const frames = Array.from({ length: count + 1 }, (_, i) => trackFrame(track, i / count));
  for (let i = 0; i < count; i++) {
    tone.set(typeof color === 'string' ? color : color(i));
    for (let k = 0; k + 1 < section.length; k++) {
      const corner = (frame: number, point: number) => {
        const p = frames[frame], [offset, height] = section[point], reach = side * (track.halfWidth + offset);
        positions.push(p.x + p.nx * reach, height, p.z + p.nz * reach);
        colors.push(tone.r, tone.g, tone.b);
      };
      corner(i, k); corner(i + 1, k); corner(i, k + 1);
      corner(i, k + 1); corner(i + 1, k); corner(i + 1, k + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
