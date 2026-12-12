# Web Edition

Статический веб-загрузчик Licorice EN для XTEINK X4 Pro и X4 Classic.

## Поток загрузки

1. Пользователь выбирает модель и канал. По умолчанию выбран `Licorice EN (Global)` (`ota_type=1`); `XT/XTOS (Global)` использует `ota_type=0`. Выбор сохраняется в браузере. Для каждой модели приложение формирует собственный Global API query `device_type`, включая суффикс контроллера панели.
2. Браузер проверяет ответ официального XTEINK Global API и принимает только HTTPS-ссылку на известные хосты XTEINK file CDN.
3. Браузер загружает XOTA. При включённом дополнительном bridge запрос идёт через отдельный, ограниченный CORS relay.
4. Web Crypto API выполняет локальную AES-128-CTR расшифровку и проверки метаданных, модели, панели, размера, SHA-256, ESP32-S3 segments, XOR checksum и конечного SHA-256.
5. BIN предлагается сохранить только после успешного завершения всех проверок.

## Исправленные параметры X4 Classic

| Поле | X4 Pro | X4 Classic |
|---|---|---|
| API query `device_type` | `ESP32S3_X4_TL_SSD1677` | `ESP32S3_X4_CLA_SSD1677` |
| XOTA bare device | `ESP32S3_X4_TL` | `ESP32S3_X4_CLA` |
| XOTA panel | `SSD1677` | `SSD1677` |
| OTA channel (Licorice EN) | `1` | `1` |

### Каналы прошивки

| Пункт меню | Global API `ota_type` | Ключ XOTA |
|---|---:|---|
| Licorice EN (Global) — выбран по умолчанию | 1 | KEY_TABLES[1] |
| XT/XTOS (Global) | 0 | KEY_TABLES[0] |

Канал участвует в запросе `check-update`, проверке `ota_type_N` в пути и JSON, выборе AES-CTR ключа, проверке поля OTA type во внутренних метаданных и имени BIN. Каналы не смешиваются: XOTA одного канала не может быть расшифрован или принят в другом.

Нельзя путать embedded string `ESP32S3_X4_CLA_Licorice` с моделью check-update или значением XOTA panel. Подробности и источники — [русская документация профиля](../docs/x4-classic-profile.md).

## CORS и прямое скачивание

CDN может не разрешать браузеру читать ресурс с помощью JavaScript fetch из-за CORS или междоменных редиректов. Веб-страница сохраняет резервный сценарий: открывает проверенную HTTPS-ссылку XOTA как обычный download, пользователь выбирает сохранённый `.xota` локальным file input, затем браузер расшифровывает и проверяет его без передачи на сервер.

## Production CORS bridge

Опубликованная Web Edition использует отдельный CORS bridge `https://crs-proxy.awg-home.ru`, развернутый на инфраструктуре проекта. В `web/index.html` значение `globalThis.LICORICE_PROXY_BASE_URL` задаётся до загрузки `app.js`; `web/firmware.js` проверяет HTTPS-origin и направляет через bridge только API и CDN URL из разрешённого списка.

На VPS TLS завершается отдельным Nginx virtual host на `127.0.0.1:7444`; внешний Nginx Stream выбирает этот upstream по точному SNI `crs-proxy.awg-home.ru`. Bridge ограничивает методы GET, фиксированный набор моделей и параметров API, официальные хосты CDN, HTTPS redirects и заявленный `Content-Length` XOTA; фактический размер независимо ограничивается и проверяется в браузере. Это не универсальный открытый прокси.

Через bridge проходят IP-адрес клиента, Origin страницы, адреса запросов (включая подписанные параметры URL) и поток XOTA. BIN расшифровывается и проверяется локально в браузере и не отправляется на VPS. Владелец VPS отвечает за эксплуатацию, обновление, доступность и политику хранения логов. Резервный сценарий ручной загрузки XOTA остаётся доступен.

Инструкции по развёртыванию и ограничениям — в [proxy/README.md](../proxy/README.md). Не направляйте запросы прошивки через публичные сторонние прокси.

## Приватность

XOTA/BIN не коммитятся и не отправляются на GitHub Pages. При direct download данные идут из браузера на официальные XTEINK servers. При включённом bridge запрос, IP-адрес, Origin и поток файла проходят через сервис bridge; владелец сервиса должен сообщить это в privacy notice.

## Ограничения

- GitHub Pages требует HTTPS для Web Crypto API.
- Браузер держит XOTA и декодированный BIN в памяти.
- Это downloader, не flasher: не используется USB serial, не изменяются bootloader, partitions, Rescue OS, NVS или device identity.
- Наличие релиза X4 Classic подтверждается только реальным API ответом и successful matching XOTA validation. Идентификаторы из бинарного файла сами по себе не доказывают, что XTEINK публикует отдельный X4 Classic EN пакет в данный момент.
