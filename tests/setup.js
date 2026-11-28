// store.js calls localStorage.setItem inside every commit(). Node 22+ ships its own
// read-only localStorage global (empty unless --localstorage-file is set), so a plain
// assignment throws; define an in-memory stand-in instead.
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
    clear: () => { mem.clear(); },
  },
});
