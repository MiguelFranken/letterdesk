import { otel } from "eve/instrumentation/otel";

export default otel({
  tracePolicy: ({ channel, environment }) => {
    // Standalone inbox assessments have no interactive channel.
    const capture = environment === "development" && !!channel;

    return { emit: true, recordInputs: capture, recordOutputs: capture };
  },
});
