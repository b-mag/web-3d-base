import { isHidden } from '@app/core';
import { useApp, useLive, useSaveStatus, useScene, useSelectedEntity } from '../hooks';

const STATUS_TEXT = { idle: 'Up to date', pending: 'Unsaved changes', saving: 'Saving…', saved: 'Saved', error: 'Save failed' } as const;

export function StatusBar() {
  const { repo, registry } = useApp();
  const scene = useScene();
  const selected = useSelectedEntity();
  const status = useSaveStatus();
  const scenarios = registry.list();
  const live = useLive();
  return (
    <div className="status-bar">
      <span>{Object.values(scene.entities).filter((e) => !isHidden(e)).length} entities</span>
      <span>{selected ? `Selected: ${selected.name}` : 'Nothing selected'}</span>
      {live.enabled ? (
        <span data-testid="live-status" className={live.status !== 'live' ? 'status-error' : undefined}>
          {live.status === 'live' ? `Live: ${live.users.length} online` : live.status === 'connecting' ? 'Live: connecting…' : 'Live: offline, reconnecting'}
        </span>
      ) : null}
      <span data-testid="save-status" className={status === 'error' ? 'status-error' : undefined}>
        {live.enabled ? 'Server' : repo.label}: {STATUS_TEXT[status]}
      </span>
      {scenarios.length > 0 && <span>Scenarios: {scenarios.map((s) => s.name).join(', ')}</span>}
    </div>
  );
}
