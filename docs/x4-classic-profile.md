# Профиль XTEINK X4 Classic для Licorice EN

## Идентификация приложения

Профиль подготовлен по предоставленному BIN `X4C_20261124.bin`. Сам бинарный файл в репозитории не хранится.

- Размер: 6 543 328 байт.
- SHA-256: `67f84a1eeef215eca9cb766b4de0a735f800f18b27c49b850f39ad5de86086ca`.
- ESP image magic: `0xE9`, 8 сегментов, ESP chip ID `9` (ESP32-S3).
- Контрольная сумма XOR сегментов и конечный SHA-256 ESP image проходят проверку.
- Встроенные идентификаторы:
  - продукт: `X4 Classic` (смещение `0x1012B`);
  - bare image device: `ESP32S3_X4_CLA` (`0x10136`);
  - firmware model string: `ESP32S3_X4_CLA_Licorice` (`0x10145`);
  - distribution tag: `X4CLA` (`0x1015D`).

## Различия идентификаторов OTA

Строка, найденная в образе приложения, не является значением поля панели XOTA. Для семейства X4 Pro / X4 Classic в API query используется модель с суффиксом панели, а в расшифрованных метаданных XOTA bare device type и панель передаются отдельно.

| Назначение | X4 Pro | X4 Classic |
|---|---|---|
| API query `device_type` — Licorice EN | `ESP32S3_X4_TL_Licorice` | `ESP32S3_X4_CLA_Licorice` |
| API query `device_type` — XT/XTOS | `ESP32S3_X4_TL_SSD1677` | `ESP32S3_X4_CLA_SSD1677` |
| XOTA metadata device, bytes [70:94] | `ESP32S3_X4_TL` | `ESP32S3_X4_CLA` |
| XOTA metadata panel, bytes [94:118] | `SSD1677` | `SSD1677` |
| OTA type — Licorice EN | `1` | `1` |
| OTA type — XT/XTOS | `0` | `0` |

Формат XOTA: 4 байта magic `XOTA`, 16-байтовый IV, 182 байта зашифрованных метаданных и зашифрованный ESP image. Метаданные и тело расшифровываются одним непрерывным AES-128-CTR потоком. После расшифровки проверяются target device, panel, размер и SHA-256 BIN, сегменты ESP image, XOR и конечный SHA-256.

Таблицы ключей OTA 0 и 1 совпадают с таблицами, используемыми декодером. В предоставленном X4 Classic BIN они присутствуют по смещениям `0x0E22ED` и `0x0E22DD`.

## Источники и пределы подтверждения

- Официальная страница обновления: https://xtcloud.xteink.com/firmware
- Документация CrossPoint Unlocker: https://github.com/crosspoint-reader/crosspoint-tools/tree/master/unlocker-tool
- Исходный код формата XOTA: https://github.com/crosspoint-reader/crosspoint-tools/blob/master/unlocker-tool/crates/unlocker-core/src/xota.rs

Приложенный BIN подтверждает встроенные идентификаторы и наличие таблиц ключей. Но он сам по себе не подтверждает, что Global API прямо сейчас публикует отдельный X4 Classic EN XOTA. Для окончательного подтверждения требуется реальный ответ API и успешная проверка полученного XOTA.

## Runtime профиль программы

| Поле | Значение |
|---|---|
| Device id | `x4classic` |
| API model (Licorice EN) | `ESP32S3_X4_CLA_Licorice` |
| API model (XT/XTOS) | `ESP32S3_X4_CLA_SSD1677` |
| XOTA metadata device | `ESP32S3_X4_CLA` |
| XOTA metadata panel | `SSD1677` |
| ESP chip ID | `9` |
| OTA type | `1` |
| Output filename tag | `X4Classic` |

BIN нельзя использовать, пока все проверки target, размера и SHA-256 не завершились успешно.
