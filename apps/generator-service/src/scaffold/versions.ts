/**
 * Dependency versions written into generated projects. Keep them in one place so a
 * generator upgrade updates every new project consistently.
 */
export const VERSIONS = {
  react: '^19.3.1',
  reactDom: '^19.3.1',
  typesReact: '^19.3.4',
  typesReactDom: '^19.3.0',
  three: '^0.187.0',
  typesThree: '^0.187.0',
  r3f: '^9.8.2',
  drei: '^10.7.9',
  vite: '^8.4.4',
  vitePluginReact: '^6.3.1',
  vitest: '^5.1.2',
  playwright: '^1.66.0',
  typescript: '~5.9.3',
  typesNode: '^24.19.5',
  testingLibraryReact: '^16.3.3',
  testingLibraryUserEvent: '^14.6.15',
  testingLibraryJestDom: '^8.0.0',
  jsdom: '^31.3.0',
  fastify: '^5.12.10',
  fastifyStatic: '^11.0.0',
  fastifyMultipart: '^10.1.10',
  tsx: '^4.20.0',
  concurrently: '^10.1.0',
  fastifyWebsocket: '^11.3.8',
  ws: '^8.23.3',
  typesWs: '^8.18.2',
} as const;
