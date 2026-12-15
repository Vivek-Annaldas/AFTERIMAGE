import { useSyncExternalStore } from 'react';

export function useSession(session) {
  useSyncExternalStore(
    (cb) => (session ? session.subscribe(cb) : () => {}),
    () => (session ? session.version : 0),
  );
  return session;
}
