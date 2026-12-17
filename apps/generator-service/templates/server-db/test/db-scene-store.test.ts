import { openDatabase } from '@app/db';
import { dbScenarioData } from '../src/db-scenario-data';
import { DbSceneStore } from '../src/db-scene-store';
import { scenarioDataContract } from './scenario-data-contract';
import { sceneStoreContract } from './scene-store-contract';

sceneStoreContract('DbSceneStore', async () => {
  const { db, close } = await openDatabase(':memory:');
  return { store: new DbSceneStore(db), cleanup: async () => close() };
});

scenarioDataContract('dbScenarioData', async (scenario) => {
  const { db, close } = await openDatabase(':memory:');
  return { store: dbScenarioData(db, scenario), other: dbScenarioData(db, 'beta'), cleanup: async () => close() };
});
