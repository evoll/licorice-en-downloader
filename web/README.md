# Web Edition

Static GitHub Pages downloader for the XTEINK X4 Pro and X4 Classic Licorice EN app images.

## How it works

1. User selects X4 Pro or X4 Classic. The browser requests that device's release manifest from the official XTEINK Global API.
2. Browser downloads the XOTA package from the host declared by the existing desktop implementation.
3. The Web Crypto API decrypts XOTA locally and verifies device-specific metadata, target identifiers, the BIN SHA-256, ESP32-S3 image segments, XOR checksum and ESP image SHA-256.
4. Only after all checks pass does the page create a local browser download for the BIN.

No XOTA or BIN is committed to this repository, uploaded to GitHub Pages, or sent to a project backend.

## Browser constraints

- HTTPS GitHub Pages is required for `crypto.subtle`.
- The official API must allow browser access for release metadata. The object-storage host may not allow JavaScript `fetch()` because of CORS or cross-origin redirects. The page therefore keeps a fallback: open the validated official XOTA URL as a normal browser download, select the saved `.xota` file, then decrypt and verify it locally. Normal browser navigation/download does not require JavaScript CORS read access. The XOTA is never uploaded to GitHub Pages or a proxy. No proxy is provided here.
- The browser keeps the complete XOTA and extracted image in memory. Use a current desktop browser with enough free memory.
- A download can be interrupted by the browser or tab closure. Recheck release metadata before retrying.

## Safety boundary

This project downloads and verifies an application BIN. It does not expose a USB serial flasher, does not flash a connected device, and does not install or modify Rescue OS, bootloader, partitions, NVS or device identity.

## Local preview

Serve the repository root over HTTP, then open `/web/`. For example:

```bash
python -m http.server 8000
```

Open `http://localhost:8000/web/`. Firmware fetch will still depend on the official hosts' CORS policy.
\n## Device profiles\n\nThe X4 Classic profile uses identifiers extracted from the user-supplied 2026-11-24 firmware image. See [the profile evidence](../docs/x4-classic-profile.md). Its official API availability and a matching encrypted XOTA still need an end-to-end live test.\n