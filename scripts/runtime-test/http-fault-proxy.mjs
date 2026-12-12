import http from "node:http";
import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const modes = new Set([
  "pass-through",
  "delay-response",
  "drop-ack-after-upstream",
  "fail-before-upstream",
  "slow-network",
]);
const mode = process.env.BIDWAR_FAULT_MODE ?? "pass-through";
const target = new URL(process.env.BIDWAR_TEST_API_TARGET ?? "http://127.0.0.1:4100");
const port = Number(process.env.BIDWAR_FAULT_PROXY_PORT ?? "4102");
const delayMs = Math.max(0, Number(process.env.BIDWAR_FAULT_DELAY_MS ?? "2000"));
const chunkBytes = Math.max(256, Number(process.env.BIDWAR_FAULT_CHUNK_BYTES ?? "1024"));
const redactedKey = (key) => key ? `${key.slice(0, 4)}…${key.slice(-4)}` : null;
const hash = (data) => createHash("sha256").update(data).digest("hex");

if (!modes.has(mode)) throw new Error(`Unsupported BIDWAR_FAULT_MODE: ${mode}`);
if (target.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(target.hostname)) {
  throw new Error("Fault proxy target must be an HTTP localhost API instance.");
}
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid proxy port.");

function log(event, details) {
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...details }));
}

function responseHeaders(headers) {
  const next = { ...headers };
  for (const name of ["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailers", "transfer-encoding", "upgrade"]) {
    delete next[name];
  }
  return next;
}

const server = http.createServer((clientRequest, clientResponse) => {
  const requestMode = String(clientRequest.headers["x-test-fault-mode"] ?? mode);
  const requestId = String(clientRequest.headers["x-test-correlation-id"] ?? randomUUID());
  const idempotencyKey = String(clientRequest.headers["idempotency-key"] ?? "");
  const pathname = new URL(clientRequest.url ?? "/", "http://localhost").pathname;
  const requestedDelay = Number(clientRequest.headers["x-test-fault-delay-ms"]);
  const requestDelayMs = Number.isInteger(requestedDelay) && requestedDelay >= 0 && requestedDelay <= 30000 ? requestedDelay : delayMs;

  if (!modes.has(requestMode)) {
    clientResponse.writeHead(400, { "content-type": "application/json" });
    clientResponse.end(JSON.stringify({ error: "unsupported_test_fault_mode" }));
    return;
  }
  if (requestMode === "drop-ack-after-upstream" && /\/auction\/bid\/?$/.test(pathname) && !idempotencyKey) {
    log("refused_unkeyed_bid_drop", { requestId, method: clientRequest.method, pathname });
    clientResponse.writeHead(428, { "content-type": "application/json" });
    clientResponse.end(JSON.stringify({ error: "Idempotency-Key required for dropped bid acknowledgment" }));
    return;
  }

  log("request", {
    requestId,
    mode: requestMode,
    method: clientRequest.method,
    pathname,
    idempotencyKey: redactedKey(idempotencyKey),
    delayMs: requestDelayMs,
  });

  if (requestMode === "fail-before-upstream" && clientRequest.method === "POST" && /\/auction\/bid\/?$/.test(pathname)) {
    const payloadHash = createHash("sha256");
    void (async () => {
      for await (const chunk of clientRequest) payloadHash.update(chunk);
      log("request_failed_before_upstream", { requestId, pathname, statusCode: 503,
        payloadFingerprint: payloadHash.digest("hex"), idempotencyKey: redactedKey(idempotencyKey) });
      if (!clientResponse.destroyed) {
        clientResponse.writeHead(503, { "content-type": "application/json" });
        clientResponse.end(JSON.stringify({ error: "test_network_failure_before_upstream" }));
      }
    })();
    return;
  }

  const upstreamRequest = http.request(
    {
      hostname: target.hostname,
      port: target.port || 80,
      method: clientRequest.method,
      path: `${pathname}${new URL(clientRequest.url ?? "/", "http://localhost").search}`,
      headers: {
        ...clientRequest.headers,
        host: target.host,
        "x-test-correlation-id": requestId,
      },
    },
    (upstreamResponse) => {
      const statusCode = upstreamResponse.statusCode ?? 502;
      const headers = responseHeaders(upstreamResponse.headers);

      if (requestMode === "pass-through") {
        upstreamResponse.on("end", () => log("upstream_response_complete", {
          requestId, mode: requestMode, statusCode, idempotencyKey: redactedKey(idempotencyKey),
        }));
        clientResponse.writeHead(statusCode, headers);
        upstreamResponse.pipe(clientResponse);
        return;
      }

      if (requestMode === "slow-network") {
        clientResponse.writeHead(statusCode, headers);
        void (async () => {
          try {
            for await (const incoming of upstreamResponse) {
              const chunk = Buffer.from(incoming);
              for (let offset = 0; offset < chunk.length; offset += chunkBytes) {
                if (clientResponse.destroyed) return;
                const accepted = clientResponse.write(chunk.subarray(offset, offset + chunkBytes));
                if (!accepted) await new Promise((resolve) => clientResponse.once("drain", resolve));
                await delay(requestDelayMs);
              }
            }
            clientResponse.end();
          } catch (error) {
            log("slow_response_failed", { requestId, message: String(error) });
            clientResponse.destroy();
          }
        })();
        return;
      }

      const responseChunks = [];
      upstreamResponse.on("data", (chunk) => responseChunks.push(Buffer.from(chunk)));
      upstreamResponse.on("end", async () => {
        const body = Buffer.concat(responseChunks);
        log("upstream_response_complete", { requestId, mode: requestMode, statusCode, responseBytes: body.length, idempotencyKey: redactedKey(idempotencyKey) });
        if (requestMode === "drop-ack-after-upstream") {
          log("ack_dropped", { requestId, statusCode, idempotencyKey: redactedKey(idempotencyKey) });
          clientResponse.destroy();
          return;
        }
        if (requestDelayMs) await delay(requestDelayMs);
        if (clientResponse.destroyed) return;
        clientResponse.writeHead(statusCode, headers);
        clientResponse.end(body);
      });
    },
  );

  upstreamRequest.on("error", (error) => {
    if (!clientResponse.destroyed) {
      clientResponse.writeHead(502, { "content-type": "application/json" });
      clientResponse.end(JSON.stringify({ error: "test_proxy_upstream_failed" }));
    }
    log("upstream_error", { requestId, message: error.message });
  });
  clientRequest.on("aborted", () => {
    log("client_disconnected_during_request", { requestId, idempotencyKey: redactedKey(idempotencyKey) });
    upstreamRequest.destroy();
  });
  clientResponse.on("close", () => {
    if (!clientResponse.writableEnded) {
      log("client_disconnected_before_response_end", { requestId, idempotencyKey: redactedKey(idempotencyKey) });
      upstreamRequest.destroy();
    }
  });

  void (async () => {
    try {
      const payloadHash = pathname.endsWith("/auction/bid") ? createHash("sha256") : null;
      for await (const chunk of clientRequest) {
        if (requestMode === "slow-network") await delay(requestDelayMs);
        payloadHash?.update(chunk);
        if (!upstreamRequest.write(chunk)) await new Promise((resolve) => upstreamRequest.once("drain", resolve));
      }
      if (payloadHash) log("request_body_complete", { requestId, pathname, payloadFingerprint: payloadHash.digest("hex"), idempotencyKey: redactedKey(idempotencyKey) });
      upstreamRequest.end();
    } catch (error) {
      log("client_upload_failed", { requestId, message: String(error) });
      upstreamRequest.destroy();
    }
  })();
});

server.listen(port, "127.0.0.1", () => {
  log("listening", { host: "127.0.0.1", port, target: target.origin, defaultMode: mode, delayMs, chunkBytes });
});
