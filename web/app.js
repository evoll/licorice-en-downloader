import { ReleaseClient, extractAndVerify, DEVICES, DEFAULT_DEVICE, CHANNELS, DEFAULT_CHANNEL } from "./firmware.js";
import { initI18n, t } from "./i18n.js";

initI18n();

const $ = (id) => document.getElementById(id);
let savedDevice = DEFAULT_DEVICE;
try { if (["x4pro", "x4classic"].includes(localStorage.getItem("licorice-device"))) savedDevice = localStorage.getItem("licorice-device"); } catch {}
let savedChannel = DEFAULT_CHANNEL;
try { if (Object.hasOwn(CHANNELS, localStorage.getItem("licorice-channel"))) savedChannel = localStorage.getItem("licorice-channel"); } catch {}
const state = { release: null, busy: false, controller: null, deviceId: savedDevice, channelId: savedChannel, verifiedUrl: null };
$("deviceSelect").value = state.deviceId;
$("channelSelect").value = state.channelId;
$("deviceName").textContent = DEVICES[state.deviceId].name;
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
  $("verifiedDownload").classList.add("hidden");
  if (state.verifiedUrl) URL.revokeObjectURL(state.verifiedUrl);
  state.verifiedUrl = null;
  $("corsFallback").classList.add("hidden");
  $("xotaFileInput").value = "";
  $("downloadButton").disabled = true;
  for (const id of ["version", "packageSize", "imageSize", "uploaded", "sha"]) $(id).textContent = "—";
  $("changelog").textContent = t("Нет актуальной информации.");
}
function setCancelable(value) { $("cancelButton").disabled = !value; }
function scheduleStageHint() { return setTimeout(() => { if (state.busy) status(t("Проверка образа выполняется локально…")); }, 1500); }
function setBusy(value) {
  state.busy = value;
  $("deviceSelect").disabled = value;
  $("channelSelect").disabled = value;
  $("checkButton").disabled = value;
  $("downloadButton").disabled = value || !state.release;
}
async function checkRelease() {
  if (state.busy) return;
  setBusy(true); state.controller = new AbortController(); setCancelable(true);
  resetRelease(); $("progress").classList.add("hidden"); status(t("Запрос к официальному Global API…"));
  try {
    const client = new ReleaseClient(state.deviceId, state.channelId);
    const release = await client.check(state.controller.signal);
    if (!release) { status(t("Официальный API не сообщил о доступной прошивке."), "warn"); return; }
    state.release = release;
    $("xotaFallbackLink").href = release.url;
    $("version").textContent = release.version;
    $("packageSize").textContent = bytes(release.size);
    $("imageSize").textContent = bytes(release.plainSize);
    $("uploaded").textContent = release.uploaded || t("Не указана API");
    $("sha").textContent = release.sha256;
    $("changelog").textContent = release.changelog || t("Описание обновления отсутствует.");
    $("downloadButton").disabled = false;
    $("corsFallback").classList.add("hidden");
    status(t("Получены данные официальной прошивки {device} {channel}. Можно загружать BIN.").replace("{device}", DEVICES[state.deviceId].name).replace("{channel}", CHANNELS[state.channelId].name));
  } catch (error) {
    const message = error?.name === "AbortError" ? t("Проверка отменена.") : (error instanceof TypeError ? t("Браузер не получил ответ. Проверьте соединение и CORS-разрешения серверов XTEINK.") : (t(error?.message || "") || t("Не удалось получить информацию о прошивке.")));
    status(message, error?.name === "AbortError" ? "warn" : "error");
  } finally { state.controller = null; setCancelable(false); setBusy(false); }
}

async function saveVerifiedImage(image, filename, pickerPromise = null) {
  $("verifiedDownload").classList.add("hidden");
  if (!(image instanceof Uint8Array) || image.byteLength === 0) {
    throw new Error("Проверенный BIN пуст или имеет неподдерживаемый формат.");
  }
  if (state.release && image.byteLength !== state.release.plainSize) {
    throw new Error("Размер проверенного BIN не совпадает с ожидаемым размером.");
  }
  if (pickerPromise) {
    const handle = await pickerPromise;
    const writable = await handle.createWritable();
    // Write a standalone ArrayBuffer: some browser implementations mishandle
    // a typed-array view when it is passed directly as a Blob/FileSystem part.
    const bytes = image.buffer.slice(image.byteOffset, image.byteOffset + image.byteLength);
    await writable.write(bytes);
    await writable.close();
    return "picker";
  }
  if (state.verifiedUrl) URL.revokeObjectURL(state.verifiedUrl);
  // Copy the exact view range into an independent ArrayBuffer. This avoids
  // zero-byte downloads in browsers that incorrectly serialize typed-array
  // BlobParts, and excludes any bytes outside a subarray's view.
  const bytes = image.buffer.slice(image.byteOffset, image.byteOffset + image.byteLength);
  const blob = new Blob([bytes], { type: "application/octet-stream" });
  if (blob.size !== image.byteLength) {
    throw new Error("Не удалось подготовить BIN для сохранения: размер Blob не совпадает.");
  }
  state.verifiedUrl = URL.createObjectURL(blob);
  const link = $("verifiedDownloadLink");
  link.href = state.verifiedUrl;
  link.download = filename;
  link.setAttribute("type", "application/octet-stream");
  $("verifiedDownload").classList.remove("hidden");
  return "manual";
}

async function downloadFirmware() {
  if (!state.release || state.busy) return;
  // Open the native Save File Picker during the original click activation.
  let pickerPromise = null;
  if (typeof window.showSaveFilePicker === "function") {
    try {
      pickerPromise = window.showSaveFilePicker({
        suggestedName: `${state.release.stem}.bin`,
        types: [{ description: "ESP32 firmware image", accept: { "application/octet-stream": [".bin"] } }]
      });
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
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
    const saveMode = await saveVerifiedImage(verified.image, `${state.release.stem}.bin`, pickerPromise);
    $("fileInfo").textContent = t("SHA-256 BIN: ") + verified.info.plainSha256;
    status(saveMode === "picker" ? t("BIN успешно проверен и сохранён.") : t("BIN проверен. Нажмите отдельную ссылку «Сохранить проверенный BIN»."));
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
    await saveVerifiedImage(verified.image, `${state.release.stem}.bin`);
    $("fileInfo").textContent = t("BIN проверен. SHA-256: ") + verified.info.plainSha256;
    $("corsFallback").classList.add("hidden");
    status(t("BIN проверен. Нажмите отдельную ссылку «Сохранить проверенный BIN»."));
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
  updateDeviceTag();
  status(t("Канал изменён. Проверьте обновления заново."));
});
$("deviceSelect").addEventListener("change", () => {
  if (state.busy) return;
  state.deviceId = $("deviceSelect").value;
  try { localStorage.setItem("licorice-device", state.deviceId); } catch {}
  resetRelease();
  $("deviceName").textContent = DEVICES[state.deviceId].name;
  updateDeviceTag();
  $("targetChip").textContent = "ESP32-S3";
  status(t("Устройство изменено. Проверьте обновления заново."));
});
$("checkButton").addEventListener("click", checkRelease);
$("cancelButton").addEventListener("click", () => { if (state.controller) { state.controller.abort(); status(t("Отмена запрошена…"), "warn"); } });
$("downloadButton").addEventListener("click", downloadFirmware);
checkRelease();
