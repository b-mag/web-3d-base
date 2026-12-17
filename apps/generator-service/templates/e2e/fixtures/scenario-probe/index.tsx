/**
 * Test-only scenario used by the end-to-end tests to prove the scenario plug-in system works.
 * It is loaded only when VITE_TEST_SCENARIOS=true, so it never appears in a normal build,
 * and the tests never depend on any real scenario (such as RTS-SILICON) existing.
 */
import type { AppApi, ScenarioDefinition } from '@app/core';
import type { ComponentType } from 'react';

function ProbePanel({ api }: { api: AppApi }) {
  return (
    <button type="button" className="tool" onClick={() => api.scene.add({ name: 'Probe marker', kind: 'probe', position: [4, 0, 4], meta: { color: '#d97706' } })}>
      Add probe marker
    </button>
  );
}

const scenario: ScenarioDefinition<ComponentType<{ api: AppApi }>> = {
  id: 'scenario-probe',
  name: 'Scenario probe',
  description: 'Test fixture for the scenario plug-in API.',
  setup: ({ api }) => {
    api.log('Scenario probe ready', 'probe');
    return () => api.log('Scenario probe stopped', 'probe');
  },
  panels: [{ id: 'probe', title: 'Probe', region: 'side', component: ProbePanel }],
};

export default scenario;
