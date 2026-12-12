# X4 Classic Licorice profile evidence

The X4 Classic profile was added from the user-supplied file `X4C_20261124.bin`. The binary itself is not copied into this repository.

## Image checks performed

- File size: 6,543,328 bytes.
- SHA-256: `67f84a1eeef215eca9cb766b4de0a735f800f18b27c49b850f39ad5de86086ca`.
- ESP image magic: `0xE9`.
- ESP segment count: 8.
- ESP chip ID: 9 (ESP32-S3).
- App descriptor: project `dragon_example`; descriptor version `6c038dd0e-dirty`.
- Firmware identification strings: `XT Licorice 20261124` and `XTOS Licorice 20261124`.
- Embedded device identifiers:
  - product name: `X4 Classic` at file offset `0x1012B`
  - image device: `ESP32S3_X4_CLA` at `0x10136`
  - API model: `ESP32S3_X4_CLA_Licorice` at `0x10145`
  - short distribution token: `X4CLA` at `0x1015D`
- The ESP segment XOR checksum and final image SHA-256 both validate.

## OTA crypto constants

Both 16-byte OTA key-table constants already used by the X4 Pro decoder were found verbatim in the supplied X4 Classic image (at file offsets `0x0E22ED` and `0x0E22DD`). The implementation therefore reuses the existing OTA key derivation rather than introducing a guessed or separately derived cipher key.

The X4 Classic profile currently requests OTA type `1`, matching the existing Global Licorice EN profile. The release parser independently checks the API's `ota_type`, URL path, model identifier, distribution token, package format, size and SHA-256 before accepting a release. The X4 Classic live API response and a matching encrypted X4 Classic XOTA were not available during this offline binary inspection; therefore the endpoint's live availability and end-to-end X4 Classic decryption still require a live API/XOTA test.

## Runtime profile

| Field | Value |
|---|---|
| Device id | `x4classic` |
| API `device_type` | `ESP32S3_X4_CLA_Licorice` |
| XOTA metadata device | `ESP32S3_X4_CLA` |
| Package variant | `Licorice` |
| Distribution token | `X4CLA` |
| ESP chip id | `9` |
| OTA type | `1` |
| Output filename tag | `X4Classic` |

The downloaded package is still treated as untrusted until the normal metadata, BIN SHA-256, ESP32-S3 segment, XOR and trailer SHA-256 checks all pass.
