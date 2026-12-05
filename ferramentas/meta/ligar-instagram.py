"""Liga o app da Meta (login do Facebook) ao seu Instagram profissional, sem nenhum segredo na tela.
Lê META_APP_ID e META_APP_SECRET do .env da pasta do Maestro, abre o login no navegador, recebe o retorno em
http://localhost:8765/retorno, troca por token de página (não expira) e grava no mesmo .env:
META_IG_PAGE_TOKEN, META_IG_USER_ID. Imprime só o @ e o id da conta. Uso: py -I ligar-instagram.py [@perfil]"""
import http.server, json, os, re, secrets, sys, urllib.parse, urllib.request, webbrowser
ENV = os.environ.get("MAESTRO_ENV") or os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))
V = "v23.0"; RET = "http://localhost:8765/retorno"
ESCOPO = "instagram_basic,instagram_content_publish,instagram_manage_insights,pages_show_list,pages_read_engagement,business_management,instagram_manage_messages,instagram_manage_comments,pages_manage_metadata"  # publicação, métricas, direct e comentários; tire o que não for usar
if len(sys.argv) < 2: sys.exit("Uso: py -I ligar-instagram.py @seu_perfil")
alvo = sys.argv[1].lstrip("@").lower()
def env():
    d = {}
    for l in open(ENV, encoding="utf-8"):
        m = re.match(r"\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$", l)
        if m: d[m.group(1)] = m.group(2).strip('"').strip("'")
    return d
def gravar(chave, valor):
    linhas = [l for l in open(ENV, encoding="utf-8").read().splitlines() if not l.startswith(chave + "=")]
    linhas.append(f"{chave}={valor}"); open(ENV, "w", encoding="utf-8").write("\n".join(linhas) + "\n")
def get(url, **p):
    with urllib.request.urlopen(url + "?" + urllib.parse.urlencode(p), timeout=60) as r: return json.load(r)
e = env(); app, sec = e.get("META_APP_ID"), e.get("META_APP_SECRET")
if not app or not sec: sys.exit("Falta META_APP_ID ou META_APP_SECRET no .env da pasta do Maestro")
estado = secrets.token_urlsafe(16); codigo = {}
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        ok = q.get("state", [""])[0] == estado and "code" in q
        if ok: codigo["c"] = q["code"][0]
        self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.end_headers()
        self.wfile.write(("<h2>Instagram ligado. Pode fechar esta aba.</h2>" if ok else "<h2>Falhou, tente de novo.</h2>").encode())
    def log_message(self, *a): pass
url = f"https://www.facebook.com/{V}/dialog/oauth?" + urllib.parse.urlencode({"client_id": app, "redirect_uri": RET, "scope": ESCOPO, "state": estado, "response_type": "code"})
print("Abra no navegador onde o seu Facebook está logado:\n" + url, flush=True)
try: webbrowser.open(url)
except Exception: pass
srv = http.server.HTTPServer(("127.0.0.1", 8765), H)
while "c" not in codigo: srv.handle_request()
t = get(f"https://graph.facebook.com/{V}/oauth/access_token", client_id=app, client_secret=sec, redirect_uri=RET, code=codigo["c"])["access_token"]
t = get(f"https://graph.facebook.com/{V}/oauth/access_token", grant_type="fb_exchange_token", client_id=app, client_secret=sec, fb_exchange_token=t)["access_token"]
pags = get(f"https://graph.facebook.com/{V}/me/accounts", access_token=t, fields="name,access_token,instagram_business_account{id,username}", limit=100).get("data", [])
achou = [p for p in pags if (p.get("instagram_business_account") or {}).get("username", "").lower() == alvo]
contas = [(p.get("instagram_business_account") or {}).get("username") for p in pags]
if not achou: sys.exit(f"Nenhuma Página ligada ao @{alvo}. Contas vistas: {contas}")
p = achou[0]; gravar("META_IG_PAGE_TOKEN", p["access_token"]); gravar("META_IG_USER_ID", p["instagram_business_account"]["id"])
print(f"OK: @{alvo} ligado (id {p['instagram_business_account']['id']}, página {p['name']}). Token gravado no .env.")
