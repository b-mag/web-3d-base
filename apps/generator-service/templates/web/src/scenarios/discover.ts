import { collectScenarios, ScenarioRegistry } from '@app/core';
import type { ComponentType } from 'react';
import type { ScenarioPanelProps, WebScenarioRegistry } from './types';

/**
 * Finds every scenario module at scenarios/<name>/src/index.ts(x) at build time.
 * Deleting a scenario folder simply means it is not found — no other code changes needed.
 *
 * With VITE_TEST_SCENARIOS=true (set by the Playwright config) only the test-only scenarios under
 * e2e/fixtures are loaded instead.
 */
export function discoverScenarios(): WebScenarioRegistry {
  // End-to-end test builds load only the test-only scenarios, so the stack tests behave the same
  // whether or not real scenarios (like RTS-SILICON) are present.
  const modules: Record<string, unknown> =
    import.meta.env.VITE_TEST_SCENARIOS === 'true'
      ? import.meta.glob('../../../../e2e/fixtures/*/index.{ts,tsx}', { eager: true })
      : import.meta.glob('../../../../scenarios/*/src/index.{ts,tsx}', { eager: true });
  return registryFrom(modules);
}

export function registryFrom(modules: Record<string, unknown>): WebScenarioRegistry {
  const registry = new ScenarioRegistry<ComponentType<ScenarioPanelProps>>();
  for (const def of collectScenarios<ComponentType<ScenarioPanelProps>>(modules)) {
    try {
      registry.register(def);
    } catch (err) {
      console.error(err);
    }
  }
  return registry;
}
