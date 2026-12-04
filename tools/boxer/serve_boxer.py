#!/usr/bin/env python3
"""Serve the original Boxer and our converted datasets from one local origin.

    python3 tools/boxer/serve_boxer.py              # http://127.0.0.1:8765/
    python3 tools/boxer/serve_boxer.py --open       # also open it in the default browser
    python3 tools/boxer/serve_boxer.py --port 8775  # if 8765 is taken by something else

Serves only tools/boxer/local/site/ (the unmodified Boxer build plus data/ and img/), bound
to 127.0.0.1 so nothing is reachable from other machines. Because the app and the data share
one origin, Boxer's "Enter Custom Dataset URL" works without any CORS extension.

If the port is busy, the script checks whether the listener is this same Boxer server (it
answers /BOXER_UPSTREAM.json for this checkout) and, if so, reuses it. Otherwise it reports the
process it found and exits; it never stops other processes.
"""
from __future__ import annotations

import argparse
import errno
import functools
import json
import shutil
import socket
import subprocess
import sys
import urllib.request
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from boxer_common import (DATASETS, DEFAULT_HOST, DEFAULT_PORT, SITE_DIR, UPSTREAM_MARKER,  # noqa: E402
                          boxer_installed, dataset_url, fail)


class BoxerHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".csv": "text/csv; charset=utf-8", ".json": "application/json",
                      ".map": "application/json", ".js": "text/javascript"}

    def end_headers(self):
        # Converted data can be regenerated; never let the browser keep a stale copy.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def list_directory(self, path):   # serve files only, no directory listings
        self.send_error(404)
        return None

    def log_message(self, fmt, *args):
        if self.server.verbose:
            super().log_message(fmt, *args)


def probe(host: str, port: int):
    """Return the marker JSON if a Boxer server from this tool answers on host:port."""
    try:
        with urllib.request.urlopen(f"http://{host}:{port}/{UPSTREAM_MARKER}", timeout=2) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception:
        return None


def port_in_use(host: str, port: int) -> bool:
    """True if something accepts connections on host:port (checked before binding, because
    SO_REUSEADDR can let a bind succeed next to a listener on 0.0.0.0 on some systems)."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(1)
        return s.connect_ex((host, port)) == 0


def who_listens(port: int) -> str:
    if not shutil.which("lsof"):
        return "(install lsof, or use `netstat`, to see which process holds the port)"
    try:
        out = subprocess.run(["lsof", "-nP", f"-iTCP:{port}", "-sTCP:LISTEN"], capture_output=True, text=True, timeout=5).stdout
        return out.strip() or "(no listener details available)"
    except (OSError, subprocess.SubprocessError):
        return "(could not run lsof)"


def print_urls(host, port):
    print(f"  Boxer:     http://{host}:{port}/")
    for ds in DATASETS:
        print(f"  {ds + ':':<19}{dataset_url(ds, host, port)}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    ap.add_argument("--open", action="store_true", help="open Boxer in the default browser")
    ap.add_argument("--verbose", action="store_true", help="log every request")
    args = ap.parse_args()
    host = DEFAULT_HOST

    if not boxer_installed() or not all((SITE_DIR / "data" / ds / "results.csv").is_file() for ds in DATASETS):
        fail("Boxer is not set up yet. Run:  python3 tools/boxer/setup_boxer.py")

    handler = functools.partial(BoxerHandler, directory=str(SITE_DIR))
    try:
        if port_in_use(host, args.port):
            raise OSError(errno.EADDRINUSE, "port in use")
        server = ThreadingHTTPServer((host, args.port), handler)
    except OSError as e:
        if e.errno not in (errno.EADDRINUSE, getattr(errno, "WSAEADDRINUSE", -1)):
            raise
        marker = probe(host, args.port)
        if marker and marker.get("served_dir") == str(SITE_DIR):
            print(f"✓ This Boxer server is already running on port {args.port}; nothing to do.")
            print_urls(host, args.port)
            if args.open:
                webbrowser.open(f"http://{host}:{args.port}/")
            return
        if marker:
            print(f"Port {args.port} is used by a Boxer server from another checkout:\n  {marker.get('served_dir')}")
        else:
            print(f"Port {args.port} is already in use by another program:")
        print(who_listens(args.port), flush=True)
        fail(f"Not starting. Stop that program yourself if it is safe to do so, or choose another port:\n"
             f"  python3 tools/boxer/serve_boxer.py --port {args.port + 10}\n"
             f"(The dashboard's Boxer dialog assumes port {DEFAULT_PORT}; see tools/boxer/README.md.)")

    server.verbose = args.verbose
    print(f"Serving the original Boxer (unmodified) and our converted data from\n  {SITE_DIR}\n")
    print_urls(host, args.port)
    print("\nIn Boxer: + (top left) → 'Enter Custom Dataset URL' → paste a dataset URL → Load.")
    print("Press Ctrl+C to stop.")
    if args.open:
        webbrowser.open(f"http://{host}:{args.port}/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
