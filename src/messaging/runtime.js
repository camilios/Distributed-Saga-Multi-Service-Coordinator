class MessagingRuntime {
  constructor({ log, bus, outboxes }) {
    this.log = log;
    this.bus = bus;
    this.outboxes = outboxes;
    this.deadLetterQueue = [];
    this.maxRetries = 3;
    this.retryDelayMs = 75;
  }

  async flush(owner) {
    const outbox = this.outboxes[owner];
    if (!outbox || outbox.isEmpty()) {
      return;
    }

    const messages = outbox.drain();
    for (const record of messages) {
      this.log.record("outbox.dispatch", `${owner} dispatching ${record.topic}`, {
        owner,
        topic: record.topic,
        correlationId: record.message.correlationId,
      });
      await this.dispatchWithRetry(record);
    }
  }

  async sendCommand({ owner, topic, message }) {
    this.outboxes[owner].add(topic, message);
    await this.flush(owner);
  }

  waitFor(topic, correlationId) {
    return new Promise((resolve) => {
      const unsubscribe = this.bus.subscribe(topic, (message) => {
        if (message.correlationId !== correlationId) {
          return;
        }

        unsubscribe();
        resolve(message);
      });
    });
  }

  async dispatchWithRetry(record) {
    for (let attempt = 1; attempt <= this.maxRetries; attempt += 1) {
      try {
        this.log.record("bus.dispatch.attempt", `Dispatch attempt ${attempt} for ${record.topic}`, {
          topic: record.topic,
          attempt,
          correlationId: record.message.correlationId,
        });

        if (record.message.dispatchFailuresRemaining > 0) {
          record.message.dispatchFailuresRemaining -= 1;
          throw new Error("Simulated broker interruption");
        }

        await this.bus.publish(record.topic, record.message);
        this.log.record("bus.dispatch.ok", `Dispatched ${record.topic}`, {
          topic: record.topic,
          attempt,
          correlationId: record.message.correlationId,
        });
        return;
      } catch (error) {
        this.log.record("bus.dispatch.retry", `Dispatch failed for ${record.topic}`, {
          topic: record.topic,
          attempt,
          correlationId: record.message.correlationId,
          reason: error.message,
        });

        if (attempt === this.maxRetries) {
          const deadLetterEntry = {
            topic: record.topic,
            message: record.message,
            attempts: attempt,
            reason: error.message,
            timestamp: new Date().toISOString(),
          };

          this.deadLetterQueue.push(deadLetterEntry);
          this.log.record("bus.dlq", `Message moved to dead-letter queue for ${record.topic}`, {
            topic: record.topic,
            attempts: attempt,
            correlationId: record.message.correlationId,
            reason: error.message,
          });
          const deadLetterError = new Error(`Message moved to dead-letter queue for ${record.topic}`);
          deadLetterError.reason = error.message;
          deadLetterError.topic = record.topic;
          throw deadLetterError;
        }

        await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs * attempt));
      }
    }
  }
}

module.exports = {
  MessagingRuntime,
};