import { buildProjectSpec, projectNameError } from '@web3d/stack-rules';
import { useEffect, useState, type Dispatch } from 'react';
import { api, ApiError, type GenerateResult, type TargetStatus } from '../api';
import { derive, type Action, type WizardState } from '../state';
import { FolderPicker } from './FolderPicker';

export function GenerateStep({ state, dispatch }: { state: WizardState; dispatch: Dispatch<Action> }) {
  const { selection, conflicts, layout } = derive(state);
  const [picking, setPicking] = useState(false);
  const [target, setTarget] = useState<TargetStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  const [result, setResult] = useState<GenerateResult | null>(null);

  const nameError = state.projectName ? projectNameError(state.projectName) : null;

  // Load the default output folder once.
  useEffect(() => {
    if (state.parentDir) return;
    api
      .defaults()
      .then((d) => dispatch({ type: 'setParentDir', value: d.parentDir }))
      .catch((e) => setError({ message: e instanceof ApiError ? e.message : String(e), details: [] }));
  }, [state.parentDir, dispatch]);

  // Check whether the target folder is free whenever name or folder changes.
  useEffect(() => {
    setTarget(null);
    if (!state.parentDir || !state.projectName || nameError) return;
    const t = setTimeout(() => {
      api.target(state.parentDir, state.projectName).then(setTarget).catch(() => setTarget(null));
    }, 250);
    return () => clearTimeout(t);
  }, [state.parentDir, state.projectName, nameError]);

  const targetBlocked = target !== null && (!target.parentExists || (target.exists && !target.empty));
  const canGenerate = !busy && !!state.projectName && !nameError && !!state.parentDir && conflicts.length === 0 && !targetBlocked;

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const spec = buildProjectSpec({ projectName: state.projectName, layout, selection, answers: state.answers });
      setResult(await api.generate(state.parentDir, spec));
    } catch (e) {
      setError(e instanceof ApiError ? { message: e.message, details: e.details } : { message: String(e), details: [] });
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <section className="step" aria-labelledby="done-title">
        <h1 id="done-title" className="step-title">
          Project generated
        </h1>
        <p className="step-help">
          {result.files.length} files written to <code className="path">{result.path}</code>
        </p>
        <p className="note">Open the README.md in that folder for what to install and how to run it.</p>
        <ul className="file-list">
          {result.files.map((f) => (
            <li key={f}>
              <code>{f}</code>
            </li>
          ))}
        </ul>
        <div className="step-actions">
          <button type="button" className="btn" onClick={() => setResult(null)}>
            Generate another
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="step" aria-labelledby="gen-title">
      <h1 id="gen-title" className="step-title">
        Name and generate
      </h1>
      <p className="step-help">The project is written into a new folder inside the output folder.</p>

      <div className="field">
        <label htmlFor="project-name">Project name</label>
        <input
          id="project-name"
          type="text"
          value={state.projectName}
          placeholder="truck-tracker"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={nameError ? true : undefined}
          aria-describedby="project-name-hint"
          onChange={(e) => dispatch({ type: 'setProjectName', value: e.target.value })}
        />
        <p id="project-name-hint" className={nameError ? 'field-hint error' : 'field-hint'}>
          {nameError ?? 'Lowercase letters, digits and dashes. Used for the folder and package names.'}
        </p>
      </div>

      <div className="field">
        <label htmlFor="parent-dir">Output folder</label>
        <div className="field-row">
          <input
            id="parent-dir"
            type="text"
            value={state.parentDir}
            spellCheck={false}
            onChange={(e) => dispatch({ type: 'setParentDir', value: e.target.value })}
          />
          <button type="button" className="btn" onClick={() => setPicking((p) => !p)}>
            Browse
          </button>
        </div>
        {picking && (
          <FolderPicker
            value={state.parentDir}
            onPick={(p) => {
              dispatch({ type: 'setParentDir', value: p });
              setPicking(false);
            }}
            onClose={() => setPicking(false)}
          />
        )}
        {target && (
          <p className={targetBlocked ? 'field-hint error' : 'field-hint'} data-testid="target-status">
            {!target.parentExists
              ? 'The output folder does not exist.'
              : target.exists && !target.empty
                ? `${target.path} already exists and is not empty. Choose another name.`
                : `Will create ${target.path}`}
          </p>
        )}
      </div>

      {conflicts.length > 0 && <p className="error">Resolve the stack conflicts before generating.</p>}
      {error && (
        <div className="error" role="alert">
          <p>{error.message}</p>
          {error.details.length > 0 && (
            <ul>
              {error.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="step-actions">
        <button type="button" className="btn" onClick={() => dispatch({ type: 'back' })}>
          Back
        </button>
        <button type="button" className="btn btn-primary btn-generate" disabled={!canGenerate} onClick={generate}>
          {busy ? 'Generating…' : 'Generate'}
        </button>
      </div>
    </section>
  );
}
