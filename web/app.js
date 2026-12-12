import { ReleaseClient, extractAndVerify } from "./firmware.js";

const $ = (id) => document.getElementById(id);
const state = { release: null, busy: false, controller: null };

function status(message, kind = "") {
  $("status").textContent = message;
  $("status").className = "status" + (kind ? " " + kind : "");
}
function bytes(n) {
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n / 1024 / 1024) + " MiB";
}
function resetRelease() {
  state.release = null;
  $("downloadButton").disabled = true;
  for (const id of ["version", "packageSize", "imageSize", "uploaded", "sha"]) $(id).textContent = "—";
  $("changelog").textContent = "Нет актуальной информации.";
}
function setCancelable(value) { $("cancelButton").disabled = !value; }
function scheduleStageHint() { return setTimeout(() => { if (state.busy) status("Проверка образа выполняется локально…"); }, 1500); }
function setBusy(value) {
  state.busy = value;
  $("checkButton").disabled = value;
  $("downloadButton").disabled = value || !state.release;
}
async function checkRelease() {
  if (state.busy) return;
  setBusy(true); state.controller = new AbortController(); setCancelable(true);
  resetRelease(); $("progress").classList.add("hidden"); status("Запрос к официальному Global API…");
  try {
    const client = new ReleaseClient();
    const release = await client.check(state.controller.signal);
    if (!release) { status("Официальный API не сообщил доступную прошивку.", "warn"); return; }
    state.release = release;
    $("version").textContent = release.version;
    $("packageSize").textContent = bytes(release.size);
    $("imageSize").textContent = bytes(release.plainSize);
    $("uploaded").textContent = release.uploaded || "Не указана API";
    $("sha").textContent = release.sha256;
    $("changelog").textContent = release.changelog || "Описание обновления отсутствует.";
    $("downloadButton").disabled = false;
    status("Получены данные официального X4 Pro Licorice EN. Можно загружать BIN.");
  } catch (error) {
    const message = error?.name === "AbortError" ? "Проверка отменена." : (error instanceof TypeError ? "Браузер не смог получить ответ. Проверьте соединение и CORS-разрешения серверов XTEINK." : (error?.message || "Не удалось получить информацию о прошивке."));
    status(message, error?.name === "AbortError" ? "warn" : "error");
  } finally { state.controller = null; setCancelable(false); setBusy(false); }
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
  try {
    status("Загрузка зашифрованного XOTA…");
    const packageBytes = await new ReleaseClient().download(state.release, controller.signal, (loaded, total) => {
      $("progress").value = total ? Math.min(100, loaded / total * 100) : 0;
      status(total ? `Загрузка XOTA: ${bytes(loaded)} / ${bytes(total)}` : `Загрузка XOTA: ${bytes(loaded)}`);
    });
    status("Расшифровка, извлечение и проверка ESP32-S3 BIN…");
    stageHint = scheduleStageHint();
    const verified = await extractAndVerify(packageBytes, state.release, controller.signal);
    if (stageHint) { clearTimeout(stageHint); stageHint = null; }
    const blob = new Blob([verified.image], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `XT_Licorice_${state.release.version}_X4Pro_EN.bin`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    $("fileInfo").textContent = `Сохранено в загрузки браузера. SHA-256: ${verified.info.plainSha256}`;
    status("BIN успешно проверен и передан браузеру для сохранения.");
  } catch (error) {
    const message = error?.name === "AbortError" ? "Операция отменена." : (error instanceof TypeError ? "Браузер не смог получить файл. Проверьте соединение и CORS-разрешения сервера XTEINK." : (error?.message || "Не удалось загрузить и проверить прошивку."));
    status(message, error?.name === "AbortError" ? "warn" : "error");
  } finally {
    if (stageHint) clearTimeout(stageHint);
    if (state.controller === controller) state.controller = null;
    setCancelable(false);
    setBusy(false);
  }
}
$("checkButton").addEventListener("click", checkRelease);
$("cancelButton").addEventListener("click", () => { if (state.controller) { state.controller.abort(); status("Отмена запрошена…", "warn"); } });
$("downloadButton").addEventListener("click", downloadFirmware);
checkRelease();
