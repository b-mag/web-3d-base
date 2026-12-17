import type { PanelRegion } from '@app/core';
import { Component, type ReactNode } from 'react';
import { useApp } from '../hooks';

/** Renders scenario panels for one region. A failing panel shows an error instead of breaking the app. */
export function ScenarioPanels({ region, inline = false }: { region: PanelRegion; inline?: boolean }) {
  const { registry, api } = useApp();
  const panels = registry.panels(region);
  if (panels.length === 0) return null;
  return (
    <>
      {panels.map(({ id, title, component: Panel, scenarioId }) => (
        <section key={`${scenarioId}:${id}`} className={inline ? 'panel-inline' : 'panel'} aria-label={title} data-scenario={scenarioId}>
          {!inline && <h2 className="panel-title">{title}</h2>}
          <PanelBoundary title={title}>
            <Panel api={api} />
          </PanelBoundary>
        </section>
      ))}
    </>
  );
}

class PanelBoundary extends Component<{ title: string; children: ReactNode }, { error: string | null }> {
  override state = { error: null as string | null };
  static getDerivedStateFromError(err: unknown) {
    return { error: String(err) };
  }
  override render() {
    return this.state.error ? <p className="empty status-error">{this.props.title} failed: {this.state.error}</p> : this.props.children;
  }
}
