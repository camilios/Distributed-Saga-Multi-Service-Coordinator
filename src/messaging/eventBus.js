class EventBus {
  constructor(log) {
    this.log = log;
    this.subscribers = new Map();
  }

  subscribe(topic, handler) {
    if (!this.subscribers.has(topic)) {
      this.subscribers.set(topic, new Set());
    }

    const handlers = this.subscribers.get(topic);
    handlers.add(handler);

    return () => {
      handlers.delete(handler);
      if (handlers.size === 0) {
        this.subscribers.delete(topic);
      }
    };
  }

  async publish(topic, message) {
    this.log.record("bus.published", `Published message on ${topic}`, {
      topic,
      correlationId: message.correlationId,
      source: message.source,
    });

    const handlers = this.subscribers.get(topic);
    if (!handlers || handlers.size === 0) {
      return;
    }

    for (const handler of [...handlers]) {
      await handler(message);
    }
  }
}

module.exports = {
  EventBus,
};