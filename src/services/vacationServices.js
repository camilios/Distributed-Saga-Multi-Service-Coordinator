const { Outbox } = require("../messaging/outbox");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class BookingService {
  constructor(name, runtime, log) {
    this.name = name;
    this.runtime = runtime;
    this.log = log;
    this.outbox = new Outbox(name, log);
    this.state = {
      booked: false,
      reservationId: null,
    };
  }

  get commandTopic() {
    return `commands.${this.name}`;
  }

  get responseTopic() {
    return `events.${this.name}`;
  }

  register(bus) {
    bus.subscribe(this.commandTopic, async (message) => {
      await this.handleCommand(message);
      await this.runtime.flush(this.name);
    });
  }

  async handleCommand(message) {
    const { action, correlationId, bookingId, scenario } = message;
    const behavior = scenario.steps[this.name];

    this.log.record("service.command.received", `${this.name} received ${action}`, {
      service: this.name,
      action,
      bookingId,
      correlationId,
    });

    if (behavior.delayMs > 0) {
      await sleep(behavior.delayMs);
    }

    if (action === "book") {
      await this.handleBook({ behavior, correlationId, bookingId, scenario });
      return;
    }

    if (action === "cancel") {
      await this.handleCancel({ behavior, correlationId, bookingId, scenario });
      return;
    }

    this.outbox.add(this.responseTopic, {
      type: `${this.name}.command.ignored`,
      correlationId,
      bookingId,
      service: this.name,
      action,
      success: false,
      reason: `Unsupported action ${action}`,
    });
  }

  async handleBook({ behavior, correlationId, bookingId, scenario }) {
    if (behavior.down) {
      this.outbox.add(this.responseTopic, {
        type: `${this.name}.book.failed`,
        correlationId,
        bookingId,
        service: this.name,
        action: "book",
        success: false,
        reason: `${this.name} service is unavailable`,
      });
      return;
    }

    if (behavior.networkDrop) {
      this.outbox.add(this.responseTopic, {
        type: `${this.name}.book.failed`,
        correlationId,
        bookingId,
        service: this.name,
        action: "book",
        success: false,
        reason: `${this.name} request lost because of a network issue`,
      });
      return;
    }

    if (behavior.fail) {
      this.outbox.add(this.responseTopic, {
        type: `${this.name}.book.failed`,
        correlationId,
        bookingId,
        service: this.name,
        action: "book",
        success: false,
        reason: behavior.failureReason || `${this.name} step failed`,
      });
      return;
    }

    this.state.booked = true;
    this.state.reservationId = `${this.name}-${bookingId}`;

    const dispatchFailuresRemaining =
      scenario.busFailureStep === this.name ? Math.max(0, Number(scenario.busFailureAttempts || 0)) : 0;

    this.outbox.add(this.responseTopic, {
      type: `${this.name}.book.completed`,
      correlationId,
      bookingId,
      service: this.name,
      action: "book",
      success: true,
      reservationId: this.state.reservationId,
      scenario,
      dispatchFailuresRemaining,
    });
  }

  async handleCancel({ behavior, correlationId, bookingId, scenario }) {
    if (behavior.compensationFail) {
      this.outbox.add(this.responseTopic, {
        type: `${this.name}.cancel.failed`,
        correlationId,
        bookingId,
        service: this.name,
        action: "cancel",
        success: false,
        reason: behavior.compensationFailureReason || `${this.name} compensation failed`,
      });
      return;
    }

    this.state.booked = false;
    this.state.reservationId = null;

    this.outbox.add(this.responseTopic, {
      type: `${this.name}.cancel.completed`,
      correlationId,
      bookingId,
      service: this.name,
      action: "cancel",
      success: true,
      scenario,
    });
  }
}

class NotificationService {
  constructor(runtime, log) {
    this.runtime = runtime;
    this.log = log;
    this.outbox = new Outbox("notification", log);
  }

  register(bus) {
    bus.subscribe("events.saga.completed", async (message) => {
      await this.handleBookingCompleted(message);
      await this.runtime.flush("notification");
    });
  }

  async handleBookingCompleted(message) {
    const behavior = message.scenario?.steps?.notification ?? {};

    this.log.record("service.event.received", "notification received saga completion", {
      bookingId: message.bookingId,
      correlationId: message.correlationId,
    });

    if (behavior.delayMs > 0) {
      await sleep(behavior.delayMs);
    }

    if (behavior.fail || behavior.down || behavior.networkDrop) {
      this.outbox.add("events.notification", {
        type: "notification.failed",
        correlationId: message.correlationId,
        bookingId: message.bookingId,
        service: "notification",
        success: false,
        reason: behavior.failureReason || "notification service unavailable",
      });
      return;
    }

    this.outbox.add("events.notification", {
      type: "notification.completed",
      correlationId: message.correlationId,
      bookingId: message.bookingId,
      service: "notification",
      success: true,
    });
  }
}

function createVacationServices(runtime, log) {
  const flight = new BookingService("flight", runtime, log);
  const hotel = new BookingService("hotel", runtime, log);
  const taxi = new BookingService("taxi", runtime, log);
  const payment = new BookingService("payment", runtime, log);
  const notification = new NotificationService(runtime, log);

  return {
    flight,
    hotel,
    taxi,
    payment,
    notification,
  };
}

module.exports = {
  createVacationServices,
};