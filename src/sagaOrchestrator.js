const { randomUUID } = require("node:crypto");
const { EventLog } = require("./logger");
const { EventBus } = require("./messaging/eventBus");
const { Outbox } = require("./messaging/outbox");
const { MessagingRuntime } = require("./messaging/runtime");
const { normalizeScenario } = require("./scenarios");
const { createVacationServices } = require("./services/vacationServices");

const criticalSteps = ["flight", "hotel", "taxi", "payment"];

class SagaOrchestrator {
  async run(input = {}) {
    const bookingId = input.bookingId || randomUUID();
    const scenario = normalizeScenario(input.scenario ?? input);
    const log = new EventLog(bookingId);
    const bus = new EventBus(log);
    const runtime = new MessagingRuntime({
      log,
      bus,
      outboxes: {
        orchestrator: new Outbox("orchestrator", log),
      },
    });
    const services = createVacationServices(runtime, log);

    runtime.outboxes.flight = services.flight.outbox;
    runtime.outboxes.hotel = services.hotel.outbox;
    runtime.outboxes.taxi = services.taxi.outbox;
    runtime.outboxes.payment = services.payment.outbox;
    runtime.outboxes.notification = services.notification.outbox;

    services.flight.register(bus);
    services.hotel.register(bus);
    services.taxi.register(bus);
    services.payment.register(bus);
    services.notification.register(bus);

    const completedSteps = [];

    log.record("saga.started", "Saga booking started", {
      bookingId,
    });

    try {
      for (const stepName of criticalSteps) {
        const result = await this.requestStep({
          runtime,
          scenario,
          bookingId,
          stepName,
          log,
        });

        completedSteps.push(stepName);
        log.record("step.completed", `${stepName} step completed`, {
          stepName,
          reservationId: result.reservationId,
        });
      }

      await runtime.sendCommand({
        owner: "orchestrator",
        topic: "events.saga.completed",
        message: {
          type: "saga.completed",
          correlationId: bookingId,
          bookingId,
          scenario,
          completedSteps: [...completedSteps],
          source: "orchestrator",
        },
      });

      if (scenario.notificationBestEffort) {
        await runtime.flush("notification");
      }

      log.record("saga.completed", "Booking finished successfully", {
        bookingId,
        completedSteps: [...completedSteps],
      });

      return {
        status: "success",
        bookingId,
        completedSteps,
        events: log.events,
      };
    } catch (error) {
      log.record("saga.failed", "Booking failed and compensation started", {
        bookingId,
        failedStep: error.stepName,
        reason: error.message,
      });

      const compensations = await this.compensate({
        runtime,
        scenario,
        bookingId,
        completedSteps,
        log,
      });

      log.record("saga.compensated", "Saga ended after compensation", {
        bookingId,
        failedStep: error.stepName,
        compensations,
      });

      return {
        status: "failed",
        bookingId,
        failedStep: error.stepName,
        reason: error.message,
        completedSteps,
        compensations,
        events: log.events,
      };
    }
  }

  async requestStep({ runtime, scenario, bookingId, stepName, log }) {
    const correlationId = `${bookingId}:${stepName}`;
    const responsePromise = runtime.waitFor(`events.${stepName}`, correlationId);

    logStepStart(stepName, bookingId, log);

    await runtime.sendCommand({
      owner: "orchestrator",
      topic: `commands.${stepName}`,
      message: {
        type: `${stepName}.book`,
        action: "book",
        correlationId,
        bookingId,
        scenario,
        source: "orchestrator",
      },
    });

    const result = await responsePromise;

    if (!result.success) {
      const error = new Error(result.reason || `${stepName} step failed`);
      error.stepName = stepName;
      throw error;
    }

    return result;
  }

  async compensate({ runtime, scenario, bookingId, completedSteps, log }) {
    const reversed = [...completedSteps].reverse();
    const compensations = [];

    for (const stepName of reversed) {
      const correlationId = `${bookingId}:${stepName}:cancel`;
      const responsePromise = runtime.waitFor(`events.${stepName}`, correlationId);

      log.record("compensation.started", `${stepName} compensation started`, {
        stepName,
      });

      await runtime.sendCommand({
        owner: "orchestrator",
        topic: `commands.${stepName}`,
        message: {
          type: `${stepName}.cancel`,
          action: "cancel",
          correlationId,
          bookingId,
          scenario,
          source: "orchestrator",
        },
      });

      const result = await responsePromise;
      if (!result.success) {
        const reason = result.reason || `${stepName} compensation failed`;
        log.record("compensation.failed", `${stepName} compensation failed`, {
          stepName,
          reason,
        });
        compensations.push({ stepName, status: "failed", reason });
        continue;
      }

      log.record("compensation.completed", `${stepName} compensation completed`, {
        stepName,
      });
      compensations.push({ stepName, status: "completed" });
    }

    return compensations;
  }
}

function logStepStart(stepName, bookingId, log) {
  log.record("step.started", `${stepName} step started`, {
    stepName,
    bookingId,
  });
}

module.exports = {
  SagaOrchestrator,
};