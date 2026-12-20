#!/usr/bin/env python3
"""Serve this folder with the headers the PSP emulator needs (SharedArrayBuffer).

Usage:  python3 serve.py [port]    then open http://localhost:8000
"""
import http.server
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


Handler.extensions_map.update({".wasm": "application/wasm", ".data": "application/octet-stream"})

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
print(f"UHS Street running at http://localhost:{port}  (Ctrl+C to stop)")
http.server.ThreadingHTTPServer(("", port), Handler).serve_forever()
