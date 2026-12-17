import { useLive } from '../hooks';

/** Who else is connected to this scene (multi-user mode only). */
export function Presence() {
  const { enabled, status, users, you } = useLive();
  if (!enabled) return null;
  return (
    <div className="presence" aria-label="People online" data-testid="presence">
      <span className={`live-dot live-${status}`} title={status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting…' : 'Offline — reconnecting'} />
      {users.map((u) => (
        <span key={u.id} className="avatar" style={{ background: u.color }} title={`${u.name}${u.id === you?.id ? ' (you)' : ''} — ${u.role}`}>
          {initials(u.name)}
        </span>
      ))}
      <span className="presence-count">{users.length} online</span>
    </div>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
