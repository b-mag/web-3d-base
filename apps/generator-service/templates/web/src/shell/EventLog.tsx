import { isHidden, type SceneCommand } from '@app/core';
import { useEffect, useState } from 'react';
import { useApp } from '../hooks';

interface LogLine {
  id: number;
  time: string;
  level: 'info' | 'warn' | 'error';
  text: string;
}

const MAX_LINES = 200;

function describe(command: SceneCommand): string {
  switch (command.type) {
    case 'entity/add':
      return `Added ${command.entity.name}`;
    case 'entity/remove':
      return `Removed ${command.id}`;
    case 'entity/rename':
      return `Renamed to ${command.name}`;
    case 'entity/transform':
      return `Moved/rotated/scaled ${command.id}`;
    case 'entity/meta':
      return `Updated ${command.id}`;
    case 'entity/replace':
      return `Updated ${command.entity.name}`;
    case 'settings/update':
      return `Settings: ${JSON.stringify(command.settings)}`;
    case 'scene/replace':
      return 'Scene replaced';
  }
}

/** Live activity: scene changes, rejected commands and log messages from storage, scenarios and the engine. */
export function EventLog() {
  const { api } = useApp();
  // Start with messages logged before this panel mounted (e.g. during startup).
  const [lines, setLines] = useState<LogLine[]>(() =>
    api.store
      .getLogHistory()
      .map((l, i) => ({ id: -i - 1, time: new Date(l.time).toLocaleTimeString(), level: l.level, text: l.source ? `[${l.source}] ${l.message}` : l.message }))
      .reverse(),
  );

  useEffect(() => {
    let n = 0;
    // Data-only (hidden) entities change often and mean nothing to people reading the log.
    const hiddenIds = new Set(Object.values(api.store.getScene().entities).filter(isHidden).map((e) => e.id));
    const touchesHidden = (c: SceneCommand): boolean => {
      if (c.type === 'entity/add' || c.type === 'entity/replace') {
        if (isHidden(c.entity)) hiddenIds.add(c.entity.id);
        return isHidden(c.entity);
      }
      if (c.type === 'entity/remove' || c.type === 'entity/rename' || c.type === 'entity/transform' || c.type === 'entity/meta') {
        if (c.type === 'entity/meta' && c.meta.hidden === true) hiddenIds.add(c.id);
        return hiddenIds.has(c.id);
      }
      return false;
    };
    const push = (level: LogLine['level'], text: string) =>
      setLines((prev) => [{ id: ++n, time: new Date().toLocaleTimeString(), level, text }, ...prev].slice(0, MAX_LINES));
    const offs = [
      api.store.events.on('scene:changed', ({ command, source }) => {
        if (source === 'load' || touchesHidden(command)) return;
        // Live sync re-bases the whole scene when remote changes cross yours: a sync detail, not news.
        if (command.type === 'scene/replace' && source === 'remote') return;
        // Position updates from an external feed arrive constantly; only new feed items are logged.
        if (command.type === 'entity/replace' && command.entity.meta.source === 'feed') return;
        push('info', `${describe(command)}${source !== 'local' ? ` (${source})` : ''}`);
      }),
      api.store.events.on('scene:rejected', ({ error }) => push('warn', error)),
      api.store.events.on('log', ({ level, message, source }) => push(level, source ? `[${source}] ${message}` : message)),
    ];
    return () => offs.forEach((off) => off());
  }, [api]);

  return (
    <section className="panel" aria-labelledby="log-title">
      <h2 id="log-title" className="panel-title">
        Activity
      </h2>
      {lines.length === 0 ? (
        <p className="empty">Changes and messages appear here.</p>
      ) : (
        <ol className="log" aria-live="polite">
          {lines.map((l) => (
            <li key={l.id} className={`log-${l.level}`}>
              <time>{l.time}</time> {l.text}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
