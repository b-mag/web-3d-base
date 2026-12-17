import type { ShellRegions } from './types';

/** Navigation and lists on the left, viewport in the middle, details of the selection on the right. */
export function SidebarInspector(r: ShellRegions) {
  return (
    <div className="layout layout-sidebar-inspector" data-layout="sidebar-inspector">
      <header className="region region-toolbar" data-region="toolbar">
        {r.toolbar}
        {r.toolbarPanels}
      </header>
      <aside className="region region-sidebar" data-region="sidebar" aria-label="Scene">
        {r.outliner}
        {r.sidePanels}
        <div className="sidebar-log">{r.eventLog}</div>
      </aside>
      <main className="region region-viewport" data-region="viewport">
        {r.viewport}
      </main>
      <aside className="region region-inspector" data-region="inspector" aria-label="Inspector">
        {r.inspector}
        {r.inspectorPanels}
        {r.bottomPanels}
      </aside>
      <footer className="region region-status" data-region="status">
        {r.statusBar}
      </footer>
    </div>
  );
}
