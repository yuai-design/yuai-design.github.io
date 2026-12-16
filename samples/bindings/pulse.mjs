import { createStreamHub, formatSseFrame } from "@yuai-design/source-ts";

// Create one feed per authorized audience and active demand.
export function pulseFeed(demandId) {
  const hub = createStreamHub();
  return {
    connect(response) {
      response.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
      });
      response.flushHeaders();
      const stop = hub.subscribe(msg => response.write(formatSseFrame(msg)));
      response.once("close", stop);
    },
    heartbeat() {
      return hub.pushStreamDelta(demandId, "append", { kind: "heartbeat" });
    },
  };
}
