import { useApp } from '../hooks';

/** Signed-in user, their role and Sign out (only when the app has sign-in). */
export function UserMenu() {
  const { session } = useApp();
  if (!session.user) return null;
  return (
    <div className="user-menu" data-testid="user-menu">
      <span className="user-name">{session.user.name}</span>
      {session.user.role && <span className="role-badge">{session.user.role}</span>}
      <button type="button" className="tool" onClick={() => void session.signOut?.()}>
        Sign out
      </button>
    </div>
  );
}
