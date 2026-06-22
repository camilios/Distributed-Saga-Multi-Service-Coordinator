class Outbox {
  constructor(owner, log) {
    this.owner = owner;
    this.log = log;
    this.pendingMessages = [];
  }

  add(topic, message) {
    const record = {
      id: `${this.owner}-${this.pendingMessages.length + 1}-${Date.now()}`,
      topic,
      message: {
        ...message,
        source: message.source || this.owner,
      },
    };

    this.pendingMessages.push(record);
    this.log.record("outbox.added", `${this.owner} queued message for ${topic}`, {
      owner: this.owner,
      topic,
      correlationId: message.correlationId,
      messageType: message.type,
    });

    return record;
  }

  drain() {
    const messages = [...this.pendingMessages];
    this.pendingMessages.length = 0;
    return messages;
  }

  isEmpty() {
    return this.pendingMessages.length === 0;
  }
}

module.exports = {
  Outbox,
};