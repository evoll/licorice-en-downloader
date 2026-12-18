"""Read the limited official full-package history exposed by XT-Cloud.

This catalog is separate from the encrypted OTA manifest API. Its records point
to raw ESP application images and must not be passed to the XOTA decryptor.
"""
from __future__ import annotations

from dataclasses import dataclass
from urllib.parse import unquote, urlsplit
import json
import re

from .core import AppError, Device, X4_CLASSIC, X4_PRO, validate_url
from .i18n import tr
from .network import Client
from .core import CHANNELS
from datetime import datetime, timezone
import hashlib

ARCHIVE_API_HOST = "api-prod.xteink.cc"
ARCHIVE_FILE_HOST = "overseas-cdn-file.xteink.com"
MODEL_CODES = {X4_PRO.id: "ESP32S3_X4_TL", X4_CLASSIC.id: "ESP32S3_X4_CLA"}
FILENAME_TAGS = {X4_PRO.id: "X4PRO", X4_CLASSIC.id: "X4CLA"}
MAX_ARCHIVE_ITEMS = 50
ARCHIVE_APP_OFFSET = 0x10000


@dataclass(frozen=True)
class ArchivedPackage:
    device: Device
    version: str
    firmware_type: str
    firmware_type_name: str
    url: str
    size: int
    release_channel: str
    released_at_ts: int
    checksum_sha256: str = ""
    changelog: str = ""
    checked: str = ""
    kind: str = "archive"

    @property
    def channel(self):
        return CHANNELS["xtos" if self.firmware_type == "xtos" else "licorice"]

    @property
    def plain_size(self):
        return self.size - ARCHIVE_APP_OFFSET

    @property
    def sha256(self):
        return self.checksum_sha256

    @property
    def uploaded(self):
        return datetime.fromtimestamp(self.released_at_ts, timezone.utc).isoformat() if self.released_at_ts else ""

    @property
    def stem(self):
        return f"XT_ARCHIVE_{self.version}_{self.device.filename_tag}_{self.channel.filename_suffix}"

    @property
    def filename(self) -> str:
        return unquote(urlsplit(self.url).path.rsplit("/", 1)[-1])

    @classmethod
    def parse_history(cls, payload: object, device: Device) -> list[ArchivedPackage]:
        """Validate API history records and return only known X4 S3 packages."""
        expected_model = MODEL_CODES.get(device.id)
        if not expected_model:
            return []
        try:
            data = payload["data"]
            if payload.get("success") is not True or data["model"]["model_code"] != expected_model:
                raise ValueError("model")
            records = data["items"]
            if not isinstance(records, list) or len(records) > MAX_ARCHIVE_ITEMS:
                raise ValueError("items")
            parsed = []
            seen = set()
            for record in records:
                version = record["version"]
                firmware_type = record["firmware_type"]
                label = record["firmware_type_name"]
                url = record["download_url"]
                size = record["file_size"]
                channel = record["release_channel"]
                released_at_ts = record.get("released_at_ts") or 0
                if (not isinstance(version, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 ._-]{0,47}", version)
                        or not isinstance(firmware_type, str) or firmware_type not in {"xtos", "xtos_licorice"}
                        or not isinstance(label, str) or not isinstance(channel, str) or channel != "public"
                        or type(size) is not int or not ARCHIVE_APP_OFFSET + 256 <= size <= device.max_image
                        or type(released_at_ts) is not int
                        or not 0 <= released_at_ts <= 4_102_444_800):
                    raise ValueError("fields")
                parts = urlsplit(url)
                validate_url(url, ARCHIVE_FILE_HOST)
                path = unquote(parts.path)
                filename = path.rsplit("/", 1)[-1]
                if (parts.query or not path.startswith("/admin_uploads/firmware/full/")
                        or not filename.endswith(".bin")
                        or FILENAME_TAGS[device.id] not in filename.upper()
                        or "_full-" not in filename):
                    raise ValueError("file target")
                checksum = record.get("checksum_sha256") or ""
                if checksum and (not isinstance(checksum, str) or not re.fullmatch(r"[0-9a-fA-F]{64}", checksum)):
                    raise ValueError("checksum")
                key = (version, url)
                if key in seen:
                    continue
                seen.add(key)
                changelog = record.get("change_log") or ""
                if not isinstance(changelog, str) or len(changelog) > 10_000:
                    raise ValueError("changelog")
                parsed.append(cls(device, version, firmware_type, label, url, size, channel,
                                  released_at_ts, checksum.lower(),
                                  changelog,
                                  datetime.now(timezone.utc).isoformat()))
            return parsed
        except AppError:
            raise
        except (KeyError, TypeError, ValueError, AttributeError):
            raise AppError("archive", tr("公式アーカイブの配布情報を検証できません。")) from None


def get_history(client: Client, cancel, device: Device) -> list[ArchivedPackage]:
    """Fetch one model's archived full packages over validated HTTPS."""
    model = MODEL_CODES.get(device.id)
    if not model:
        return []
    from urllib.parse import urlencode
    query = urlencode({"model_code": model, "lang": "en", "limit": MAX_ARCHIVE_ITEMS})
    raw = client._read(f"https://{ARCHIVE_API_HOST}/api/v2/public/firmware/full-packages/history?{query}",
                       ARCHIVE_API_HOST, 256 * 1024, cancel)
    try:
        payload = json.loads(raw)
    except (ValueError, UnicodeError, RecursionError):
        raise AppError("archive", tr("公式アーカイブの応答をJSONとして読み取れません。")) from None
    return ArchivedPackage.parse_history(payload, device)
