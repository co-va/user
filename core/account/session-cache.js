import { accountSession } from './index.js';

// One session boundary for every account-scoped in-memory collection.
// A stale response may complete, but it cannot repopulate another account.
export function createAccountCacheScope(onReset) {
  let token = null;
  let revision = null;
  let epoch = 0;

  const reset = () => {
    epoch += 1;
    onReset();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('user:auth-logout', () => {
      token = null;revision=null;
      reset();
    });
  }

  return {
    current() {
      const next=accountSession();
      if(next.token!==token||next.revision!==revision){token=next.token;revision=next.revision;reset();}
      return {token,revision,epoch};
    },
    matches(snapshot) {
      const next=accountSession();
      return snapshot?.token===next.token&&snapshot?.revision===next.revision&&snapshot?.epoch===epoch;
    },
  };
}
