import type { AppApi } from '@app/core';
import { viewCommands } from '@app/engine-r3f';
import { useState, useSyncExternalStore } from 'react';
import { RULES, START_SPOTS } from '../config';
import { getSession, type RtsSession } from '../net/session';
import { unitsOf } from '../sim/snapshot';
import { UnitState } from '../sim/world';
import { BASE_VIEW } from '../view/World3D';

function useSession(): RtsSession | null {
  const session = getSession();
  useSyncExternalStore(session?.subscribe ?? (() => () => {}), () => session?.version() ?? '');
  return session;
}

const credits = (n: number, sandshark: boolean) => (sandshark ? '∞' : Math.floor(n).toLocaleString());

/** Status in the toolbar: your faction colour, credits and mode. */
export function ToolbarStatus(_: { api: AppApi }) {
  const session = useSession();
  const snap = session?.curr;
  const mine = session?.myFaction();
  if (!snap) return null;
  return (
    <span className="rts-status">
      {mine && <span className="rts-swatch" style={{ background: mine.color }} />}
      <span>{mine ? `${credits(mine.credits, snap.mode === 'sandshark')} credits` : 'Spectating'}</span>
      {snap.mode === 'sandshark' && <span className="rts-chip rts-chip-shark">Sand shark</span>}
    </span>
  );
}

/** The RTS-SILICON command panel. */
export function CommandPanel({ api }: { api: AppApi }) {
  const session = useSession();
  const [confirmReset, setConfirmReset] = useState(false);
  if (!session) return null;
  const snap = session.curr;
  if (!snap) return <p className="empty">Preparing the planet…</p>;

  const you = session.you();
  const canEdit = api.permissions.canEdit();
  const mine = session.myFaction();
  const sandshark = snap.mode === 'sandshark';
  const units = unitsOf(snap);
  const people = api.people.list();
  const nameOf = (userId: string) => people.find((p) => p.userId === userId)?.name ?? 'offline';
  const humans = snap.f.filter((f) => f.kind === 'human');

  // Not on a team yet: choose CO-OP or VS (multi-user), or spectate.
  if (!mine) {
    return (
      <div className="rts">
        {canEdit ? (
          <>
            <p className="rts-lead">Join the operation:</p>
            {humans[0] && (
              <button type="button" className="tool rts-wide" onClick={() => session.issue({ type: 'join', mode: 'coop', name: you?.name ?? 'Someone' })}>
                <span className="rts-swatch" style={{ background: humans[0].color }} /> CO-OP with {humans[0].name}
              </button>
            )}
            <button type="button" className="tool rts-wide" onClick={() => session.issue({ type: 'join', mode: 'vs', name: you?.name ?? 'Someone' })}>
              VS — start your own base
            </button>
            <p className="rts-hint">CO-OP: control the same base together. VS: your own refinery and harvesters elsewhere on the planet.</p>
          </>
        ) : (
          <p className="rts-lead">Spectating (view only).</p>
        )}
        <Scoreboard session={session} nameOf={nameOf} />
      </div>
    );
  }

  const refinery = snap.b.find((b) => b.faction === mine.id);
  const offline = refinery ? Math.max(0, refinery.dis - snap.t) : 0;
  const myUnits = units.filter((u) => u.faction === mine.id);
  const selected = myUnits.filter((u) => session.selection.has(u.id));
  const selHarvesters = selected.filter((u) => u.kind === 'harvester');
  const job = refinery?.q[0];

  return (
    <div className="rts">
      <div className="rts-faction">
        <span className="rts-swatch rts-swatch-lg" style={{ background: mine.color }} />
        <div>
          <strong>{mine.name}</strong>
          <div className="rts-credits">{credits(mine.credits, sandshark)} credits</div>
          <div className="rts-hint">{mine.members.map(nameOf).join(', ')}</div>
        </div>
      </div>

      <div className="rts-seg" role="radiogroup" aria-label="Mode">
        {(['standard', 'sandshark'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={snap.mode === m} className={`tool${snap.mode === m ? ' is-on' : ''}`} disabled={!canEdit} onClick={() => session.issue({ type: 'mode', mode: m })}>
            {m === 'standard' ? 'Standard' : 'Sand shark'}
          </button>
        ))}
      </div>

      <h3 className="rts-h">Refinery</h3>
      {offline > 0 && <p className="rts-alert">Sabotaged — back online in {Math.ceil(offline)} s</p>}
      <div className="rts-row">
        <button type="button" className="tool" disabled={!canEdit || (!sandshark && mine.credits < RULES.harvesterCost)} onClick={() => session.issue({ type: 'build', kind: 'harvester' })}>
          Harvester {sandshark ? '' : `· ${RULES.harvesterCost}`}
        </button>
        <button type="button" className="tool" disabled={!canEdit || (!sandshark && mine.credits < RULES.saboteurCost)} onClick={() => session.issue({ type: 'build', kind: 'saboteur' })}>
          Saboteur {sandshark ? '' : `· ${RULES.saboteurCost}`}
        </button>
      </div>
      {job && (
        <div className="rts-progress" title={`Building ${job[0]}`}>
          <div style={{ width: `${Math.round((1 - job[1] / job[2]) * 100)}%` }} />
          <span>
            {job[0]} {refinery!.q.length > 1 ? `(+${refinery!.q.length - 1} queued)` : ''}
          </span>
        </div>
      )}
      {sandshark && (
        <div className="rts-row">
          <button type="button" className="tool" disabled={!canEdit} onClick={() => session.issue({ type: 'spawn', count: 10 })}>
            Spawn 10
          </button>
          <button type="button" className="tool" disabled={!canEdit} onClick={() => session.issue({ type: 'spawn', count: 100 })}>
            Spawn 100
          </button>
          <span className="rts-hint">{units.length} units</span>
        </div>
      )}

      <h3 className="rts-h">Units</h3>
      <div className="rts-row">
        <button type="button" className="tool" onClick={() => session.selectAll('harvester')} title="H">
          All harvesters ({myUnits.filter((u) => u.kind === 'harvester').length})
        </button>
        <button type="button" className="tool" onClick={() => session.selectAll('saboteur')}>
          Saboteurs ({myUnits.filter((u) => u.kind === 'saboteur').length})
        </button>
      </div>
      {selected.length > 0 ? (
        <>
          <p className="rts-sel">
            {selected.length} selected
            {selHarvesters.length > 0 && ` · cargo ${Math.round((selHarvesters.reduce((a, u) => a + u.cargo, 0) / (selHarvesters.length * RULES.capacity)) * 100)}%`}
            {selHarvesters.some((u) => u.state === UnitState.Harvesting) && ' · harvesting'}
          </p>
          <div className="rts-row">
            {selHarvesters.length > 0 && (
              <button type="button" className="tool" onClick={() => session.issue({ type: 'return', units: selHarvesters.map((u) => u.id) })}>
                Return to refinery
              </button>
            )}
            <button type="button" className="tool" onClick={() => session.issue({ type: 'stop', units: selected.map((u) => u.id) })}>
              Stop
            </button>
          </div>
          <p className="rts-hint">Click silicon to harvest, ground to move, an enemy harvester or refinery to send saboteurs.</p>
        </>
      ) : (
        <p className="rts-hint">Click a unit (Shift+drag for several), then click where it should go.</p>
      )}
      <div className="rts-row">
        <button type="button" className="tool" onClick={() => viewCommands.focus([START_SPOTS[mine.spot]![0], 0, START_SPOTS[mine.spot]![1]], BASE_VIEW)}>
          Go to my base
        </button>
        <button
          type="button"
          className="tool"
          disabled={!canEdit}
          onClick={() => {
            if (!confirmReset) return setConfirmReset(true);
            setConfirmReset(false);
            session.issue({ type: 'reset' });
          }}
          onBlur={() => setConfirmReset(false)}
        >
          {confirmReset ? 'Click again: new planet' : 'New planet'}
        </button>
      </div>

      <Scoreboard session={session} nameOf={nameOf} />
      <p className="rts-hint">{session.runsOn() === 'server' ? 'The simulation runs on the server, shared by everyone.' : 'The simulation runs in this browser.'}</p>
    </div>
  );
}

function Scoreboard({ session, nameOf }: { session: RtsSession; nameOf: (id: string) => string }) {
  const snap = session.curr!;
  const units = unitsOf(snap);
  return (
    <>
      <h3 className="rts-h">Factions</h3>
      <ul className="rts-score">
        {snap.f.map((f) => (
          <li key={f.id}>
            <span className="rts-swatch" style={{ background: f.color }} />
            <span className="rts-score-name">
              {f.name}
              <small>{f.kind === 'ai' ? 'AI' : f.members.map(nameOf).join(', ')}</small>
            </span>
            <span className="rts-score-num">
              {Math.floor(f.harvested).toLocaleString()}
              <small>{units.filter((u) => u.faction === f.id && u.kind === 'harvester').length} harvesters</small>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
