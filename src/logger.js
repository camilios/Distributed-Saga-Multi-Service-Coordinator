class EventLog {
  constructor(bookingId) {
    this.bookingId = bookingId;
    this.events = [];
  }

  record(type, message, data = {}) {
    const event = {
      index: this.events.length + 1,
      timestamp: new Date().toISOString(),
      bookingId: this.bookingId,
      type,
      message,
      data,
    };

    this.events.push(event);
    console.log(`[${event.timestamp}] ${event.type}: ${event.message}`);
    return event;
  }

  toJSON() {
    return {
      bookingId: this.bookingId,
      events: this.events,
    };
  }
}

module.exports = {
  EventLog,
};