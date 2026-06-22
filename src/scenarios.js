const STEP_NAMES = ["flight", "hotel", "taxi", "payment", "notification"];

const PRESET_SCENARIOS = {
  normal: {
    name: "normal",
    description: "Happy path with all services responding normally.",
  },
  hotelOutage: {
    name: "hotelOutage",
    description: "Hotel service is unavailable and triggers compensation.",
    offlineStep: "hotel",
  },
  slowTaxi: {
    name: "slowTaxi",
    description: "Taxi service is slow to respond.",
    slowStep: "taxi",
    delayMs: 1200,
  },
  brokerRetry: {
    name: "brokerRetry",
    description: "The flight command hits temporary broker failures before succeeding.",
    busFailureStep: "flight",
    busFailureAttempts: 2,
  },
  brokerDLQ: {
    name: "brokerDLQ",
    description: "The flight command fails too many times and lands in the DLQ.",
    busFailureStep: "flight",
    busFailureAttempts: 5,
  },
  networkDropFlight: {
    name: "networkDropFlight",
    description: "Network drops the flight reservation response.",
    networkDropStep: "flight",
  },
};

function createDefaultStepMap() {
  return STEP_NAMES.reduce((accumulator, stepName) => {
    accumulator[stepName] = {
      delayMs: 120,
      fail: false,
      failureReason: "",
      compensationFail: false,
      compensationFailureReason: "",
      down: false,
      networkDrop: false,
    };
    return accumulator;
  }, {});
}

function normalizeScenario(input = {}) {
  const steps = createDefaultStepMap();
  const overrides = input.steps ?? {};

  for (const stepName of STEP_NAMES) {
    const override = overrides[stepName] ?? {};
    steps[stepName] = {
      ...steps[stepName],
      ...override,
    };
  }

  if (input.failStep && steps[input.failStep]) {
    steps[input.failStep].fail = true;
    steps[input.failStep].failureReason = input.failReason ?? `${input.failStep} service failed`;
  }

  if (input.slowStep && steps[input.slowStep]) {
    steps[input.slowStep].delayMs = input.delayMs ?? 1000;
  }

  if (input.offlineStep && steps[input.offlineStep]) {
    steps[input.offlineStep].down = true;
  }

  if (input.networkDropStep && steps[input.networkDropStep]) {
    steps[input.networkDropStep].networkDrop = true;
  }

  if (input.compensationFailStep && steps[input.compensationFailStep]) {
    steps[input.compensationFailStep].compensationFail = true;
    steps[input.compensationFailStep].compensationFailureReason =
      input.compensationFailureReason ?? `${input.compensationFailStep} compensation failed`;
  }

  const busFailureStep = input.busFailureStep;
  if (busFailureStep && steps[busFailureStep]) {
    steps[busFailureStep].busFailureAttempts = input.busFailureAttempts ?? 1;
  }

  return {
    steps,
    notificationBestEffort: input.notificationBestEffort !== false,
    busFailureStep,
    busFailureAttempts: input.busFailureAttempts ?? 0,
  };
}

function getPresetScenario(name) {
  const preset = PRESET_SCENARIOS[name];
  if (!preset) {
    return null;
  }

  return normalizeScenario(preset);
}

function listPresetScenarios() {
  return Object.values(PRESET_SCENARIOS).map((preset) => ({
    name: preset.name,
    description: preset.description,
  }));
}

module.exports = {
  STEP_NAMES,
  PRESET_SCENARIOS,
  getPresetScenario,
  listPresetScenarios,
  normalizeScenario,
};