const { SagaOrchestrator } = require("./sagaOrchestrator");

async function runDemo() {
  const orchestrator = new SagaOrchestrator();

  console.log("\n=== Successful booking ===");
  await orchestrator.run({
    bookingId: "demo-success",
    scenario: {
      steps: {
        flight: { delayMs: 80 },
        hotel: { delayMs: 90 },
        taxi: { delayMs: 70 },
        payment: { delayMs: 60 },
        notification: { delayMs: 50 },
      },
    },
  });

  console.log("\n=== Booking with hotel failure ===");
  await orchestrator.run({
    bookingId: "demo-hotel-failure",
    failStep: "hotel",
  });

  console.log("\n=== Booking with payment failure ===");
  await orchestrator.run({
    bookingId: "demo-payment-failure",
    failStep: "payment",
  });
}

runDemo().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});