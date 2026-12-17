import type { ScenarioRuntime } from '@app/core';

/** Test-only runtime: proves scenario APIs and records reach their runtime wherever this stack runs it. */
const runtime: ScenarioRuntime = {
  id: 'scenario-probe',
  routes: [
    { method: 'GET', path: 'ping', handler: (_req, ctx) => ({ pong: true, where: ctx.where }) },
    {
      method: 'POST',
      path: 'notes/:id',
      handler: async (req, ctx) => {
        await ctx.data.put('notes', req.params.id!, { id: req.params.id, text: (req.body as { text?: string }).text ?? '' });
        return { saved: true };
      },
    },
    { method: 'GET', path: 'notes', handler: async (_req, ctx) => ({ notes: await ctx.data.list('notes') }) },
  ],
};
export default runtime;
