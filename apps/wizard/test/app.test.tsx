import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { initialState, reducer, type WizardState } from '../src/state';

function finishedQuestions(step: WizardState['step'] = 'stack'): WizardState {
  let s = initialState;
  for (let i = 0; i < 50 && s.step === 'questions'; i++) s = reducer(s, { type: 'next' });
  return { ...s, step };
}

function mockFetch(handlers: Record<string, (body?: unknown) => { status?: number; json: unknown }>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const key = Object.keys(handlers).find((k) => url.startsWith(k));
    if (!key) return new Response(JSON.stringify({ error: 'unmocked' }), { status: 404 });
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const r = handlers[key]!(body);
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200 });
  });
}

describe('questions', () => {
  it('shows the first question and advances with Next', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole('heading', { name: /How central is 3D/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: /What does the 3D scene represent/ })).toBeInTheDocument();
  });

  it('updates the live stack panel when an answer changes', async () => {
    const user = userEvent.setup();
    render(<App />);
    const panel = screen.getByRole('complementary', { name: 'Stack so far' });
    expect(within(panel).getByText('React Three Fiber (three.js)')).toBeInTheDocument();
    await user.click(screen.getByLabelText(/No 3D needed/));
    expect(within(panel).queryByText('React Three Fiber (three.js)')).not.toBeInTheDocument();
  });

  it('shows unavailable options as disabled', async () => {
    const user = userEvent.setup();
    const s: WizardState = { ...initialState, answers: { users: 'multi-user-live' } };
    render(<App initial={s} />);
    // jump to the auth question via the rail is not possible yet; step through instead
    for (let i = 0; i < 10; i++) {
      if (screen.queryByRole('heading', { name: /Who should be able to sign in/ })) break;
      await user.click(screen.getByRole('button', { name: 'Next' }));
    }
    expect(screen.getByLabelText(/App-managed usernames/)).toBeDisabled();
  });
});

describe('layout step', () => {
  it('offers three layouts with one recommended, and selects on click', async () => {
    const user = userEvent.setup();
    render(<App initial={finishedQuestions('layout')} />);
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(3);
    expect(screen.getAllByText('Recommended')).toHaveLength(1);
    await user.click(screen.getByRole('radio', { name: /Top bar \+ viewport/ }));
    expect(screen.getByRole('radio', { name: /Top bar \+ viewport/ })).toHaveAttribute('aria-checked', 'true');
  });
});

describe('stack step', () => {
  it('lists every component with a dropdown and disables unavailable options', () => {
    render(<App initial={finishedQuestions()} />);
    const engine = screen.getByLabelText('3D engine') as HTMLSelectElement;
    const babylon = within(engine).getByRole('option', { name: /Babylon/ });
    expect(babylon).toBeDisabled();
    const ktx = within(screen.getByLabelText('Texture compression')).getByRole('option', { name: /KTX2/ });
    expect(ktx).toBeDisabled();
  });

  it('shows a conflict for an override, blocks Continue, and fixes it with one click', async () => {
    const user = userEvent.setup();
    render(<App initial={finishedQuestions()} />);
    await user.selectOptions(screen.getByLabelText('Real-time sync'), 'websocket');
    expect(screen.getByRole('alert')).toHaveTextContent(/needs Backend server/);
    expect(screen.getByRole('button', { name: 'Continue to generate' })).toBeDisabled();
    expect(screen.getByText('Changed')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Change Backend server to Node.js/ }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue to generate' })).toBeEnabled();
  });

  it('resets overrides to the recommendation', async () => {
    const user = userEvent.setup();
    render(<App initial={finishedQuestions()} />);
    await user.selectOptions(screen.getByLabelText('Mesh compression'), 'draco');
    await user.click(screen.getByRole('button', { name: 'Reset to recommended' }));
    expect((screen.getByLabelText('Mesh compression') as HTMLSelectElement).value).toBe('meshopt');
  });

  it('shows the planned project structure', () => {
    render(<App initial={finishedQuestions()} />);
    expect(screen.getByText('scenarios/rts-silicon/')).toBeInTheDocument();
  });
});

describe('generate step', () => {
  it('loads the default folder, validates the name, checks the target and generates', async () => {
    const user = userEvent.setup();
    let generated: unknown;
    mockFetch({
      '/api/defaults': () => ({ json: { parentDir: 'C:\\Projects' } }),
      '/api/target': () => ({ json: { path: 'C:\\Projects\\demo-app', parentExists: true, exists: false, empty: true } }),
      '/api/generate': (body) => {
        generated = body;
        return { json: { path: 'C:\\Projects\\demo-app', files: ['README.md', 'project.spec.json'] } };
      },
    });
    render(<App initial={finishedQuestions('generate')} />);

    await waitFor(() => expect(screen.getByLabelText('Output folder')).toHaveValue('C:\\Projects'));
    const generate = screen.getByRole('button', { name: 'Generate' });
    expect(generate).toBeDisabled();

    await user.type(screen.getByLabelText('Project name'), 'Bad Name');
    expect(screen.getByText(/Use lowercase letters/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Project name'));
    await user.type(screen.getByLabelText('Project name'), 'demo-app');

    await waitFor(() => expect(screen.getByTestId('target-status')).toHaveTextContent('Will create C:\\Projects\\demo-app'));
    await user.click(screen.getByRole('button', { name: 'Generate' }));

    expect(await screen.findByRole('heading', { name: 'Project generated' })).toBeInTheDocument();
    expect(generated).toMatchObject({ parentDir: 'C:\\Projects', spec: { projectName: 'demo-app' } });
  });

  it('blocks generating into a non-empty folder', async () => {
    const user = userEvent.setup();
    mockFetch({
      '/api/defaults': () => ({ json: { parentDir: '/p' } }),
      '/api/target': () => ({ json: { path: '/p/taken', parentExists: true, exists: true, empty: false } }),
    });
    render(<App initial={finishedQuestions('generate')} />);
    await waitFor(() => expect(screen.getByLabelText('Output folder')).toHaveValue('/p'));
    await user.type(screen.getByLabelText('Project name'), 'taken');
    await waitFor(() => expect(screen.getByTestId('target-status')).toHaveTextContent(/already exists/));
    expect(screen.getByRole('button', { name: 'Generate' })).toBeDisabled();
  });

  it('shows server errors with details', async () => {
    const user = userEvent.setup();
    mockFetch({
      '/api/defaults': () => ({ json: { parentDir: '/p' } }),
      '/api/target': () => ({ json: { path: '/p/x', parentExists: true, exists: false, empty: true } }),
      '/api/generate': () => ({ status: 400, json: { error: 'The project spec is not valid.', details: ['Layout is missing.'] } }),
    });
    render(<App initial={finishedQuestions('generate')} />);
    await waitFor(() => expect(screen.getByLabelText('Output folder')).toHaveValue('/p'));
    await user.type(screen.getByLabelText('Project name'), 'x');
    await waitFor(() => expect(screen.getByTestId('target-status')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Generate' }));
    expect(await screen.findByText('Layout is missing.')).toBeInTheDocument();
  });

  it('explains when the service is not running', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    render(<App initial={finishedQuestions('generate')} />);
    expect(await screen.findByText(/generator service is not running/)).toBeInTheDocument();
  });

  it('browses folders with the folder picker', async () => {
    const user = userEvent.setup();
    mockFetch({
      '/api/defaults': () => ({ json: { parentDir: '/p' } }),
      '/api/fs/list': () => ({ json: { path: '/p', parent: '/', dirs: ['alpha', 'beta'], drives: [] } }),
    });
    render(<App initial={finishedQuestions('generate')} />);
    await waitFor(() => expect(screen.getByLabelText('Output folder')).toHaveValue('/p'));
    await user.click(screen.getByRole('button', { name: 'Browse' }));
    const dialog = await screen.findByRole('dialog', { name: 'Choose output folder' });
    expect(within(dialog).getByRole('button', { name: 'alpha' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Use this folder' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
