/** Minimal publish/subscribe hub that lets modules react to each other without importing each other. */
export class EventBus {
  constructor() {
    this.listeners = new Map();
  }

  /** Subscribes a handler and returns a function that unsubscribes it. */
  on(type, handler) {
    let handlers = this.listeners.get(type);
    if (!handlers) {
      handlers = new Set();
      this.listeners.set(type, handlers);
    }
    handlers.add(handler);
    return () => this.off(type, handler);
  }

  /** Subscribes a handler for a single event and returns a function that unsubscribes it. */
  once(type, handler) {
    const unsubscribe = this.on(type, (payload) => {
      unsubscribe();
      handler(payload);
    });
    return unsubscribe;
  }

  off(type, handler) {
    const handlers = this.listeners.get(type);
    if (!handlers) return;
    handlers.delete(handler);
    if (handlers.size === 0) this.listeners.delete(type);
  }

  emit(type, payload) {
    const handlers = this.listeners.get(type);
    if (!handlers) return;
    // Iterate over a copy so handlers can safely subscribe or unsubscribe while running.
    for (const handler of [...handlers]) handler(payload);
  }

  clear() {
    this.listeners.clear();
  }
}
