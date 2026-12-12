# Web Edition

Static GitHub Pages downloader for the XTEINK X4 Pro Licorice EN app image.

## How it works

1. Browser requests the current release manifest from the official XTEINK Global API.
2. Browser downloads the XOTA package from the host declared by the existing desktop implementation.
3. The Web Crypto API decrypts XOTA locally and verifies metadata, target identifiers, the BIN SHA-256, ESP32-S3 image segments, XOR checksum and ESP image SHA-256.
4. Only after all checks pass does the page create a local browser download for the BIN.

No XOTA or BIN is committed to this repository, uploaded to GitHub Pages, or sent to a project backend.

## Browser constraints

- HTTPS GitHub Pages is required for `crypto.subtle`.
- The official API and object-storage host must provide suitable CORS headers. A static GitHub Pages site cannot relax a remote server's CORS policy. If CORS is not enabled, fetch will fail in the browser; this needs vendor-side CORS or a separately deployed, controlled proxy. No proxy is provided here.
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
