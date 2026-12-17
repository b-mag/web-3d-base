import { createAppApi, emptyScene, SceneStore } from '@app/core';
import { MemoryRepository } from '@app/storage';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { appConfig } from '../src/app.config';
import { bootstrap } from '../src/bootstrap';
import { registryFrom } from '../src/scenarios/discover';
import type { WebScenario } from '../src/scenarios/types';
import type { LiveConnection, LiveUser } from '../src/live-types';
import type { Session } from '../src/session-types';
import { SignIn } from '../src/shell/SignIn';
import { LAYOUTS, type LayoutId } from '../src/shell/layouts';

// WebGL is not available in jsdom: replace the main view with a stand-in.
// The real 3D viewport is covered by the Playwright end-to-end tests.
vi.mock('../src/viewport', () => ({
  viewActions: { is3d: true, resetView: vi.fn(), focus: vi.fn() },
  MainView: () => <div data-testid="viewport">viewport</div>,
}));

const start = (options: Parameters<typeof bootstrap>[0] = {}) => bootstrap({ repo: new MemoryRepository(), registry: registryFrom({}), runtimes: [], live: null, ...options });

describe('bootstrap', () => {
  it('seeds the sample entity when nothing is saved, without undo history', async () => {
    const ctx = await start();
    const entities = ctx.api.scene.list();
    expect(entities).toHaveLength(1);
    expect(entities[0]?.asset).toBe(appConfig.is3d ? appConfig.sampleModel : undefined);
    expect(ctx.api.history.canUndo()).toBe(false);
    ctx.dispose();
  });

  it('loads a saved scene instead of seeding', async () => {
    const repo = new MemoryRepository();
    const saved = new SceneStore();
    createAppApi(saved).scene.add({ id: 'kept', name: 'Kept' });
    await repo.save(appConfig.sceneId, saved.getScene());
    const ctx = await start({ repo });
    expect(ctx.api.scene.list().map((e) => e.id)).toEqual(['kept']);
    ctx.dispose();
  });

  it('exposes the API on window.app and removes it on dispose', async () => {
    const ctx = await start();
    expect(window.app).toBe(ctx.api);
    ctx.dispose();
    expect(window.app).toBeUndefined();
  });

  it('autosaves changes to the repository', async () => {
    const repo = new MemoryRepository();
    const ctx = await start({ repo });
    ctx.api.scene.add({ id: 'new', name: 'New' });
    await waitFor(async () => expect((await repo.load(appConfig.sceneId))?.entities.new).toBeDefined(), { timeout: 2000 });
    ctx.dispose();
  });

  it('runs scenario setup and keeps going when a scenario fails', async () => {
    const good: WebScenario = { id: 'good', name: 'Good', setup: ({ api }) => void api.scene.add({ id: 'from-good', name: 'From good' }) };
    const bad: WebScenario = { id: 'bad', name: 'Bad', setup: () => { throw new Error('nope'); } };
    const ctx = await start({ registry: registryFrom({ a: { default: good }, b: { default: bad } }) });
    expect(ctx.api.scene.get('from-good')).toBeDefined();
    ctx.dispose();
  });
});

describe.each(Object.keys(LAYOUTS) as LayoutId[])('layout %s', (layout) => {
  it('renders every shell region', async () => {
    const ctx = await start();
    render(<App ctx={ctx} layout={layout} />);
    expect(document.querySelector(`[data-layout="${layout}"]`)).toBeInTheDocument();
    expect(screen.getByRole('toolbar', { name: 'Main toolbar' })).toBeInTheDocument();
    expect(screen.getByTestId('viewport')).toBeInTheDocument();
    expect(screen.getByRole('listbox', { name: 'Scene entities' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Inspector' })).toBeInTheDocument();
    // The activity log may start collapsed in the immersive layout.
    if (layout === 'immersive-hud') await userEvent.click(screen.getByRole('button', { name: 'Show activity' }));
    expect(screen.getByRole('heading', { name: 'Activity' })).toBeInTheDocument();
    ctx.dispose();
  });
});

describe('editing through the shell', () => {
  it('selects from the outliner and edits position in the inspector', async () => {
    const user = userEvent.setup();
    const ctx = await start();
    render(<App ctx={ctx} />);
    await user.click(within(screen.getByRole('listbox', { name: 'Scene entities' })).getByRole('button', { name: /Sample/ }));
    expect(ctx.api.selection.get()).toBe('sample');

    const x = screen.getByLabelText('Position X');
    await user.clear(x);
    await user.type(x, '4.5');
    expect(ctx.api.scene.get('sample')?.transform.position[0]).toBe(4.5);
    ctx.dispose();
  });

  it('renames on Enter and ignores empty names', async () => {
    const user = userEvent.setup();
    const ctx = await start();
    ctx.api.selection.set('sample');
    render(<App ctx={ctx} />);
    const name = screen.getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Truck 42{Enter}');
    expect(ctx.api.scene.get('sample')?.name).toBe('Truck 42');
    await user.clear(name);
    await user.tab();
    expect(ctx.api.scene.get('sample')?.name).toBe('Truck 42');
    ctx.dispose();
  });

  it('adds, deletes, undoes and redoes from the toolbar', async () => {
    const user = userEvent.setup();
    const ctx = await start();
    render(<App ctx={ctx} />);
    const toolbar = screen.getByRole('toolbar', { name: 'Main toolbar' });
    await user.click(within(toolbar).getByRole('button', { name: /^Add/ }));
    expect(ctx.api.scene.list()).toHaveLength(2);
    await user.click(within(toolbar).getByRole('button', { name: 'Delete' }));
    expect(ctx.api.scene.list()).toHaveLength(1);
    await user.click(within(toolbar).getByRole('button', { name: 'Undo' }));
    expect(ctx.api.scene.list()).toHaveLength(2);
    await user.click(within(toolbar).getByRole('button', { name: 'Redo' }));
    expect(ctx.api.scene.list()).toHaveLength(1);
    ctx.dispose();
  });

  it('toggles the FPS overlay setting (on by default)', async () => {
    const user = userEvent.setup();
    const ctx = await start();
    render(<App ctx={ctx} />);
    const fps = screen.getByRole('button', { name: 'FPS' });
    expect(fps).toHaveAttribute('aria-pressed', 'true');
    await user.click(fps);
    expect(fps).toHaveAttribute('aria-pressed', 'false');
    expect(ctx.api.settings.get().showFps).toBe(false);
    ctx.dispose();
  });

  it('supports keyboard shortcuts for undo, delete and deselect', async () => {
    const user = userEvent.setup();
    const ctx = await start();
    render(<App ctx={ctx} />);
    act(() => ctx.api.selection.set('sample'));
    await user.keyboard('{Escape}');
    expect(ctx.api.selection.get()).toBeNull();
    act(() => ctx.api.selection.set('sample'));
    await user.keyboard('{Delete}');
    expect(ctx.api.scene.list()).toHaveLength(0);
    await user.keyboard('{Control>}z{/Control}');
    expect(ctx.api.scene.list()).toHaveLength(1);
    ctx.dispose();
  });

  it('shows scene changes and log messages in the activity log', async () => {
    const ctx = await start();
    render(<App ctx={ctx} layout="sidebar-inspector" />);
    act(() => {
      ctx.api.scene.add({ name: 'Logged thing' });
      ctx.api.log('Hello from a test', 'test');
    });
    expect(screen.getByText('Added Logged thing')).toBeInTheDocument();
    expect(screen.getByText('[test] Hello from a test')).toBeInTheDocument();
    ctx.dispose();
  });

  it('shows the save status in the status bar', async () => {
    const ctx = await start();
    render(<App ctx={ctx} />);
    act(() => void ctx.api.scene.add({ name: 'x' }));
    await waitFor(() => expect(screen.getByTestId('save-status')).toHaveTextContent('Saved'), { timeout: 2000 });
    ctx.dispose();
  });
});

describe('model upload', () => {
  it('uploads a .glb, logs the compression result and adds the model to the scene', async () => {
    const user = userEvent.setup();
    const config = appConfig as { assetUploads: boolean };
    const previous = config.assetUploads;
    config.assetUploads = true;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { asset: { id: 'abc', name: 'crane.glb' }, url: '/api/assets/abc/file', stats: { originalSize: 200_000, size: 50_000, compression: 'meshopt', savedPercent: 75, ms: 10 } },
        { status: 201 },
      ),
    );
    try {
      const ctx = await start();
      render(<App ctx={ctx} layout="sidebar-inspector" />);
      await user.upload(screen.getByTestId('upload-input'), new File([new Uint8Array([1, 2, 3])], 'crane.glb', { type: 'model/gltf-binary' }));
      await waitFor(() => expect(ctx.api.scene.list().some((e) => e.asset === '/api/assets/abc/file')).toBe(true));
      expect(screen.getByText(/Uploaded crane.glb: 195.3 KB -> 48.8 KB \(meshopt, 75% smaller\)/)).toBeInTheDocument();
      expect(ctx.api.scene.get(ctx.api.selection.get()!)?.name).toBe('crane');
      ctx.dispose();
    } finally {
      config.assetUploads = previous;
    }
  });

  it('logs upload errors', async () => {
    const user = userEvent.setup();
    const config = appConfig as { assetUploads: boolean };
    const previous = config.assetUploads;
    config.assetUploads = true;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ error: 'Only .glb files can be uploaded.' }, { status: 400 }));
    try {
      const ctx = await start();
      render(<App ctx={ctx} layout="sidebar-inspector" />);
      await user.upload(screen.getByTestId('upload-input'), new File(['x'], 'x.glb'));
      expect(await screen.findByText('[assets] Only .glb files can be uploaded.')).toBeInTheDocument();
      ctx.dispose();
    } finally {
      config.assetUploads = previous;
    }
  });
});

describe('activity log and feeds', () => {
  it('logs new feed items but not their constant position updates', async () => {
    const ctx = await start();
    render(<App ctx={ctx} layout="sidebar-inspector" />);
    const truck = { id: 'feed:t1', name: 'Truck 1', kind: 'truck', transform: { position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1, 1, 1] as [number, number, number] }, meta: { source: 'feed' } };
    act(() => {
      ctx.api.store.dispatch({ type: 'entity/add', entity: truck }, { source: 'remote' });
      ctx.api.store.dispatch({ type: 'entity/replace', entity: { ...truck, transform: { ...truck.transform, position: [5, 0, 0] } } }, { source: 'remote' });
    });
    expect(screen.getByText('Added Truck 1 (remote)')).toBeInTheDocument();
    expect(screen.queryByText(/Updated Truck 1/)).not.toBeInTheDocument();
    ctx.dispose();
  });
});

describe('hidden data entities', () => {
  it('are kept out of the scene list and the activity log', async () => {
    const ctx = await start();
    render(<App ctx={ctx} layout="sidebar-inspector" />);
    act(() => {
      ctx.api.scene.add({ id: 'state', name: 'Scenario state', meta: { hidden: true } });
      ctx.api.scene.setMeta('state', { tick: 1 });
      ctx.api.scene.add({ name: 'Visible thing' });
    });
    const list = screen.getByRole('listbox', { name: 'Scene entities' });
    expect(within(list).queryByText('Scenario state')).not.toBeInTheDocument();
    expect(within(list).getByText('Visible thing')).toBeInTheDocument();
    expect(screen.queryByText(/Scenario state/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Updated state/)).not.toBeInTheDocument();
    expect(screen.getByText('Added Visible thing')).toBeInTheDocument();
    ctx.dispose();
  });
});

describe('people', () => {
  it('reports the live users through api.people in multi-user mode', async () => {
    const { live, you } = fakeLive(true);
    const ctx = await start({ live });
    act(() => live.setUsers([you, { id: 'bob#2', name: 'Bob', color: '#17bebb', role: 'viewer', canEdit: false, selection: null }]));
    expect(ctx.api.people.list().map((p) => p.userId)).toEqual(['me', 'bob']);
    expect(ctx.api.people.you()?.name).toBe('Me');
    ctx.dispose();
  });

  it('is a single local person without multi-user sync', async () => {
    const ctx = await start();
    expect(ctx.api.people.list()).toEqual([expect.objectContaining({ id: 'local', canEdit: true })]);
    ctx.dispose();
  });
});

describe('startup messages', () => {
  it('shows messages logged before the activity panel mounted', async () => {
    const scenario: WebScenario = { id: 'early', name: 'Early', setup: ({ api }) => api.log('Logged during startup', 'early') };
    const ctx = await start({ registry: registryFrom({ x: { default: scenario } }) });
    render(<App ctx={ctx} layout="sidebar-inspector" />);
    expect(screen.getByText('[early] Logged during startup')).toBeInTheDocument();
    ctx.dispose();
  });
});

describe('scenario panels', () => {
  it('renders panels from registered scenarios and isolates a failing panel', async () => {
    const Good = () => <p>Good panel body</p>;
    const Broken = () => {
      throw new Error('kaput');
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const scenario: WebScenario = {
      id: 'demo',
      name: 'Demo',
      panels: [
        { id: 'good', title: 'Good panel', region: 'side', component: Good },
        { id: 'broken', title: 'Broken panel', region: 'inspector', component: Broken },
      ],
    };
    const ctx = await start({ registry: registryFrom({ x: { default: scenario } }) });
    render(<App ctx={ctx} layout="sidebar-inspector" />);
    expect(screen.getByText('Good panel body')).toBeInTheDocument();
    expect(screen.getByText(/Broken panel failed/)).toBeInTheDocument();
    expect(screen.getByText('Scenarios: Demo')).toBeInTheDocument();
    ctx.dispose();
  });

  it('runs with no scenarios at all', async () => {
    const ctx = await start({ registry: registryFrom({}) });
    render(<App ctx={ctx} />);
    expect(screen.queryByText(/Scenarios:/)).not.toBeInTheDocument();
    ctx.dispose();
  });
});

describe('empty scene', () => {
  it('shows guidance when the scene and selection are empty', async () => {
    const repo = new MemoryRepository();
    await repo.save(appConfig.sceneId, emptyScene());
    const ctx = await start({ repo });
    render(<App ctx={ctx} />);
    expect(screen.getByText(/The scene is empty/)).toBeInTheDocument();
    expect(screen.getByText(/Select something in the scene/)).toBeInTheDocument();
    ctx.dispose();
  });
});

describe('view-only users', () => {
  it('disables editing controls and shows a View only badge', async () => {
    const ctx = await start();
    ctx.api.selection.set('sample');
    render(<App ctx={ctx} layout="sidebar-inspector" />);
    act(() => ctx.api.store.setReadOnly(true));
    const toolbar = screen.getByRole('toolbar', { name: 'Main toolbar' });
    expect(within(toolbar).getByRole('button', { name: /^Add/ })).toBeDisabled();
    expect(within(toolbar).getByRole('button', { name: 'Delete' })).toBeDisabled();
    expect(screen.getByText('View only')).toBeInTheDocument();
    expect(screen.getByLabelText('Position X')).toBeDisabled();
    ctx.dispose();
  });

  it('makes a signed-in viewer read-only from the start', async () => {
    const session: Session = { required: true, user: { id: 'v', name: 'Vera Viewer', role: 'viewer' }, getToken: async () => 't', fetch: (...a) => fetch(...a), signOut: vi.fn() };
    const ctx = await start({ session });
    expect(ctx.api.permissions.canEdit()).toBe(false);
    render(<App ctx={ctx} layout="sidebar-inspector" />);
    const menu = screen.getByTestId('user-menu');
    expect(menu).toHaveTextContent('Vera Viewer');
    expect(menu).toHaveTextContent('viewer');
    await userEvent.click(within(menu).getByRole('button', { name: 'Sign out' }));
    expect(session.signOut).toHaveBeenCalled();
    ctx.dispose();
  });
});

/** A stand-in live connection driven by the test. */
function fakeLive(hadScene: boolean) {
  const listeners = new Set<() => void>();
  let users: LiveUser[] = [];
  const you: LiveUser = { id: 'me', name: 'Me', color: '#e4572e', role: 'operator', canEdit: true, selection: null };
  const live: LiveConnection & { setUsers: (u: LiveUser[]) => void } = {
    start: vi.fn(async () => hadScene),
    stop: vi.fn(),
    getStatus: () => 'live',
    getUsers: () => users,
    getYou: () => you,
    pendingCount: () => 0,
    subscribe: (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    setUsers(u) {
      users = u;
      for (const l of listeners) l();
    },
  };
  return { live, you };
}

describe('multi-user mode', () => {
  it('seeds the sample through the live connection when the server has no scene', async () => {
    const { live } = fakeLive(false);
    const changed = vi.fn();
    const ctx = await start({ live });
    ctx.api.store.events.on('scene:changed', changed);
    expect(live.start).toHaveBeenCalled();
    expect(ctx.api.scene.get('sample')).toBeDefined();
    ctx.dispose();
    expect(live.stop).toHaveBeenCalled();
  });

  it('does not seed when the server already has a scene', async () => {
    const { live } = fakeLive(true);
    const ctx = await start({ live });
    expect(ctx.api.scene.list()).toHaveLength(0);
    ctx.dispose();
  });

  it('shows who is online and the live status', async () => {
    const { live, you } = fakeLive(true);
    const ctx = await start({ live });
    render(<App ctx={ctx} layout="sidebar-inspector" />);
    act(() => live.setUsers([you, { id: 'b', name: 'Bob Builder', color: '#17bebb', role: 'admin', canEdit: true, selection: null }]));
    expect(screen.getByTestId('presence')).toHaveTextContent('2 online');
    expect(screen.getByTitle('Bob Builder — admin')).toHaveTextContent('BB');
    expect(screen.getByTestId('live-status')).toHaveTextContent('Live: 2 online');
    ctx.dispose();
  });
});

describe('sign-in screen', () => {
  it('starts the sign-in redirect', async () => {
    const signIn = vi.fn(async () => {});
    render(<SignIn session={{ required: true, user: null, provider: 'keycloak', signIn, getToken: async () => undefined, fetch }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with Keycloak' }));
    expect(signIn).toHaveBeenCalled();
  });
});

describe('scene-owning scenarios and runtimes', () => {
  const big: WebScenario = { id: 'big', name: 'Big scenario', ownsScene: true };
  const runtime = {
    id: 'big',
    routes: [{ method: 'GET' as const, path: 'hello/:who', handler: (req: { params: Record<string, string> }) => ({ hi: req.params.who }) }],
    start: (ctx: Parameters<NonNullable<import('@app/core').ScenarioRuntime['start']>>[0]) => {
      ctx.scene.apply({ type: 'entity/add', entity: { id: 'big:state', name: 's', kind: 'x', transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, meta: { hidden: true, where: ctx.where } } });
    },
  };

  it('opens the main scene with the sample by default and offers the scenario in the Scenario menu', async () => {
    window.history.replaceState(null, '', '/');
    localStorage.clear();
    const ctx = await start({ registry: registryFrom({ b: { default: big } }), runtimes: [runtime] });
    expect(ctx.scenarios).toEqual({ choices: [{ id: 'big', name: 'Big scenario' }], activeId: null });
    expect(ctx.registry.list()).toEqual([]);
    expect(ctx.api.scene.get('sample')).toBeDefined();
    render(<App ctx={ctx} />);
    expect(screen.getByRole('combobox', { name: 'Scenario' })).toHaveValue('');
    ctx.dispose();
  });

  it('?scenario=<id> opens its own empty scene, runs it and hides the model editing tools', async () => {
    window.history.replaceState(null, '', '/?scenario=big');
    const repo = new MemoryRepository();
    const ctx = await start({ repo, registry: registryFrom({ b: { default: big } }), runtimes: [runtime] });
    try {
      expect(ctx.scenarios.activeId).toBe('big');
      expect(ctx.registry.list().map((s) => s.id)).toEqual(['big']);
      expect(ctx.api.scene.get('sample')).toBeUndefined();
      if (!appConfig.realtime) expect(ctx.api.scene.get('big:state')?.meta.where).toBe('browser');
      if (!appConfig.server) expect(await ctx.api.scenarioApi.get('big', 'hello/ann')).toEqual({ hi: 'ann' });
      render(<App ctx={ctx} />);
      expect(screen.queryByRole('button', { name: appConfig.is3d ? 'Add model' : 'Add item' })).not.toBeInTheDocument();
    } finally {
      ctx.dispose();
      window.history.replaceState(null, '', '/');
    }
  });
});
