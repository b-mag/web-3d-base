import type { ShellRegions } from './types';

/** App bar on top, viewport in the centre, a panel below for the scene list, details and the event log. */
export function TopbarBottomPanel(r: ShellRegions) {
  return (
    <div className="layout layout-topbar-bottompanel" data-layout="topbar-bottompanel">
      <header className="region region-toolbar" data-region="toolbar">
        {r.toolbar}
        {r.toolbarPanels}
      </header>
      <main className="region region-viewport" data-region="viewport">
        {r.viewport}
      </main>
      <section className="region region-bottom" data-region="bottom-panel" aria-label="Details">
        <div className="bottom-col">
          {r.outliner}
          {r.sidePanels}
        </div>
        <div className="bottom-col">
          {r.inspector}
          {r.inspectorPanels}
        </div>
        <div className="bottom-col bottom-col-wide">
          {r.eventLog}
          {r.bottomPanels}
        </div>
      </section>
      <footer className="region region-status" data-region="status">
        {r.statusBar}
      </footer>
    </div>
  );
}
