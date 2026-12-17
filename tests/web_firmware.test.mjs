import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../web/firmware.js", import.meta.url), "utf8");
const firmware = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
const { FirmwareHistoryStore, ReleaseClient, CHANNELS, DEVICES } = firmware;

function manifest(device = DEVICES.x4pro, channel = CHANNELS.licorice, version = "26121707") {
  const model = channel.id === "licorice" ? device.licoriceModel : device.model;
  const digest = "a".repeat(64);
  return {
    version,
    download_url: `https://overseas-cdn-file.xteink.com/firmware/encrypted/${model}/archive/ota_type_${channel.otaType}/firmware-${version}.xota`,
    size: 458,
    plain_size: 256,
    ota_type: channel.otaType,
    ota_format: "encrypted_v1",
    plain_sha256: digest,
    checksum: { sha256: digest },
    upload_time: "2026-12-17T12:54:21Z",
    change_log: `Release ${version}`
  };
}

function storage(initial = null) {
  const data = new Map(initial ? [["xteink-os-downloader:release-history:v1", initial]] : []);
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    data
  };
}

test("stores and revalidates previously received releases for the selected channel", () => {
  const local = storage();
  const history = new FirmwareHistoryStore(local);
  const client = new ReleaseClient("x4pro", "licorice");
  const old = client.parse(manifest(DEVICES.x4pro, CHANNELS.licorice, "26121201"));
  const current = client.parse(manifest());

  assert.equal(history.remember(old), true);
  assert.equal(history.remember(current), true);
  assert.deepEqual(history.list(client).map((release) => release.version), ["26121707", "26121201"]);
  assert.equal(history.list(new ReleaseClient("x4pro", "xtos")).length, 0);
  assert.equal(history.list(new ReleaseClient("x4classic", "licorice")).length, 0);
});

test("rejects corrupted or cross-channel manifests from browser storage", () => {
  const local = storage();
  const history = new FirmwareHistoryStore(local);
  const client = new ReleaseClient("x4pro", "licorice");
  const valid = client.parse(manifest());
  history.remember(valid);
  const raw = JSON.parse(local.getItem("xteink-os-downloader:release-history:v1"));
  raw.releases.push({ deviceId: "x4pro", channelId: "licorice", manifest: { ...manifest(), download_url: "https://attacker.example/file.xota" } });
  raw.releases.push({ deviceId: "x4pro", channelId: "xtos", manifest: manifest(DEVICES.x4pro, CHANNELS.xtos, "26121201") });
  raw.releases.push(...Array.from({ length: 140 }, (_, index) => ({
    deviceId: "x4pro", channelId: "licorice", manifest: { ...manifest(), version: `bad-${index}`, download_url: "https://attacker.example/file.xota" }
  })));
  local.setItem("xteink-os-downloader:release-history:v1", JSON.stringify(raw));

  assert.deepEqual(history.list(client).map((release) => release.version), ["26121707"]);
  assert.equal(history.remember({ ...valid, manifest: { ...valid.manifest, download_url: "https://attacker.example/file.xota" } }), false);
  assert.equal(history.remember(valid), true);
  const cleaned = JSON.parse(local.getItem("xteink-os-downloader:release-history:v1"));
  assert.equal(cleaned.releases.length, 2);
  assert.equal(history.list(new ReleaseClient("x4pro", "xtos")).length, 1);
});

test("keeps a bounded history and replaces duplicate versions", () => {
  const history = new FirmwareHistoryStore(storage());
  const client = new ReleaseClient("x4pro", "licorice");
  for (let version = 1; version <= 30; version += 1) {
    history.remember(client.parse(manifest(DEVICES.x4pro, CHANNELS.licorice, String(version))));
  }
  assert.equal(history.list(client).length, 24);
  assert.equal(history.list(client)[0].version, "30");
  assert.equal(history.remember(client.parse(manifest(DEVICES.x4pro, CHANNELS.licorice, "25"))), true);
  assert.equal(history.list(client)[0].version, "25");
  assert.equal(history.list(client).filter((release) => release.version === "25").length, 1);
});

test("handles unavailable and malformed browser storage without breaking the downloader", () => {
  const unavailable = new FirmwareHistoryStore(null);
  const client = new ReleaseClient();
  const release = client.parse(manifest());
  assert.equal(unavailable.remember(release), false);
  assert.deepEqual(unavailable.list(client), []);

  const malformed = new FirmwareHistoryStore({ getItem: () => "{", setItem() { throw new Error("quota"); } });
  assert.deepEqual(malformed.list(client), []);
  assert.equal(malformed.remember(release), false);

  const oversized = new FirmwareHistoryStore({ getItem: () => " ".repeat(1_000_001), setItem() {} });
  assert.deepEqual(oversized.list(client), []);
});
