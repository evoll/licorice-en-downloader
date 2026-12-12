# Licorice CORS bridge

Необязательный ограниченный CORS bridge для официального XTEINK Global API и CDN пакетов XOTA. GitHub Pages остаётся статическим сайтом: proxy нужно отдельно развернуть на инфраструктуре, которой вы управляете.

## Ограничения безопасности

- При запуске обязателен непустой `PAGE_ORIGINS` с точными HTTPS-origin. Без него процесс отказывается запускаться.
- Запросы без `Origin` и запросы с чужим origin блокируются.
- Разрешён только `GET`.
- API разрешает только `/api/v1/check-update` и фиксированный набор параметров EN для X4 Pro / X4 Classic и обеих моделей каналов Licorice EN / XTOS.
- Файловый маршрут разрешает только `.xota` по путям с одной из четырёх моделей: `ESP32S3_X4_TL_Licorice`, `ESP32S3_X4_CLA_Licorice`, `ESP32S3_X4_TL_SSD1677` или `ESP32S3_X4_CLA_SSD1677` и каналом `ota_type_1` на двух известных CDN-хостах.
- Подписанные query-параметры ссылки XOTA сохраняются при проксировании. Проверять только pathname через endsWith('.xota') нельзя: так можно потерять query string.
- Redirect разрешён максимум на три перехода и только по HTTPS в соответствующее семейство официальных хостов.
- Удаляются `Cookie`, `Authorization` и `Proxy-Authorization`.
- Включены лимит частоты 60 запросов в минуту на IP и проверка заявленного `Content-Length` для XOTA (не более `0x7e0000 + 202` байт). Клиент браузера дополнительно проверяет фактическое количество полученных байт и SHA-256.
- Не разворачивайте этот сервис как универсальный публичный CORS-прокси.

## Развёртывание

Требуется Node.js 24 или новее.

```sh
cd proxy
npm install
PAGE_ORIGINS=https://evoll.github.io PORT=8787 npm start
```

В production используйте HTTPS reverse proxy и укажите точный origin GitHub Pages, включая только origin без пути. Например, `https://evoll.github.io`, а не полный URL проекта. Для собственного домена добавьте его отдельным элементом через запятую.

Перед загрузкой `web/firmware.js` задайте endpoint bridge до подключения модуля:

```html
<script>globalThis.LICORICE_PROXY_BASE_URL = "https://your-proxy.example";</script>
<script type="module" src="./app.js"></script>
```

Клиент проксирует адреса в формате upstream `kurrx/cors-proxy`: `/https://<official-host>/<path>?<signed-query>`. Он не использует выдуманные маршруты вида `/firmware?url=...`.

Без `LICORICE_PROXY_BASE_URL` приложение обращается напрямую к XTEINK и сохраняет резервный сценарий: открыть прямую ссылку XOTA, скачать контейнер, выбрать его через локальный file input и расшифровать/проверить в браузере.

## Приватность

Через bridge проходят IP-адрес клиента, origin страницы, адрес запроса, подписанные параметры URL и байты XOTA. Контейнер передаётся потоком и намеренно не записывается на диск приложением. Владелец хостинга должен опубликовать уведомление об обработке данных и настроить access logs с учётом приватности.

## Диагностика

- `403 Origin not allowed`: проверьте точное значение `PAGE_ORIGINS` и заголовок `Origin` браузера.
- `404 Target is not an allowed...`: проверьте модель в пути, сегмент `ota_type_0` или `ota_type_1` в соответствии с каналом и расширение `.xota`.
- `413 Firmware package exceeds size limit`: заявленный размер превышает установленный максимум.
- Ошибка сети/CORS в браузере: проверьте HTTPS, DNS, сертификат reverse proxy и доступность upstream CDN.

Upstream package: https://github.com/kurrx/cors-proxy. Лицензия MIT; attribution — `THIRD_PARTY_NOTICES.md`.
