# -*- coding: utf-8 -*-
"""로컬 확인용 정적 서버. 사용법: python tools/serve.py [포트] [--lan]

--lan 을 붙이면 같은 와이파이의 휴대폰에서도 열 수 있다 (윈도우 방화벽이 한 번 허용을 묻는다).

윈도우의 기본 http.server 는 .js 를 text/plain 으로 보내 ES 모듈이 막히는 경우가 있어
MIME 형식을 직접 지정한다.
"""
import http.server
import os
import socketserver
import sys

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
PORT = int(ARGS[0]) if ARGS else 5173
HOST = "0.0.0.0" if "--lan" in sys.argv else "127.0.0.1"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = dict(http.server.SimpleHTTPRequestHandler.extensions_map)
    extensions_map.update({
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
    })

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


os.chdir(ROOT)
socketserver.TCPServer.allow_reuse_address = True
with socketserver.ThreadingTCPServer((HOST, PORT), Handler) as httpd:
    print("serving %s at http://127.0.0.1:%d/fortuna.html" % (ROOT, PORT))
    if HOST == "0.0.0.0":
        import socket
        for ip in sorted({a[4][0] for a in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)}):
            if not ip.startswith("127."):
                print("  휴대폰에서: http://%s:%d/fortuna.html" % (ip, PORT))
    httpd.serve_forever()
