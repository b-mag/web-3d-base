import { useState } from 'react';
import type { ShellRegions } from './types';

/** The viewport fills the screen; toolbar, panels and log float on top and can be collapsed. */
export function ImmersiveHud(r: ShellRegions) {
  const [panelOpen, setPanelOpen] = useState(true);
  const [logOpen, setLogOpen] = useState(false);
  return (
    <div className="layout layout-immersive-hud" data-layout="immersive-hud">
      <main className="region region-viewport" data-region="viewport">
        {r.viewport}
      </main>
      <header className="hud hud-top region-toolbar" data-region="toolbar">
        {r.toolbar}
        {r.toolbarPanels}
      </header>
      <aside className={`hud hud-left${panelOpen ? '' : ' is-collapsed'}`} data-region="sidebar" aria-label="Scene">
        <button type="button" className="hud-toggle" aria-expanded={panelOpen} onClick={() => setPanelOpen((o) => !o)}>
          {panelOpen ? 'Hide panel' : 'Show panel'}
        </button>
        {panelOpen && (
          <div className="hud-scroll">
            {r.outliner}
            {r.inspector}
            {r.sidePanels}
            {r.inspectorPanels}
          </div>
        )}
      </aside>
      <section className={`hud hud-bottom${logOpen ? '' : ' is-collapsed'}`} data-region="bottom-panel" aria-label="Activity">
        <button type="button" className="hud-toggle" aria-expanded={logOpen} onClick={() => setLogOpen((o) => !o)}>
          {logOpen ? 'Hide activity' : 'Show activity'}
        </button>
        {logOpen && (
          <div className="hud-scroll">
            {r.eventLog}
            {r.bottomPanels}
          </div>
        )}
        {r.statusBar}
      </section>
    </div>
  );
}
