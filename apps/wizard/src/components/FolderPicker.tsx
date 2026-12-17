import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type DirListing } from '../api';

/** Server-backed folder browser (browsers cannot reveal real folder paths on their own). */
export function FolderPicker({ value, onPick, onClose }: { value: string; onPick: (path: string) => void; onClose: () => void }) {
  const [listing, setListing] = useState<DirListing | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (path?: string) => {
    try {
      setError(null);
      setListing(await api.listDirs(path));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void load(value || undefined);
  }, [load, value]);

  const join = (base: string, name: string) => (base.endsWith('\\') || base.endsWith('/') ? base + name : `${base}${base.includes('\\') ? '\\' : '/'}${name}`);

  return (
    <div className="picker" role="dialog" aria-label="Choose output folder">
      {error && <p className="error">{error}</p>}
      {listing && (
        <>
          <p className="picker-path">{listing.path}</p>
          {listing.drives.length > 0 && (
            <div className="picker-drives">
              {listing.drives.map((d) => (
                <button key={d} type="button" className="btn btn-small" onClick={() => load(d)}>
                  {d}
                </button>
              ))}
            </div>
          )}
          <ul className="picker-list">
            {listing.parent && (
              <li>
                <button type="button" className="picker-item" onClick={() => load(listing.parent!)}>
                  .. (up one folder)
                </button>
              </li>
            )}
            {listing.dirs.map((d) => (
              <li key={d}>
                <button type="button" className="picker-item" onClick={() => load(join(listing.path, d))}>
                  {d}
                </button>
              </li>
            ))}
            {listing.dirs.length === 0 && <li className="picker-empty">No sub-folders.</li>}
          </ul>
          <div className="fix-row">
            <button type="button" className="btn btn-primary btn-small" onClick={() => onPick(listing.path)}>
              Use this folder
            </button>
            <button type="button" className="btn btn-small" onClick={onClose}>
              Cancel
            </button>
          </div>
        </>
      )}
    </div>
  );
}
