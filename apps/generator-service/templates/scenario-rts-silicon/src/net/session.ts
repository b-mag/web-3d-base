import type { AppApi, Person, SceneEntity } from '@app/core';
import { WORLD } from '../config';
import type { Order, OrderEnvelope } from '../sim/orders';
import { fromBase64, unitsOf, type Snapshot, type UnitView } from '../sim/snapshot';
import { generateFields } from '../sim/world';
import { ORDERS_PREFIX, SILICON_ID, WORLD_ID } from './ids';

export { SILICON_ID, WORLD_ID };

const IDENTITY = { position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1, 1, 1] as [number, number, number] };

/**
 * RTS-SILICON in this browser: shows the world and sends your orders.
 *
 * The simulation itself is the scenario runtime (../../runtime): on the server when the project has multi-user
 * live sync, otherwise in this browser. It publishes snapshots into the scene (entity rts:world, 5 per second)
 * and the silicon grid (rts:silicon, once a second); they travel through the normal stack, so a reload resumes
 * where you left off. Orders go through your own rts:orders:<userId> entity, which only you write, so orders
 * from different people never collide.
 */
export class RtsSession {
  private localSeq = 0;
  private readonly listeners = new Set<() => void>();
  private readonly offs: (() => void)[] = [];
  private lastLog = new Map<string, number>();
  private joinRequested = false;

  /** Latest two snapshots with arrival times, for smooth movement between them. */
  prev: Snapshot | null = null;
  curr: Snapshot | null = null;
  prevAt = 0;
  currAt = 0;
  silicon: Uint8Array = new Uint8Array(WORLD.grid * WORLD.grid);
  siliconMax: Uint8Array = new Uint8Array(WORLD.grid * WORLD.grid);
  siliconRev = 0;
  private maxSeed = -1;
  /** Ids of this person's selected units. */
  selection = new Set<number>();
  /** Click markers shown locally where orders were given. */
  pings: { x: number; z: number; t: number; color: string }[] = [];

  setSelection(ids: Iterable<number>) {
    this.selection = new Set(ids);
    this.notify();
  }

  /** Selects all of your units of one kind. */
  selectAll(kind: 'harvester' | 'saboteur') {
    const mine = this.myFaction();
    if (!mine) return;
    this.setSelection(this.unitsAt(performance.now()).filter((u) => u.faction === mine.id && u.kind === kind).map((u) => u.id));
  }

  /** A hint for the person at this screen (activity log). */
  notice(text: string) {
    this.log(text);
  }

  ping(x: number, z: number, color: string) {
    this.pings.push({ x, z, t: performance.now(), color });
  }

  constructor(private readonly api: AppApi) {
    this.offs.push(
      api.store.events.on('scene:changed', ({ command }) => {
        const touches =
          command.type === 'scene/replace' ||
          ((command.type === 'entity/add' || command.type === 'entity/replace') && command.entity.id.startsWith('rts:')) ||
          (command.type === 'entity/remove' && command.id.startsWith('rts:'));
        if (touches) this.readFromScene();
      }),
      api.people.subscribe(() => this.notify()),
    );
    this.readFromScene();
  }

  dispose() {
    for (const off of this.offs) off();
  }

  you(): Person | null {
    return this.api.people.you();
  }

  /**
   * The first person in an empty world gets a base straight away (single-user: always you). Anyone joining a
   * world that already has a human base chooses CO-OP or VS in the panel.
   */
  private autoJoin() {
    const you = this.you();
    if (this.joinRequested || !you || !this.curr || !this.api.permissions.canEdit()) return;
    if (this.curr.f.some((f) => f.kind === 'human')) return;
    this.joinRequested = true;
    this.issue({ type: 'join', mode: 'vs', name: you.name });
  }

  // ---------- giving orders ----------

  /** Sends an order through your orders entity; the simulation picks it up on its next tick. */
  issue(order: Order) {
    const you = this.you();
    if (!you || !this.api.permissions.canEdit()) return;
    const ack = this.curr?.acks[you.userId] ?? 0;
    this.localSeq = Math.max(this.localSeq, ack) + 1;
    const env: OrderEnvelope = { seq: this.localSeq, by: you.userId, order };
    const id = ORDERS_PREFIX + you.userId;
    const existing = this.api.store.getScene().entities[id];
    const pending = ((existing?.meta.orders ?? []) as OrderEnvelope[]).filter((o) => o.seq > ack);
    this.publish(id, { orders: [...pending, env] });
  }

  // ---------- reading state ----------

  private readFromScene() {
    const entities = this.api.store.getScene().entities;
    const w = entities[WORLD_ID]?.meta.snapshot as Snapshot | undefined;
    const s = entities[SILICON_ID]?.meta as { data?: string; seed?: number } | undefined;
    if (s?.data) {
      const bytes = fromBase64(s.data);
      if (bytes.length === this.silicon.length) {
        this.silicon = bytes;
        this.siliconRev++;
      }
    }
    if (w && w !== this.curr) {
      this.syncMax(w.seed);
      this.receive(w);
      // A reset clears everyone's base: allow joining again.
      if (!w.f.some((f) => f.kind === 'human')) this.joinRequested = false;
      this.autoJoin();
    }
    if (!w) {
      this.prev = this.curr = null;
      this.notify();
    }
  }

  private receive(s: Snapshot) {
    if (this.selection.size) {
      const alive = new Set<number>();
      for (let i = 0; i < s.u.length; i += 11) alive.add(s.u[i]!);
      for (const id of this.selection) if (!alive.has(id)) this.selection.delete(id);
    }
    this.prev = this.curr;
    this.prevAt = this.currAt;
    this.curr = s;
    this.currAt = performance.now();
    this.notify();
  }

  private syncMax(seed: number) {
    if (seed === this.maxSeed) return;
    this.maxSeed = seed;
    this.siliconMax = generateFields(seed).max;
    if (!this.curr || this.curr.seed !== seed) {
      this.silicon = this.siliconMax.slice();
      this.siliconRev++;
    }
  }

  /** Units between the last two snapshots, for smooth movement. */
  unitsAt(now: number): UnitView[] {
    if (!this.curr) return [];
    const current = unitsOf(this.curr);
    if (!this.prev) return current;
    const span = Math.max(1, this.currAt - this.prevAt);
    const a = Math.min(1, (now - this.currAt) / span);
    const before = new Map(unitsOf(this.prev).map((u) => [u.id, u]));
    for (const u of current) {
      const p = before.get(u.id);
      if (!p) continue;
      u.x = p.x + (u.x - p.x) * a;
      u.z = p.z + (u.z - p.z) * a;
      let dh = u.heading - p.heading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      u.heading = p.heading + dh * a;
    }
    return current;
  }

  myFaction() {
    const you = this.you();
    return you && this.curr ? (this.curr.f.find((f) => f.kind === 'human' && f.members.includes(you.userId)) ?? null) : null;
  }

  // ---------- plumbing ----------

  private publish(id: string, meta: Record<string, unknown>) {
    const entity: SceneEntity = { id, name: id, kind: 'rts-state', transform: IDENTITY, meta: { hidden: true, ...meta } };
    const exists = !!this.api.store.getScene().entities[id];
    this.api.store.dispatch(exists ? { type: 'entity/replace', entity } : { type: 'entity/add', entity }, { source: 'local', record: false });
  }

  /** Important events go to the activity log, with repeats limited. */
  private log(text: string, important = false) {
    const now = Date.now();
    if (!important && now - (this.lastLog.get(text) ?? 0) < 4000) return;
    this.lastLog.set(text, now);
    this.api.log(text, 'rts-silicon');
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  private notify() {
    for (const l of [...this.listeners]) l();
  }

  /** Changes on every snapshot; for React's useSyncExternalStore. */
  version = () => `${this.currAt}|${this.selection.size}|${this.api.people.list().length}`;

  /** Where the simulation runs ('server' or 'browser'), as reported by the runtime. */
  runsOn = () => this.curr?.host ?? '';
}

let current: RtsSession | null = null;

export function startSession(api: AppApi): () => void {
  current = new RtsSession(api);
  return () => {
    current?.dispose();
    current = null;
  };
}

export function getSession(): RtsSession | null {
  return current;
}
