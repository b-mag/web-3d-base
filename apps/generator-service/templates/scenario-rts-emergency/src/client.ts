import type { AppApi } from '@app/core';
import { addMission, findConflicts, missionsOf, newMissionId, type Conflict } from './plan';
import { MISSION_TYPES, type LonLat, type Mission, type MissionType, type Situation } from './types';

const ID = 'rts-emergency';
export const ROLES = ['Planner', 'Approver', 'Viewer'] as const;

/**
 * RTS-EMERGENCY in this browser: the situation feed (polled from the practice API), the plan (from the scene),
 * the conflicts between them, the timeline's view time (live or rehearsal), and drawing new plan items.
 */
export class EmergencyClient {
  situation: Situation | null = null;
  missions: Mission[] = [];
  conflicts: Conflict[] = [];
  selectedId: string | null = null;
  /** null = live (now); a time = rehearsal at that moment. */
  rehearsalAt: number | null = null;
  playing = false;
  playSpeed = 120;
  drawing: { type: MissionType; points: LonLat[] } | null = null;
  role: (typeof ROLES)[number] = 'Planner';
  error: string | null = null;
  private seenEvents = new Set<string>();
  private timers: ReturnType<typeof setInterval>[] = [];
  private listeners = new Set<() => void>();
  private version = 0;

  constructor(private readonly api: AppApi) {}

  start() {
    const offScene = this.api.store.subscribe(() => this.readPlan());
    this.readPlan();
    void this.seedIfEmpty();
    const poll = async () => {
      try {
        const s = await this.api.scenarioApi.get<Situation>(ID, 'situation');
        const firstLoad = !this.situation;
        for (const e of s.events) {
          if (!this.seenEvents.has(e.id) && !firstLoad) this.api.store.log(e.severity === 'info' ? 'info' : 'warn', `${e.title} — ${e.detail}`, ID);
          this.seenEvents.add(e.id);
        }
        this.situation = s;
        this.error = null;
        this.recompute();
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.notify();
      }
    };
    void poll();
    this.timers.push(setInterval(() => void poll(), 2000));
    // Rehearsal playback.
    let last = performance.now();
    this.timers.push(
      setInterval(() => {
        const now = performance.now();
        if (this.playing && this.rehearsalAt !== null) {
          this.rehearsalAt += (now - last) * this.playSpeed;
          this.notify();
        }
        last = now;
      }, 100),
    );
    return () => {
      offScene();
      this.timers.forEach(clearInterval);
    };
  }

  /** A new, empty scene gets the opening plan from the practice API. */
  private async seedIfEmpty() {
    if (this.missions.length || !this.api.permissions.canEdit()) return;
    try {
      const { missions } = await this.api.scenarioApi.get<{ missions: Omit<Mission, 'id' | 'authority' | 'frequency' | 'notes'>[] }>(ID, 'plan-template');
      if (missionsOf(this.api).length) return; // someone else seeded it meanwhile
      missions.forEach((m, i) =>
        addMission(this.api, { ...m, points: m.points.map((p) => [p[0], p[1]] as LonLat), id: `m-seed-${i}`, authority: 'Regional Air Coordination', frequency: `${(122.8 + i * 0.025).toFixed(3)}`, notes: '' }, false),
      );
      this.api.log(`Opening plan loaded: ${missions.length} missions.`, ID);
    } catch {
      // the feed will report the problem
    }
  }

  private readPlan() {
    const next = missionsOf(this.api);
    if (JSON.stringify(next) === JSON.stringify(this.missions)) return;
    this.missions = next;
    if (this.selectedId && !next.some((m) => m.id === this.selectedId)) this.selectedId = null;
    this.recompute();
  }

  private recompute() {
    this.conflicts = findConflicts(this.missions, this.situation, this.viewTime());
    this.notify();
  }

  viewTime(): number {
    return this.rehearsalAt ?? (this.situation ? Date.parse(this.situation.at) : Date.now());
  }

  conflictsOf(id: string) {
    return this.conflicts.filter((c) => c.missionIds.includes(id));
  }

  // ---------- actions ----------

  select(id: string | null) {
    this.selectedId = id;
    this.notify();
  }

  setRehearsal(at: number | null) {
    this.rehearsalAt = at;
    if (at === null) this.playing = false;
    this.recompute();
  }

  togglePlay() {
    if (this.rehearsalAt === null) this.rehearsalAt = this.viewTime();
    this.playing = !this.playing;
    this.notify();
  }

  setRole(role: (typeof ROLES)[number]) {
    this.role = role;
    this.notify();
  }

  startDrawing(type: MissionType) {
    this.drawing = { type, points: [] };
    this.selectedId = null;
    this.notify();
  }

  addPoint(p: LonLat) {
    if (!this.drawing) return;
    this.drawing = { ...this.drawing, points: [...this.drawing.points, p] };
    this.notify();
  }

  undoPoint() {
    if (!this.drawing) return;
    this.drawing = { ...this.drawing, points: this.drawing.points.slice(0, -1) };
    this.notify();
  }

  cancelDrawing() {
    this.drawing = null;
    this.notify();
  }

  /** Turns the drawn points into a new plan item with sensible defaults, and selects it. */
  finishDrawing() {
    const raw = this.drawing;
    if (!raw) return;
    // A double-click adds the last point twice; drop near-duplicates.
    const points = raw.points.filter((p, i, all) => i === 0 || Math.hypot(p[0] - all[i - 1]![0], p[1] - all[i - 1]![1]) > 1e-4);
    const d = { ...raw, points };
    const kind = MISSION_TYPES[d.type];
    const needed = kind.geometry === 'area' ? 3 : 2;
    if (d.points.length < needed) return;
    const now = this.viewTime();
    const count = this.missions.filter((m) => m.type === d.type).length + 1;
    const defaults: Record<MissionType, Pick<Mission, 'use' | 'floorFt' | 'ceilingFt' | 'widthNm'>> = {
      'air-route': { use: 'Search and rescue', floorFt: 500, ceilingFt: 1500, widthNm: 1 },
      'air-area': { use: 'Search and rescue', floorFt: 0, ceilingFt: 2000, widthNm: 0 },
      'drone-area': { use: 'Damage survey', floorFt: 0, ceilingFt: 400, widthNm: 0 },
      tfr: { use: 'Restricted', floorFt: 0, ceilingFt: 3000, widthNm: 0 },
      'ground-route': { use: 'Supply delivery', floorFt: 0, ceilingFt: 0, widthNm: 0.2 },
      'boat-area': { use: 'Search and rescue', floorFt: 0, ceilingFt: 0, widthNm: 0 },
    };
    const m: Mission = {
      id: newMissionId(),
      name: `${kind.label} ${count}`,
      type: d.type,
      ...defaults[d.type],
      authority: 'Regional Air Coordination',
      frequency: '123.450',
      asset: null,
      start: new Date(Math.ceil(now / 900_000) * 900_000).toISOString(),
      end: new Date(Math.ceil(now / 900_000) * 900_000 + 3 * 3600_000).toISOString(),
      status: 'Planned',
      points: d.points,
      notes: '',
    };
    addMission(this.api, m);
    this.api.log(`Added ${m.name}.`, ID);
    this.drawing = null;
    this.selectedId = m.id;
    this.notify();
  }

  async setRescueStatus(id: string, status: 'Open' | 'Assigned' | 'Rescued') {
    await this.api.scenarioApi.call(ID, 'POST', `rescues/${id}`, { status });
  }

  async injectEvent() {
    await this.api.scenarioApi.call(ID, 'POST', 'surprise');
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getVersion = () => this.version;

  private notify() {
    this.version++;
    for (const l of [...this.listeners]) l();
  }
}

let current: EmergencyClient | null = null;

export function startEmergency(api: AppApi): () => void {
  current = new EmergencyClient(api);
  const stop = current.start();
  return () => {
    stop();
    current = null;
  };
}

export const getEmergency = () => current;
