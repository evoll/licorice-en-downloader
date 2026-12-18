import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";

const origin = "https://evoll.github.io";
let child;
let base;

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}
async function waitForServer(url) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      await fetch(url, { method: "OPTIONS", headers: { Origin: origin } });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Bridge did not start");
}

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ["server.js"], {
    cwd: new URL(".", import.meta.url),
    env: { ...process.env, PORT: String(port), PAGE_ORIGINS: origin },
    stdio: "ignore"
  });
  await waitForServer(base);
});

after(() => {
  child?.kill("SIGTERM");
});

function apiTarget(model, otaType) {
  const query = new URLSearchParams({
    device_type: model,
    current_version: "V0.0.0",
    device_id: "",
    ota_type: String(otaType),
    lng: "en"
  });
  return `/https://api-prod.xteink.cc/api/v1/check-update?${query}`;
}
function fileTarget(host, model, otaType) {
  return `/https://${host}/firmware/encrypted/${model}/release-id/ota_type_${otaType}/firmware.xota?signature=test`;
}
function archiveApiTarget(model) {
  const query = new URLSearchParams({ model_code: model, lang: "en", limit: "50" });
  return `/https://api-prod.xteink.cc/api/v2/public/firmware/full-packages/history?${query}`;
}
function announcementTarget(model) {
  const query = new URLSearchParams({ model_code: model, lang: "en", page: "1", page_size: "20" });
  return `/https://api-prod.xteink.cc/api/v2/public/firmware-announcements/timeline?${query}`;
}
function archiveFileTarget(name, host = "overseas-cdn-file.xteink.com") {
  return `/https://${host}/admin_uploads/firmware/full/202611/05/release/${encodeURIComponent(name)}`;
}

test("blocks requests without an approved Origin", async () => {
  const response = await fetch(`${base}${apiTarget("ESP32S3_X4_TL_Licorice", 1)}`);
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("preflight permits only approved origin and GET", async () => {
  const customHeaders = await fetch(`${base}${apiTarget("ESP32S3_X4_TL_Licorice", 1)}`, {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "x-test" }
  });
  assert.equal(customHeaders.status, 400);
  assert.equal(customHeaders.headers.get("access-control-allow-headers"), null);

  const allowed = await fetch(`${base}${apiTarget("ESP32S3_X4_TL_Licorice", 1)}`, {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
  });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), origin);
  assert.equal(allowed.headers.get("access-control-allow-methods"), "GET, OPTIONS");
  assert.equal(allowed.headers.get("access-control-allow-headers"), null);
  assert.equal(allowed.headers.get("vary"), "Origin");

  const denied = await fetch(`${base}${apiTarget("ESP32S3_X4_TL_Licorice", 1)}`, {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "POST" }
  });
  assert.equal(denied.status, 405);
  assert.equal(denied.headers.get("access-control-allow-origin"), origin);
});

test("accepts both API channel model families during preflight", async () => {
  for (const [model, otaType] of [
    ["ESP32S3_X4_TL_Licorice", 1],
    ["ESP32S3_X4_CLA_Licorice", 1],
    ["ESP32S3_X4_TL_SSD1677", 0],
    ["ESP32S3_X4_CLA_SSD1677", 0]
  ]) {
    const response = await fetch(`${base}${apiTarget(model, otaType)}`, {
      method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
    });
    assert.equal(response.status, 204, model);
  }
});

test("rejects unsupported API models and malformed query parameters", async () => {
  const invalidModel = await fetch(`${base}${apiTarget("ESP32S3_X4_UNKNOWN", 1)}`, {
    method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
  });
  assert.equal(invalidModel.status, 404);

  const malformed = await fetch(`${base}/https://api-prod.xteink.cc/api/v1/check-update?device_type=ESP32S3_X4_TL_Licorice`, {
    method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
  });
  assert.equal(malformed.status, 404);
});

test("validates both CDN hosts and both OTA channel paths", async () => {
  const hosts = [
    "overseas-static-file.oss-ap-southeast-1.aliyuncs.com",
    "overseas-cdn-file.xteink.com"
  ];
  for (const host of hosts) {
    for (const [model, otaType] of [
      ["ESP32S3_X4_TL_Licorice", 1],
      ["ESP32S3_X4_CLA_Licorice", 1],
      ["ESP32S3_X4_TL_SSD1677", 0],
      ["ESP32S3_X4_CLA_SSD1677", 0]
    ]) {
      const response = await fetch(`${base}${fileTarget(host, model, otaType)}`, {
        method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
      });
      assert.equal(response.status, 204, `${host} ${model} ota_type_${otaType}`);
    }
  }
});

test("rejects unknown hosts, wrong file extensions and unsupported methods", async () => {
  const unknownHost = await fetch(`${base}${fileTarget("evil.example", "ESP32S3_X4_TL_Licorice", 1)}`, {
    method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
  });
  assert.equal(unknownHost.status, 404);

  const wrongExtension = await fetch(`${base}/https://overseas-cdn-file.xteink.com/firmware/encrypted/ESP32S3_X4_TL_Licorice/release/ota_type_1/file.bin`, {
    method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
  });
  assert.equal(wrongExtension.status, 404);

  const post = await fetch(`${base}${apiTarget("ESP32S3_X4_TL_Licorice", 1)}`, {
    method: "POST", headers: { Origin: origin }
  });
  assert.equal(post.status, 405);
});

test("rejects model and OTA channel mismatches", async () => {
  const wrongApiChannel = await fetch(`${base}${apiTarget("ESP32S3_X4_TL_Licorice", 0)}`, {
    method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
  });
  assert.equal(wrongApiChannel.status, 404);

  const wrongFileChannel = await fetch(`${base}/https://overseas-cdn-file.xteink.com/firmware/encrypted/ESP32S3_X4_TL_Licorice/release/ota_type_0/file.xota`, {
    method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
  });
  assert.equal(wrongFileChannel.status, 404);
});

test("allows only the two exact full-package history queries", async () => {
  for (const model of ["ESP32S3_X4_TL", "ESP32S3_X4_CLA"]) {
    const response = await fetch(`${base}${archiveApiTarget(model)}`, {
      method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
    });
    assert.equal(response.status, 204, model);
  }
  for (const target of [
    archiveApiTarget("ESP32S3_X4_UNKNOWN"),
    archiveApiTarget("ESP32S3_X4_TL").replace("limit=50", "limit=500"),
    archiveApiTarget("ESP32S3_X4_TL") + "&extra=1"
  ]) {
    const response = await fetch(`${base}${target}`, {
      method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
    });
    assert.equal(response.status, 404);
  }
});

test("allows only bounded model-scoped firmware announcement queries", async () => {
  for (const model of ["ESP32S3_X4_TL", "ESP32S3_X4_CLA"]) {
    const response = await fetch(`${base}${announcementTarget(model)}`, {
      method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
    });
    assert.equal(response.status, 204, model);
  }
  for (const target of [
    announcementTarget("ESP32S3_X4_UNKNOWN"),
    announcementTarget("ESP32S3_X4_TL").replace("page_size=20", "page_size=200"),
    announcementTarget("ESP32S3_X4_TL") + "&extra=1"
  ]) {
    const response = await fetch(`${base}${target}`, {
      method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
    });
    assert.equal(response.status, 404);
  }
});

test("allows archived BINs only from the official full-package CDN path", async () => {
  for (const name of ["XT-Licorice-X4PRO_full-ABC123.bin", "XT-X4CLA_full-ABC123.bin"]) {
    const response = await fetch(`${base}${archiveFileTarget(name)}`, {
      method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
    });
    assert.equal(response.status, 204, name);
  }
  for (const target of [
    archiveFileTarget("X4PRO-full.bin", "evil.example"),
    archiveFileTarget("unrelated.bin"),
    archiveFileTarget("X4PRO_full.bin"),
    archiveFileTarget("X4PRO_full.bin?download=1")
  ]) {
    const response = await fetch(`${base}${target}`, {
      method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
    });
    assert.equal(response.status, 404);
  }
});
