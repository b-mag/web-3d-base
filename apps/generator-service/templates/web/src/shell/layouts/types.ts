import type { ReactNode } from 'react';

/**
 * The building blocks every layout arranges. Layouts decide *where* things go, never *what* they do,
 * so switching layout is a one-line change in app.config.ts.
 */
export interface ShellRegions {
  toolbar: ReactNode;
  viewport: ReactNode;
  outliner: ReactNode;
  inspector: ReactNode;
  eventLog: ReactNode;
  statusBar: ReactNode;
  sidePanels: ReactNode;
  inspectorPanels: ReactNode;
  bottomPanels: ReactNode;
  toolbarPanels: ReactNode;
}
