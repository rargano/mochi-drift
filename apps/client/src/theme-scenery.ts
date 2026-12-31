import * as THREE from 'three';
import type { TrackDefinition } from '@mochi-drift/shared';
import { addBenjakittiScenery } from './benjakitti-scenery';
import { addCampusScenery } from './campus-scenery';
import { addCrowd } from './crowd';
import { addChiangMaiScenery } from './chiangmai-scenery';
import { addGizaScenery } from './giza-scenery';
import { addKhaoYaiScenery } from './khaoyai-scenery';
import { addPattayaScenery } from './pattaya-scenery';
import { addPhahonScenery } from './phahon-scenery';
import { createSite, type Site } from './scenery-kit';
import { addThaiScenery } from './thai-scenery';

type AddScenery = (group: THREE.Group, track: TrackDefinition, site: Site) => ((dt: number) => void) | void;
const SCENERY: Record<TrackDefinition['environment'], AddScenery> = {
  giza: addGizaScenery, pattaya: addPattayaScenery, benjakitti: addBenjakittiScenery, chiangmai: addChiangMaiScenery,
  campus: addCampusScenery, bangkok: addThaiScenery, korat: addThaiScenery, khaoyai: addKhaoYaiScenery, phahon: addPhahonScenery,
};

/** Props beside the road. Each kind is one instanced draw call; track-view owns disposal. */
export function addThemeScenery(group: THREE.Group, track: TrackDefinition) {
  const site = createSite(track), ground = new Set(group.children), animate = SCENERY[track.environment](group, track, site);
  // Of what the track itself laid down, only the checkpoint posts can be walked into.
  const walk = addCrowd(group, track, site.path, site.crowd, group.children.filter(child => !ground.has(child) || child instanceof THREE.Group));
  return (dt: number, camera?: THREE.Camera, karts?: Parameters<typeof walk>[2]) => { animate?.(dt); walk(dt, camera, karts); };
}
