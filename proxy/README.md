# Licorice CORS bridge

Optional separately hosted bridge for the XTEINK Global API and XOTA file CDN. GitHub Pages remains static; the proxy must be operated separately by the project owner.

## Security model

- Only GET is allowed.
- API route permits only the known EN update-check fields and panel-qualified X4 Pro / X4 Classic model identifiers.
- Firmware route permits only HTTPS .xota URLs on the two known XTEINK file hosts.
- Redirects are restricted to the same allowlisted upstream host family; maximum three redirects.
- Cookies, authorization headers and proxy-authorization are stripped.
- Browser Origin allowlist, fixed-window IP rate limit and firmware size ceiling are applied.
- Never configure this as a general public CORS proxy.

## Deployment

Deploy with Node.js 24 or Docker. Set PAGE_ORIGINS=https://evoll.github.io and PORT=8787.

Before loading firmware.js on Pages, set an absolute HTTPS endpoint:

<script>globalThis.LICORICE_PROXY_BASE_URL = "https://your-proxy.example";</script>

The browser calls only /api/v1/check-update and /firmware?url=... . Without the proxy variable, it uses direct XTEINK requests and the original manual XOTA fallback remains.

This bridge receives upstream URLs, firmware bytes, client IP and browser Origin. Firmware is streamed through and not intentionally persisted. Operate it only on infrastructure you control and publish a privacy notice.

Based on the MIT-licensed kurrx/cors-proxy package, a derivative of CORS Anywhere. See THIRD_PARTY_NOTICES.md.
