import type { Session } from './session-types';

/** This application has no sign-in. */
export async function startSession(): Promise<Session> {
  return { required: false, user: null, getToken: async () => undefined, fetch: (...args) => fetch(...args) };
}
