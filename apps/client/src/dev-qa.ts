import { CAR_CONFIG, TRACKS, trackCenterline, trackLength, type TrackDefinition } from '@mochi-drift/shared';

type State = { state: string; track: TrackDefinition; x: number; z: number; heading: number; speed: number; time: number; laps: number; podiumComplete: boolean; pickups: number; result: string; records: number };
type Bridge = { configure(track: number, character: number, npc: boolean): void; snapshot(): State; input(keys: string[]): void };

/** Development-only driver. Uses normal throttle/steer inputs, never writes position or laps. */
export function createQaDriver(bridge: Bridge) {
  const panel = document.createElement('aside'); panel.id = 'dev-qa';
  panel.style.cssText = 'position:fixed;right:8px;top:100px;z-index:90;width:260px;max-height:45vh;overflow:auto;background:#fff;padding:12px;border:2px solid #765;border-radius:12px;font:12px sans-serif';
  const title = document.createElement('strong'); title.textContent = 'DEV QA · คะแนนแยกจากเกมปกติ';
  const toggle = document.createElement('button'); toggle.type = 'button'; toggle.textContent = 'ซ่อน'; toggle.setAttribute('aria-expanded', 'true'); toggle.setAttribute('aria-label', 'ซ่อนกล่องทดสอบ');
  const content = document.createElement('div'); content.id = 'dev-qa-content'; toggle.setAttribute('aria-controls', content.id);
  const button = document.createElement('button'); button.textContent = `Run ${TRACKS.length * 2} races`; button.style.cssText = 'font-size:12px;padding:8px;margin:8px';
  const currentButton = document.createElement('button'); currentButton.textContent = 'Drive current race'; currentButton.style.cssText = 'font-size:12px;padding:8px;margin:8px';
  const output = document.createElement('pre'); output.style.whiteSpace = 'pre-wrap'; output.textContent = 'Ready';
  const profileButton = document.createElement('button'); profileButton.textContent = `Profile ${TRACKS.length} NPC tracks`; profileButton.style.cssText = 'font-size:12px;padding:8px;margin:8px';
  content.append(button,currentButton,profileButton,output);
  panel.append(title,toggle,content); document.body.append(panel);
  const setExpanded = (expanded: boolean) => {
    content.hidden = !expanded;
    toggle.textContent = expanded ? 'ซ่อน' : 'แสดง';
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? 'ซ่อนกล่องทดสอบ' : 'แสดงกล่องทดสอบ');
    panel.classList.toggle('qa-collapsed', !expanded);
  };
  toggle.addEventListener('click', () => setExpanded(content.hidden));
  setExpanded(!matchMedia('(max-width: 600px)').matches);
  const count = TRACKS.length;
  const paths = TRACKS.map(track => trackCenterline(track, Math.max(384, Math.ceil(trackLength(track) / 1.5))));
  let active = false, index = 0, steps = 0, single = false;
  let profiling = false, elapsed = 0, warmup = 0, calls = 0, triangles = 0;
  const frameTimes: number[] = [];
  const reports: string[] = [];
  function next() { steps = 0; elapsed = warmup = calls = triangles = 0; frameTimes.length = 0; bridge.configure(index % count, index % 5, profiling || index >= count); }
  profileButton.addEventListener('click', () => {
    if (active) return;
    profiling = true; active = true; single = false; index = 0; reports.length = 0;
    button.disabled = currentButton.disabled = profileButton.disabled = true;
    next();
  });
  button.addEventListener('click', () => {
    if (active) { active = false; bridge.input([]); button.textContent = `Run ${TRACKS.length * 2} races`; currentButton.disabled = false; return; }
    reports.length = 0; index = 0; single = false; profiling = false; active = true; button.textContent = 'Stop'; currentButton.disabled = true; next();
  });
  currentButton.addEventListener('click', () => {
    if (active) return;
    reports.length = 0; steps = 0; single = true; active = true; currentButton.textContent = 'Driving…'; button.disabled = true;
  });
  return {
    active: () => active,
    realtime: () => profiling,
    frame(seconds: number, drawCalls: number, triangleCount: number) {
      if (!active || !profiling || bridge.snapshot().state !== 'racing') return;
      if (document.hidden) {
        active = profiling = false; bridge.input([]);
        button.disabled = currentButton.disabled = profileButton.disabled = false;
        output.textContent = reports.join('\n') + '\nINVALID: tab hidden; rerun with tab visible';
        return;
      }
      warmup += seconds;
      if (warmup < 3) return;
      elapsed += seconds; frameTimes.push(seconds * 1000);
      calls = Math.max(calls, drawCalls); triangles = Math.max(triangles, triangleCount);
      if (elapsed < 20) return;
      const sorted = [...frameTimes].sort((a,b)=>a-b);
      reports.push(`${TRACKS[index].id}: ${(frameTimes.length / elapsed).toFixed(1)} FPS, p95=${sorted[Math.floor(sorted.length*.95)].toFixed(1)}ms, max calls=${calls}, triangles=${triangles}, samples=${frameTimes.length}`);
      index++;
      output.textContent = reports.join('\n');
      if (index === count) {
        active = profiling = false; bridge.input([]);
        button.disabled = currentButton.disabled = profileButton.disabled = false;
        output.textContent += '\nPROFILE COMPLETE (20s moving per track, normal speed)';
      } else next();
    },
    step() {
      if (!active) return;
      const s = bridge.snapshot();
      steps++;
      if (s.state === 'finished' && s.podiumComplete) {
        reports.push(`${single ? 1 : index+1}. ${s.track.id} ${single?'current':index>=count?'NPC':'solo'}: ${s.laps===3?'PASS':'FAIL'} ${s.time.toFixed(2)}s, pickups=${s.pickups}, records=${s.records}, ${s.result}`);
        if (single) { active = false; bridge.input([]); currentButton.textContent = 'Drive current race'; button.disabled = false; output.textContent = reports.join('\n') + '\nCOMPLETE'; return; }
        index++;
        output.textContent = reports.join('\n');
        if (index === count * 2) { active = false; bridge.input([]); button.textContent = `Run ${TRACKS.length * 2} races`; currentButton.disabled = false; output.textContent += '\nCOMPLETE'; return; }
        next(); return;
      }
      if (steps > 60 * 240) { output.textContent = reports.join('\n') + `\nFAIL timeout race ${single?'current':index+1}, laps=${s.laps}`; active = false; bridge.input([]); button.disabled = false; currentButton.disabled = false; currentButton.textContent = 'Drive current race'; return; }
      if (s.state !== 'racing') return;
      const path = paths[Math.max(0, TRACKS.indexOf(s.track))];
      let nearest = 0, best = Infinity;
      path.forEach((p,i) => { const d = (p.x-s.x)**2 + (p.z-s.z)**2; if (d<best) {best=d; nearest=i;} });
      let ahead = nearest, distance = 0;
      while (distance < 6 + Math.abs(s.speed)*.2) {
        const p = path[ahead], q = path[(ahead+1)%path.length];
        distance += Math.hypot(q.x-p.x,q.z-p.z); ahead = (ahead+1)%path.length;
      }
      const target = path[ahead];
      const heading = Math.atan2(-(target.x-s.x), -(target.z-s.z));
      const error = Math.atan2(Math.sin(heading-s.heading),Math.cos(heading-s.heading));
      const targetSpeed = Math.abs(error) > .5 ? 12 : CAR_CONFIG.topSpeed;
      const keys = [s.speed < targetSpeed ? 'KeyW' : s.speed > targetSpeed+1 ? 'KeyS' : ''];
      if (error > .035) keys.push('KeyA'); else if (error < -.035) keys.push('KeyD');
      bridge.input(keys.filter(Boolean));
      if (steps % 120 === 0) output.textContent = reports.join('\n') + `\nRunning ${single?'current':`${index+1}/${profiling?count:count*2}`} · ${s.track.name} · lap ${s.laps+1} · ${s.time.toFixed(1)}s`;
    },
  };
}
