const http = require("node:http");
const { SagaOrchestrator } = require("./sagaOrchestrator");
const { getPresetScenario, listPresetScenarios, normalizeScenario } = require("./scenarios");

const orchestrator = new SagaOrchestrator();

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(payload, null, 2));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];

    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

const server = http.createServer(async (request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    sendJson(response, 200, {
      status: "ok",
      service: "saga-vacation-booking-simulator",
    });
    return;
  }

  if (request.method === "GET" && request.url === "/api/scenarios") {
    sendJson(response, 200, {
      status: "ok",
      scenarios: listPresetScenarios(),
    });
    return;
  }

  if (request.method === "POST" && request.url === "/api/bookings") {
    try {
      const body = await readBody(request);
      const result = await orchestrator.run(body);
      sendJson(response, 200, result);
    } catch (error) {
      sendJson(response, 400, {
        status: "error",
        message: error.message || "Invalid request",
      });
    }
    return;
  }

  if (request.method === "POST" && request.url === "/api/bookings/load-test") {
    try {
      const body = await readBody(request);
      const count = Math.max(1, Math.min(Number(body.count || 5), 200));
      const scenario = body.scenarioName ? getPresetScenario(body.scenarioName) : normalizeScenario(body.scenario || {});

      if (!scenario) {
        sendJson(response, 400, {
          status: "error",
          message: `Unknown scenario: ${body.scenarioName}`,
        });
        return;
      }

      const startedAt = Date.now();
      const runs = await Promise.all(
        Array.from({ length: count }, (_, index) =>
          orchestrator.run({
            bookingId: `load-${index + 1}`,
            scenario,
          })
        )
      );

      sendJson(response, 200, {
        status: "ok",
        count,
        durationMs: Date.now() - startedAt,
        successCount: runs.filter((result) => result.status === "success").length,
        failedCount: runs.filter((result) => result.status === "failed").length,
        runs,
      });
    } catch (error) {
      sendJson(response, 500, {
        status: "error",
        message: error.message || "Load test failed",
      });
    }
    return;
  }

  if (request.method === "POST" && request.url === "/api/bookings/demo") {
    try {
      const result = await orchestrator.run({
        bookingId: "demo-booking",
        failStep: "hotel",
      });
      sendJson(response, 200, result);
    } catch (error) {
      sendJson(response, 500, {
        status: "error",
        message: error.message || "Demo run failed",
      });
    }
    return;
  }

  if (request.method === "POST" && request.url === "/api/bookings/demo/network-outage") {
    const result = await orchestrator.run({
      bookingId: "demo-network-outage",
      scenario: getPresetScenario("networkDropFlight"),
    });
    sendJson(response, 200, result);
    return;
  }

  if (request.method === "POST" && request.url === "/api/bookings/demo/slow-taxi") {
    const result = await orchestrator.run({
      bookingId: "demo-slow-taxi",
      scenario: getPresetScenario("slowTaxi"),
    });
    sendJson(response, 200, result);
    return;
  }

  if (request.method === "POST" && request.url === "/api/bookings/demo/broker-retry") {
    const result = await orchestrator.run({
      bookingId: "demo-broker-retry",
      scenario: getPresetScenario("brokerRetry"),
    });
    sendJson(response, 200, result);
    return;
  }

  if (request.method === "POST" && request.url === "/api/bookings/demo/broker-dlq") {
    const result = await orchestrator.run({
      bookingId: "demo-broker-dlq",
      scenario: getPresetScenario("brokerDLQ"),
    });
    sendJson(response, 200, result);
    return;
  }

  if (request.method === "POST" && request.url === "/api/bookings/demo/hotel-outage") {
    const result = await orchestrator.run({
      bookingId: "demo-hotel-outage",
      scenario: getPresetScenario("hotelOutage"),
    });
    sendJson(response, 200, result);
    return;
  }

  sendJson(response, 404, {
    status: "not_found",
    message: "Use GET /health, GET /api/scenarios, or POST /api/bookings",
  });
});

const port = Number(process.env.PORT || 3000);

server.listen(port, () => {
  console.log(`Saga simulator running on http://localhost:${port}`);
});