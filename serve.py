# python3 serve.py  ->  http://localhost:8000/   (fetch needs http, not file://)
# Saves language files (ui__kb, Localization): PUT /localization/<language>.txt, from this computer only. Nothing else can be written.
import http.server, json, os, re, socketserver, urllib.parse
ROOT = os.path.dirname(os.path.abspath(__file__)); FOLDER = os.path.join(ROOT, 'localization'); LIMIT = 8_000_000
LOCAL = {'localhost', '127.0.0.1', '[::1]'}
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def do_PUT(self):
        m = re.fullmatch(r'/localization/([^/\\:*?"<>|.\x00-\x1f]{1,40})\.txt', urllib.parse.unquote(self.path)); size = int(self.headers.get('Content-Length') or 0)
        host = re.sub(r':\d+$', '', self.headers.get('Host') or ''); origin = self.headers.get('Origin')
        if self.client_address[0] not in ('127.0.0.1', '::1') or host not in LOCAL or (origin and urllib.parse.urlsplit(origin).netloc != self.headers.get('Host')): return self.answer(403)
        if not m or not 0 < size <= LIMIT: return self.answer(400)
        body = self.rfile.read(size); os.makedirs(FOLDER, exist_ok=True); path = os.path.join(FOLDER, m[1] + '.txt')
        with open(path + '.part', 'wb') as f: f.write(body)
        os.replace(path + '.part', path)
        names = json.dumps(sorted(f[:-4] for f in os.listdir(FOLDER) if f.endswith('.txt')), ensure_ascii=False) + '\n'      # for servers that show no folders
        with open(os.path.join(FOLDER, 'languages.json'), 'w', encoding='utf-8', newline='\n') as f: f.write(names)
        self.answer(204)
    def answer(self, code): self.close_connection = True; self.send_response(code); self.end_headers()
if __name__ == '__main__':
    with socketserver.TCPServer(('', 8000), H) as s: print('Elental on http://localhost:8000/'); s.serve_forever()
