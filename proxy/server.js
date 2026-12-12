import createServer from "cors-proxy/src/index.js";
import "dotenv/config";

const PORT = Number(process.env.PORT || 8787);
const PAGE_ORIGINS = (process.env.PAGE_ORIGINS || "").split(",").map((x) => x.trim()).filter(Boolean);
const API_HOST = "api-prod.xteink.cc";
const FILE_HOSTS = new Set([
  "overseas-static-file.oss-ap-southeast-1.aliyuncs.com",
  "overseas-cdn-file.xteink.com"
]);
const MODELS = new Set([
  "ESP32S3_X4_TL_Licorice", "ESP32S3_X4_CLA_Licorice",
  "ESP32S3_X4_TL_SSD1677", "ESP32S3_X4_CLA_SSD1677"
]);
const MAX_FIRMWARE_BYTES = 0x7e0000 + 202;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 60;
const requests = new Map();

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error("PORT must be a valid TCP port");
if (!PAGE_ORIGINS.length || PAGE_ORIGINS.some((origin) => {
  try { const url = new URL(origin); return url.protocol !== "https:" || url.origin !== origin; }
  catch { return true; }
})) {
  throw new Error("PAGE_ORIGINS must contain one or more exact HTTPS origins; refusing to start an unrestricted bridge");
}

function parsedRequest(req) {
  try { return new URL(req.url || "/", "http://proxy.invalid"); }
  catch { return null; }
}
function corsHeaders(req, extra = {}) {
  const origin = req.headers.origin || "";
  return {
    ...(PAGE_ORIGINS.includes(origin) ? {
      "access-control-allow-origin": origin,
      "access-control-expose-headers": "content-length,content-type,etag,last-modified",
      vary: "Origin"
    } : {}),
    "cache-control": "no-store",
    ...extra
  };
}
function rateLimit(req) {
  const key = req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const entry = requests.get(key) || { start: now, count: 0 };
  if (now - entry.start > RATE_WINDOW_MS) {
    entry.start = now;
    entry.count = 0;
  }
  entry.count += 1;
  requests.set(key, entry);
  if (requests.size > 2000) {
    for (const [k, v] of requests) if (now - v.start > RATE_WINDOW_MS) requests.delete(k);
  }
  return entry.count > RATE_MAX;
}
function reject(req, res, code, message, headers = {}) {
  res.writeHead(code, corsHeaders(req, {
    "content-type": "application/json",
    ...headers
  }));
  res.end(JSON.stringify({ error: message }));
  return true;
}
function isApiUrl(parsed) {
  return parsed?.pathname === `/https://${API_HOST}/api/v1/check-update`;
}
function isAllowedApiQuery(query) {
  const keys = [...query.keys()];
  return keys.length === 5 && new Set(keys).size === 5 &&
    MODELS.has(query.get("device_type")) &&
    ["0", "1"].includes(query.get("ota_type")) &&
    query.get("lng") === "en" &&
    query.get("device_id") === "" &&
    query.get("current_version") === "V0.0.0" &&
    keys.every((key) => ["device_type", "ota_type", "lng", "device_id", "current_version"].includes(key));
}
function isAllowedFileUrl(parsed) {
  return /^\/https:\/\/(overseas-static-file\.oss-ap-southeast-1\.aliyuncs\.com|overseas-cdn-file\.xteink\.com)\/firmware\/encrypted\/(ESP32S3_X4_TL_Licorice|ESP32S3_X4_CLA_Licorice|ESP32S3_X4_TL_SSD1677|ESP32S3_X4_CLA_SSD1677)\/.+\/ota_type_[01]\/[^/]+\.xota$/.test(parsed?.pathname || "");
}
function validateTarget(req, res) {
  const parsed = parsedRequest(req);
  if (!parsed) return reject(req, res, 400, "Invalid proxy URL");
  if (isApiUrl(parsed)) {
    if (!isAllowedApiQuery(parsed.searchParams)) return reject(req, res, 400, "Unsupported update query");
    return { api: true, parsed };
  }
  if (isAllowedFileUrl(parsed)) return { api: false, parsed };
  return reject(req, res, 404, "Target is not an allowed XTEINK EN firmware resource");
}
function isApiRequest(req) {
  if (typeof req.proxyState?.isApiRequest === "boolean") return req.proxyState.isApiRequest;
  return isApiUrl(parsedRequest(req));
}
function allowedTarget(req, res) {
  const target = validateTarget(req, res);
  if (target === true) return true;
  if (req.method !== "GET") return reject(req, res, 405, "Method not allowed", { allow: "GET" });
  req.proxyState.isApiRequest = target.api;
  return false;
}

const server = createServer({
  proxyHttps: true,
  originWhitelist: PAGE_ORIGINS,
  maxRedirects: 3,
  removeHeaders: ["cookie", "authorization", "proxy-authorization"],
  isEmptyOriginAllowed: false,
  handleInitialRequest: allowedTarget,
  // Rate limiting is performed in the outer request gate, before OPTIONS
  // and before cors-proxy's own early-response paths.
  checkRateLimit: null,
  isAllowedToFollowRedirect: (req, res, proxyReq, proxyRes, next) => {
    if (!next || next.protocol !== "https:") return false;
    return isApiRequest(req) ? next.hostname === API_HOST : FILE_HOSTS.has(next.hostname);
  },
  handleResponse: (req, res, proxyReq, proxyRes) => {
    const apiRequest = isApiRequest(req);
    const allowed = apiRequest ? new Set([API_HOST]) : FILE_HOSTS;
    if (!allowed.has(req.proxyState.location?.hostname)) {
      return reject(req, res, 502, "Upstream redirect escaped the allowlist");
    }
    const lengthHeader = proxyRes.headers["content-length"];
    if (!apiRequest && lengthHeader !== undefined) {
      const length = Number(lengthHeader);
      if (!Number.isSafeInteger(length) || length < 0 || length > MAX_FIRMWARE_BYTES) {
        return reject(req, res, 413, "Firmware package exceeds size limit");
      }
    }

    // cors-proxy's withCORS() writes '*'. Replace it with the exact,
    // already-validated page origin before the upstream response is sent.
    const headers = corsHeaders(req);
    proxyRes.headers["access-control-allow-origin"] = headers["access-control-allow-origin"];
    proxyRes.headers["access-control-expose-headers"] = headers["access-control-expose-headers"];
    proxyRes.headers.vary = "Origin";
    delete proxyRes.headers["access-control-allow-credentials"];
    return false;
  }
});

// cors-proxy answers OPTIONS before its Origin/target/rate-limit checks.
// Put a strict gate in front of its original handler and handle preflight
// ourselves. The original handler remains responsible for actual proxying.
const [proxyHandler] = server.listeners("request");
server.removeAllListeners("request");
server.on("request", (req, res) => {
  const origin = req.headers.origin || "";
  if (!PAGE_ORIGINS.includes(origin)) {
    reject(req, res, 403, "Origin not allowed");
    return;
  }
  if (rateLimit(req)) {
    reject(req, res, 429, "Rate limit exceeded");
    return;
  }
  if (req.method === "OPTIONS") {
    const target = validateTarget(req, res);
    if (target === true) return;
    const requestedMethod = req.headers["access-control-request-method"];
    if (requestedMethod && requestedMethod.toUpperCase() !== "GET") {
      reject(req, res, 405, "Preflight method not allowed", { allow: "GET" });
      return;
    }
    res.writeHead(204, corsHeaders(req, {
      "access-control-allow-methods": "GET, OPTIONS",
      "access-control-allow-headers": req.headers["access-control-request-headers"] || "",
      "access-control-max-age": "600"
    }));
    res.end();
    return;
  }
  proxyHandler(req, res);
});

server.listen(PORT, () => console.log(`Licorice restricted CORS bridge listening on :${PORT}`));
