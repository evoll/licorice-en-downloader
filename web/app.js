import { ReleaseClient, extractAndVerify } from "./firmware.js";\nimport { initI18n, t } from "./i18n.js";\n\ninitI18n();

const $ = (id) => document.getElementById(id);
const state = { release: null, busy: false, controller: null };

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
  $("downloadButton").disabled = true;
  for (const id of ["version", "packageSize", "imageSize", "uploaded", "sha"]) $(id).textContent = "—";
  $("changelog").textContent = t("Нет актуальной информации.");
}
function setCancelable(value) { $("cancelButton").disabled = !value; }
function scheduleStageHint() { return setTimeout(() => { if (state.busy) status(t("Проверка образа выполняется локально…")); }, 1500); }
function setBusy(value) {
  state.busy = value;
  $("checkButton").disabled = value;
  $("downloadButton").disabled = value || !state.release;
}
async function checkRelease() {
  if (state.busy) return;
  setBusy(true); state.controller = new AbortController(); setCancelable(true);
  resetRelease(); $("progress").classList.add("hidden"); status(t("Запрос к официальному Global API…"));
  try {
    const client = new ReleaseClient();
    const release = await client.check(state.controller.signal);
    if (!release) { status(t("Официальный API не сообщил о доступной прошивке."), "warn"); return; }
    state.release = release;
    $("version").textContent = release.version;
    $("packageSize").textContent = bytes(release.size);
    $("imageSize").textContent = bytes(release.plainSize);
    $("uploaded").textContent = release.uploaded || t("Не указана API");
    $("sha").textContent = release.sha256;
    $("changelog").textContent = release.changelog || t("Описание обновления отсутствует.");
    $("downloadButton").disabled = false;
    status(t("Получены данные официальной прошивки X4 Pro Licorice EN. Можно загружать BIN."));
  } catch (error) {
    const message = error?.name === "AbortError" ? t("Проверка отменена.") : (error instanceof TypeError ? t("Браузер не получил ответ. Проверьте соединение и CORS-разрешения серверов XTEINK.") : (t(error?.message || "") || t("Не удалось получить информацию о прошивке.")));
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
    status(t("Загрузка зашифрованного XOTA…"));
    const packageBytes = await new ReleaseClient().download(state.release, controller.signal, (loaded, total) => {
      $("progress").value = total ? Math.min(100, loaded / total * 100) : 0;
      status(total ? t("Загрузка XOTA: ") + bytes(loaded) + " / " + bytes(total) : t("Загрузка XOTA: ") + bytes(loaded));
    });
    status(t("Расшифровка, извлечение и проверка ESP32-S3 BIN…"));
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
    $("fileInfo").textContent = t("Сохранено в загрузки браузера. SHA-256: ") + verified.info.plainSha256;
    status(t("BIN успешно проверен и передан браузеру для сохранения."));
  } catch (error) {
    const message = error?.name === "AbortError" ? t("Операция отменена.") : (error instanceof TypeError ? t("Браузер не получил файл. Проверьте соединение и CORS-разрешения сервера XTEINK.") : (t(error?.message || "") || t("Не удалось загрузить и проверить прошивку.")));
    status(message, error?.name === "AbortError" ? "warn" : "error");
  } finally {
    if (stageHint) clearTimeout(stageHint);
    if (state.controller === controller) state.controller = null;
    setCancelable(false);
    setBusy(false);
  }
}
$("checkButton").addEventListener("click", checkRelease);
$("cancelButton").addEventListener("click", () => { if (state.controller) { state.controller.abort(); status(t("Отмена запрошена…"), "warn"); } });
$("downloadButton").addEventListener("click", downloadFirmware);
checkRelease();
