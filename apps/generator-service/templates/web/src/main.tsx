import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { bootstrap } from './bootstrap';
import { startSession } from './session';
import { SignIn } from './shell/SignIn';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

async function main() {
  const session = await startSession();
  if (session.required && !session.user) {
    root.render(<SignIn session={session} />);
    return;
  }
  const ctx = await bootstrap({ session });
  root.render(
    <StrictMode>
      <App ctx={ctx} />
    </StrictMode>,
  );
}

main().catch((err) => {
  console.error(err);
  root.render(<pre className="fatal">The application could not start: {err instanceof Error ? err.message : String(err)}</pre>);
});
