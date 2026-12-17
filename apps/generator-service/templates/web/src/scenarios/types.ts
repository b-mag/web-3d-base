import type { AppApi, ScenarioDefinition, ScenarioRegistry } from '@app/core';
import type { ComponentType } from 'react';

export interface ScenarioPanelProps {
  api: AppApi;
}

/**
 * A scenario for this web app: panels are React components; `viewport` is React content
 * rendered inside the 3D canvas (ignored in 2D apps).
 */
export type WebScenario = ScenarioDefinition<ComponentType<ScenarioPanelProps>>;
export type WebScenarioRegistry = ScenarioRegistry<ComponentType<ScenarioPanelProps>>;
