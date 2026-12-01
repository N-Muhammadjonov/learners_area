/** Tab-local recovery. Callers validate server/content identity before showing a draft. */
export function sessionDraft(key, onFailure = () => {}) {
  return {
    read() {
      try {
        const value = sessionStorage.getItem(key);
        return value === null ? null : JSON.parse(value);
      } catch {
        onFailure();
        return null;
      }
    },
    write(value) {
      try {
        sessionStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        onFailure();
        return false;
      }
    },
    clear() {
      try { sessionStorage.removeItem(key); }
      catch { onFailure(); }
    },
  };
}
