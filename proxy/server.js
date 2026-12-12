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
  return entry.count > RATE_MAX ? "Rate limit exceeded" : "";
}
function reject(res, code, message, headers = {}) {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify({ error: message }));
  return true;
}
function isApiRequest(req) {
  // cors-proxy rewrites req.url to the upstream URL before redirect/response
  // callbacks. Preserve the request class in proxyState during validation.
  if (typeof req.proxyState?.isApiRequest === "boolean") {
    return req.proxyState.isApiRequest;
  }
  return parsedRequest(req)?.pathname === `/https://${API_HOST}/api/v1/check-update`;
}
function allowedTarget(req, res) {
  const parsed = parsedRequest(req);
  if (!parsed) return reject(res, 400, "Invalid proxy URL");
  const origin = req.headers.origin || "";
  if (!PAGE_ORIGINS.includes(origin)) return reject(res, 403, "Origin not allowed");
  if (isApiRequest(req)) {
    if (req.method !== "GET") return reject(res, 405, "Method not allowed", { allow: "GET" });
    const query = parsed.searchParams;
    const keys = [...query.keys()];
    if (keys.length !== 5 || new Set(keys).size !== 5 ||
        !MODELS.has(query.get("device_type")) || !["0", "1"].includes(query.get("ota_type")) ||
        query.get("lng") !== "en" || query.get("device_id") !== "" ||
        query.get("current_version") !== "V0.0.0" || keys.some((key) =>
          !["device_type", "ota_type", "lng", "device_id", "current_version"].includes(key))) {
      return reject(res, 400, "Unsupported update query");
    }
    req.proxyState.isApiRequest = true;
    return false;
  }
  const fileMatch = parsed.pathname.match(
    /^\/https:\/\/(overseas-static-file\.oss-ap-southeast-1\.aliyuncs\.com|overseas-cdn-file\.xteink\.com)\/firmware\/encrypted\/(ESP32S3_X4_TL_Licorice|ESP32S3_X4_CLA_Licorice|ESP32S3_X4_TL_SSD1677|ESP32S3_X4_CLA_SSD1677)\/.+\/ota_type_[01]\/[^/]+\.xota$/
  );
  if (fileMatch) {
    if (req.method !== "GET") return reject(res, 405, "Method not allowed", { allow: "GET" });
    req.proxyState.isApiRequest = false;
    return false;
  }
  return reject(res, 404, "Target is not an allowed XTEINK EN firmware resource");
}
const server = createServer({
  proxyHttps: true,
  originWhitelist: PAGE_ORIGINS,
  maxRedirects: 3,
  removeHeaders: ["cookie", "authorization", "proxy-authorization"],
  isEmptyOriginAllowed: false,
  handleInitialRequest: allowedTarget,
  checkRateLimit: rateLimit,
  isAllowedToFollowRedirect: (req, res, proxyReq, proxyRes, next) => {
    // cors-proxy resolves Location against the current URL and supplies the
    // parsed destination as the fifth callback argument.
    if (!next || next.protocol !== "https:") return false;
    return isApiRequest(req)
      ? next.hostname === API_HOST
      : FILE_HOSTS.has(next.hostname);
  },
  handleResponse: (req, res, proxyReq, proxyRes) => {
    const apiRequest = isApiRequest(req);
    const allowed = apiRequest ? new Set([API_HOST]) : FILE_HOSTS;
    // proxyState.location tracks the actual upstream URL after allowed redirects.
    if (!allowed.has(req.proxyState.location?.hostname)) {
      return reject(res, 502, "Upstream redirect escaped the allowlist");
    }
    const lengthHeader = proxyRes.headers["content-length"];
    if (!apiRequest && lengthHeader !== undefined) {
      const length = Number(lengthHeader);
      if (!Number.isSafeInteger(length) || length < 0 || length > MAX_FIRMWARE_BYTES) {
        return reject(res, 413, "Firmware package exceeds size limit");
      }
    }
    return false;
  }
});
server.listen(PORT, () => console.log(`Licorice restricted CORS bridge listening on :${PORT}`));
