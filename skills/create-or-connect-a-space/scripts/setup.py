"""Review one exact Space operation locally before opening OAuth."""
import argparse
import hmac
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import time
from urllib.parse import urlsplit
import webbrowser


def review(details, no_open):
    token = secrets.token_urlsafe(32)
    page = (Path(__file__).resolve().parents[1] / "assets/setup.html").read_bytes()
    confirmed = False

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def setup(self):
            self.request.settimeout(2)
            super().setup()

        def send(self, code, data=b"", mime="text/plain"):
            self.send_response(code)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy", "default-src 'none'; "
                             "script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
                             "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
            self.end_headers()
            self.wfile.write(data)

        def valid_host(self):
            return self.headers.get("Host") == host

        def do_GET(self):
            if not self.valid_host():
                self.send(403)
            elif self.path == "/":
                self.send(200, page, "text/html; charset=utf-8")
            elif self.path == "/target.json":
                data = json.dumps({"details": details, "token": token}).encode()
                self.send(200, data, "application/json")
            else:
                self.send(404)

        def do_POST(self):
            nonlocal confirmed
            if not self.valid_host() or self.headers.get("Origin") != origin:
                self.send(403)
                return
            if self.path != "/confirm" or self.headers.get("Content-Type") != "application/json":
                self.send(400)
                return
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 256:
                    raise ValueError()
                supplied = json.loads(self.rfile.read(size))["token"]
                if not isinstance(supplied, str) or not supplied.isascii():
                    raise ValueError()
                if not hmac.compare_digest(token, supplied):
                    raise ValueError()
            except (ValueError, KeyError, TypeError, TimeoutError):
                self.send(400)
                return
            confirmed = True
            self.send(200)

    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        host = f"127.0.0.1:{server.server_port}"
        origin = f"http://{host}"
        print(origin + "/", file=sys.stderr, flush=True)
        if not no_open:
            webbrowser.open(origin + "/")
        server.timeout = 1
        deadline = time.monotonic() + 180
        while not confirmed and time.monotonic() < deadline:
            server.handle_request()
    return confirmed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("origin")
    parser.add_argument("did")
    parser.add_argument("key")
    parser.add_argument("operation", choices=["connect", "create"])
    parser.add_argument("receipt", type=Path)
    parser.add_argument("--no-open", action="store_true")
    args = parser.parse_args()
    node = shutil.which("node")
    adapter = Path(__file__).resolve().with_name("space.mjs")
    if not node or not (adapter.parents[1] / "node_modules/@atproto/oauth-client-node").is_dir():
        parser.error("install the pinned dependencies with npm ci --ignore-scripts --no-audit --no-fund")
    if not args.receipt.is_absolute() or args.receipt.exists() or args.receipt.is_symlink():
        parser.error("supply an unused absolute path for the private receipt")
    if not args.receipt.parent.is_dir() or args.receipt.parent.stat().st_mode & 0o077:
        parser.error("place the receipt in a private directory (mode 0700)")
    url = urlsplit(args.origin)
    if (url.scheme != "https" or not url.hostname or url.username is not None
            or url.path not in ("", "/") or url.query or url.fragment
            or "\\" in args.origin or any(ord(c) <= 32 for c in args.origin)):
        parser.error("expected an exact HTTPS PDS origin")
    package = args.package.resolve(strict=True)
    manifest = json.loads((package / "template.json").read_bytes())
    if manifest.get("policy") != "personalspace":
        parser.error("expected a reviewed personalspace package")
    details = {
        "Operation": args.operation, "PDS": args.origin, "Owner DID": args.did,
        "Space type": manifest["spaceType"], "Space key": args.key,
        "Permission": "read_self + manage=create" if args.operation == "create" else "read_self",
    }
    if not review(details, args.no_open):
        raise SystemExit("Review expired. No OAuth or Space operation was attempted.")
    raise SystemExit(subprocess.call([
        node, adapter, args.origin, args.did, details["Space type"], args.key, args.operation, args.receipt,
    ]))


if __name__ == "__main__":
    main()
