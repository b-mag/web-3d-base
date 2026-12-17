import { useEffect, useMemo, useState } from 'react';
import { appConfig } from './app.config';
import type { AppContext } from './bootstrap';
import { AppCtx, type GizmoMode } from './hooks';
import { EventLog } from './shell/EventLog';
import { Inspector } from './shell/Inspector';
import { LAYOUTS } from './shell/layouts';
import { Outliner } from './shell/Outliner';
import { ScenarioPanels } from './shell/ScenarioPanels';
import { StatusBar } from './shell/StatusBar';
import { Toolbar } from './shell/Toolbar';
import { MainView } from './viewport';

export function App({ ctx, layout = appConfig.layout }: { ctx: AppContext; layout?: keyof typeof LAYOUTS }) {
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const value = useMemo(() => ({ ...ctx, gizmoMode, setGizmoMode }), [ctx, gizmoMode]);

  // Keyboard shortcuts: Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z), Delete, Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) ctx.api.history.redo();
        else ctx.api.history.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        ctx.api.history.redo();
      } else if (e.key === 'Delete') {
        const id = ctx.api.selection.get();
        if (id) ctx.api.scene.remove(id);
      } else if (e.key === 'Escape') {
        ctx.api.selection.set(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ctx]);

  const Layout = LAYOUTS[layout];
  // A scene-owning scenario brings its own lists and details, so the generic scene list and inspector step aside.
  const ownScene = !!ctx.scenarios.activeId;
  return (
    <AppCtx.Provider value={value}>
      <Layout
        toolbar={<Toolbar />}
        viewport={<MainView />}
        outliner={ownScene ? null : <Outliner />}
        inspector={ownScene ? null : <Inspector />}
        eventLog={<EventLog />}
        statusBar={<StatusBar />}
        sidePanels={<ScenarioPanels region="side" />}
        inspectorPanels={<ScenarioPanels region="inspector" />}
        bottomPanels={<ScenarioPanels region="bottom" />}
        toolbarPanels={<ScenarioPanels region="toolbar" inline />}
      />
    </AppCtx.Provider>
  );
}
