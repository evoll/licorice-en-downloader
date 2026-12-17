import { ReleaseClient, FirmwareHistoryStore, extractAndVerify, DEVICES, DEFAULT_DEVICE, CHANNELS, DEFAULT_CHANNEL } from "./firmware.js?v=0.4.0-dev";
import { initI18n, t } from "./i18n.js?v=0.4.0-dev";

initI18n();

const $ = (id) => document.getElementById(id);
let savedDevice = DEFAULT_DEVICE;
try { if (["x4pro", "x4classic"].includes(localStorage.getItem("licorice-device"))) savedDevice = localStorage.getItem("licorice-device"); } catch {}
let savedChannel = DEFAULT_CHANNEL;
try { if (Object.hasOwn(CHANNELS, localStorage.getItem("licorice-channel"))) savedChannel = localStorage.getItem("licorice-channel"); } catch {}
const history = new FirmwareHistoryStore();
const state = { release: null, latestVersion: null, releasesByVersion: new Map(), busy: false, controller: null, deviceId: savedDevice, channelId: savedChannel, verifiedUrl: null };
$("deviceSelect").value = state.deviceId;
$("channelSelect").value = state.channelId;
$("deviceName").textContent = DEVICES[state.deviceId].name;
$("versionSelect").setAttribute("aria-label", t("Версия прошивки"));
function updateDeviceTag() {
  $("deviceTag").textContent = t("Неофициальный проект · {device} · {channel}").replace("{device}", DEVICES[state.deviceId].name).replace("{channel}", CHANNELS[state.channelId].name);
}
updateDeviceTag();
window.addEventListener("licorice-language-change", updateDeviceTag);

function status(message, kind = "") {
  $("status").textContent = message;
  $("status").className = "status" + (kind ? " " + kind : "");
}
function bytes(n) {
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat(document.documentElement.lang || "ru-RU", { maximumFractionDigits: 2 }).format(n / 1024 / 1024) + " MiB";
}
function resetRelease() {
  state.release = null;
  state.latestVersion = null;
  $("fileInfo").textContent = "";
  $("verifiedDownload").classList.add("hidden");
  if (state.verifiedUrl) URL.revokeObjectURL(state.verifiedUrl);
  state.verifiedUrl = null;
  $("corsFallback").classList.add("hidden");
  $("xotaFileInput").value = "";
  $("downloadButton").disabled = true;
  for (const id of ["packageSize", "imageSize", "uploaded", "sha"]) $(id).textContent = "—";
  $("changelog").textContent = t("Нет актуальной информации.");
}
function setCancelable(value) { $("cancelButton").disabled = !value; }
function scheduleStageHint() { return setTimeout(() => { if (state.busy) status(t("Проверка образа выполняется локально…")); }, 1500); }
function setBusy(value) {
  state.busy = value;
  $("deviceSelect").disabled = value;
  $("channelSelect").disabled = value;
  $("versionSelect").disabled = value || state.releasesByVersion.size === 0;
  $("checkButton").disabled = value;
  $("downloadButton").disabled = value || !state.release;
}
function clientForSelection() { return new ReleaseClient(state.deviceId, state.channelId); }
function refreshVersionChoices(client, current = null, selected = "") {
  const cached = history.list(client);
  const choices = [];
  if (current) choices.push(current);
  for (const release of cached) {
    if (!choices.some((item) => item.version === release.version)) choices.push(release);
  }
  state.releasesByVersion = new Map(choices.map((release) => [release.version, release]));
  const select = $("versionSelect");
  select.replaceChildren();
  if (!choices.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = t("Сначала проверьте обновления");
    select.append(option);
    select.value = "";
    select.disabled = true;
    return;
  }
  for (const release of choices) {
    const option = document.createElement("option");
    option.value = release.version;
    option.textContent = release.version + (release.version === state.latestVersion ? ` — ${t("текущая версия API")}` : ` — ${t("сохранена в этом браузере")}`);
    select.append(option);
  }
  select.value = state.releasesByVersion.has(selected) ? selected : "";
  select.disabled = state.busy;
}
function showRelease(release) {
  state.release = release;
  $("xotaFallbackLink").href = release.url;
  $("packageSize").textContent = bytes(release.size);
  $("imageSize").textContent = bytes(release.plainSize);
  $("uploaded").textContent = release.uploaded || t("Не указана API");
  $("sha").textContent = release.sha256;
  $("changelog").textContent = release.changelog || t("Описание обновления отсутствует.");
  $("downloadButton").disabled = state.busy;
}
function selectRelease() {
  if (state.busy) return;
  const release = state.releasesByVersion.get($("versionSelect").value);
  if (!release) return;
  showRelease(release);
  if (release.version === state.latestVersion) {
    status(t("Получены данные официальной прошивки {device} {channel}. Можно загружать BIN.").replace("{device}", DEVICES[state.deviceId].name).replace("{channel}", CHANNELS[state.channelId].name));
  } else {
    status(t("Выбрана ранее полученная версия {version}.").replace("{version}", release.version), "warn");
  }
}
async function checkRelease() {
  if (state.busy) return;
  setBusy(true); state.controller = new AbortController(); setCancelable(true);
  resetRelease();
  const client = clientForSelection();
  refreshVersionChoices(client);
  $("progress").classList.add("hidden"); status(t("Запрос к официальному Global API…"));
  try {
    const release = await client.check(state.controller.signal);
    if (!release) {
      refreshVersionChoices(client);
      status(t("Официальный API не сообщил о доступной прошивке."), "warn");
      return;
    }
    state.latestVersion = release.version;
    history.remember(release);
    refreshVersionChoices(client, release, release.version);
    showRelease(release);
    $("corsFallback").classList.add("hidden");
    status(t("Получены данные официальной прошивки {device} {channel}. Можно загружать BIN.").replace("{device}", DEVICES[state.deviceId].name).replace("{channel}", CHANNELS[state.channelId].name));
  } catch (error) {
    const message = error?.name === "AbortError" ? t("Проверка отменена.") : (error instanceof TypeError ? t("Браузер не получил ответ. Проверьте соединение и CORS-разрешения серверов XTEINK.") : (t(error?.message || "") || t("Не удалось получить информацию о прошивке.")));
    status(message, error?.name === "AbortError" ? "warn" : "error");
  } finally { state.controller = null; setCancelable(false); setBusy(false); }
}

async function saveVerifiedImage(image, filename) {
  $("verifiedDownload").classList.add("hidden");
  if (!(image instanceof Uint8Array) || image.byteLength === 0) {
    throw new Error("Проверенный BIN пуст или имеет неподдерживаемый формат.");
  }
  if (state.release && image.byteLength !== state.release.plainSize) {
    throw new Error("Размер проверенного BIN не совпадает с ожидаемым размером.");
  }

  // Always make a fresh, tightly-sized byte copy. Do not pass a view backed by
  // the decrypted XOTA buffer to Blob or the File System Access API.
  const copy = new Uint8Array(image.byteLength);
  copy.set(image);
  const blob = new Blob([copy], { type: "application/octet-stream" });
  if (blob.size !== image.byteLength) {
    throw new Error(`Ошибка подготовки BIN: Blob содержит ${blob.size} байт вместо ${image.byteLength}.`);
  }

  // Read the Blob back before exposing it as a download. This catches browser
  // serialization failures instead of silently offering an empty/corrupt file.
  const roundTrip = new Uint8Array(await blob.arrayBuffer());
  if (roundTrip.byteLength !== image.byteLength) {
    throw new Error("Браузер сформировал BIN неправильного размера.");
  }
  const [sourceHash, blobHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", copy),
    crypto.subtle.digest("SHA-256", roundTrip)
  ]);
  const toHex = (value) => [...new Uint8Array(value)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (toHex(sourceHash) !== toHex(blobHash)) {
    throw new Error("Контрольная сумма подготовленного файла не совпадает с проверенным BIN.");
  }

  if (state.verifiedUrl) URL.revokeObjectURL(state.verifiedUrl);
  state.verifiedUrl = URL.createObjectURL(blob);
  const link = $("verifiedDownloadLink");
  link.href = state.verifiedUrl;
  link.download = filename;
  link.setAttribute("type", "application/octet-stream");
  link.textContent = t("Сохранить проверенный BIN") + ` (${bytes(blob.size)})`;
  $("verifiedDownload").classList.remove("hidden");
  return { mode: "manual", size: blob.size, sha256: toHex(blobHash) };
}

async function downloadFirmware() {
  if (!state.release || state.busy) return;
  setBusy(true);
  state.controller = new AbortController();
  setCancelable(true);
  const controller = state.controller;
  $("progress").classList.remove("hidden");
  $("progress").value = 0;
  $("fileInfo").textContent = "";
  let stageHint = null;
  let downloading = true;
  try {
    status(t("Загрузка зашифрованного XOTA…"));
    const packageBytes = await new ReleaseClient(state.deviceId, state.channelId).download(state.release, controller.signal, (loaded, total) => {
      $("progress").value = total ? Math.min(100, loaded / total * 100) : 0;
      status(total ? t("Загрузка XOTA: ") + bytes(loaded) + " / " + bytes(total) : t("Загрузка XOTA: ") + bytes(loaded));
    });
    downloading = false;
    status(t("Расшифровка, извлечение и проверка ESP32-S3 BIN…"));
    stageHint = scheduleStageHint();
    const verified = await extractAndVerify(packageBytes, state.release, controller.signal);
    if (stageHint) { clearTimeout(stageHint); stageHint = null; }
    const saved = await saveVerifiedImage(verified.image, `${state.release.stem}.bin`);
    $("fileInfo").textContent = t("SHA-256 BIN: ") + verified.info.plainSha256;
    status(t("BIN проверен и подготовлен к сохранению: ") + bytes(saved.size) + ". Нажмите ссылку ниже.");
  } catch (error) {
    if (downloading && error instanceof TypeError && error?.name !== "AbortError") {
      $("progress").classList.add("hidden");
      $("progress").value = 0;
      $("corsFallback").classList.remove("hidden");
      status(t("Браузер не смог прочитать ответ CDN (возможна блокировка CORS или перенаправления). Используйте резервный способ ниже: скачайте XOTA по прямой ссылке и выберите этот файл для локальной проверки."), "warn");
    } else {
      const message = error?.name === "AbortError" ? t("Операция отменена.") : (t(error?.message || "") || t("Не удалось загрузить и проверить прошивку."));
      status(message, error?.name === "AbortError" ? "warn" : "error");
    }
  } finally {
    if (stageHint) clearTimeout(stageHint);
    if (state.controller === controller) state.controller = null;
    setCancelable(false);
    setBusy(false);
  }
}

async function verifyLocalXota(file) {
  if (!state.release || state.busy || !file) return;
  setBusy(true);
  const controller = new AbortController();
  state.controller = controller;
  setCancelable(true);
  try {
    if (file.size !== state.release.size) throw new Error("Размер загруженного XOTA не совпадает с API.");
    status(t("Проверка выбранного XOTA и локальная расшифровка…"));
    const packageBytes = new Uint8Array(await file.arrayBuffer());
    const verified = await extractAndVerify(packageBytes, state.release, controller.signal);
    const saved = await saveVerifiedImage(verified.image, `${state.release.stem}.bin`);
    $("fileInfo").textContent = t("BIN проверен. SHA-256: ") + verified.info.plainSha256;
    $("corsFallback").classList.add("hidden");
    status(t("BIN проверен и подготовлен к сохранению: ") + bytes(saved.size) + ". Нажмите ссылку ниже.");
  } catch (error) {
    const message = error?.name === "AbortError" ? t("Операция отменена.") : (t(error?.message || "") || t("Не удалось загрузить и проверить прошивку."));
    status(message, error?.name === "AbortError" ? "warn" : "error");
  } finally {
    state.controller = null;
    setCancelable(false);
    setBusy(false);
    $("xotaFileInput").value = "";
  }
}

$("xotaFileInput").addEventListener("change", (event) => verifyLocalXota(event.target.files?.[0]));
$("channelSelect").addEventListener("change", () => {
  if (state.busy) return;
  state.channelId = $("channelSelect").value;
  try { localStorage.setItem("licorice-channel", state.channelId); } catch {}
  resetRelease();
  refreshVersionChoices(clientForSelection());
  updateDeviceTag();
  void checkRelease();
});
$("deviceSelect").addEventListener("change", () => {
  if (state.busy) return;
  state.deviceId = $("deviceSelect").value;
  try { localStorage.setItem("licorice-device", state.deviceId); } catch {}
  resetRelease();
  refreshVersionChoices(clientForSelection());
  $("deviceName").textContent = DEVICES[state.deviceId].name;
  updateDeviceTag();
  $("targetChip").textContent = "ESP32-S3";
  void checkRelease();
});
$("versionSelect").addEventListener("change", selectRelease);
window.addEventListener("licorice-language-change", () => {
  $("versionSelect").setAttribute("aria-label", t("Версия прошивки"));
  const selected = $("versionSelect").value;
  refreshVersionChoices(clientForSelection(), state.releasesByVersion.get(state.latestVersion) || null, selected);
});
$("checkButton").addEventListener("click", checkRelease);
$("cancelButton").addEventListener("click", () => { if (state.controller) { state.controller.abort(); status(t("Отмена запрошена…"), "warn"); } });
$("downloadButton").addEventListener("click", downloadFirmware);
checkRelease();
