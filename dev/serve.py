"""Dev server for the mock side panel (dev/index.html).

Serves the project folder like `python3 -m http.server`, plus /_favicon/,
which the real extension gets from Chrome. Here it redirects to Google's
public favicon service so sample sites show their real icons; the browser
loads them, nothing is saved.

    python3 dev/serve.py   ->  http://127.0.0.1:8765/dev/index.html
"""
import http.server
import os
from urllib.parse import parse_qs, quote, urlparse

PORT = 8765
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        url = urlparse(self.path)
        if url.path.startswith('/_favicon/'):
            page = parse_qs(url.query).get('pageUrl', [''])[0]
            host = urlparse(page).hostname
            if not host:
                self.send_response(302)
                self.send_header('Location', '/dev/fav.svg')
                self.end_headers()
                return
            self.send_response(302)
            # Per-page lookup, so mail.google.com gets Gmail's icon, not Google's.
            origin = quote(f'https://{host}', safe='')
            self.send_header(
                'Location',
                f'https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=64&url={origin}',
            )
            self.send_header('Cache-Control', 'max-age=86400')
            self.end_headers()
            return
        super().do_GET()


if __name__ == '__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler) as server:
        print(f'Serving http://127.0.0.1:{PORT}/dev/index.html')
        server.serve_forever()
