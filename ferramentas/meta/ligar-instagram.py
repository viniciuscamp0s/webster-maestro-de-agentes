"""Liga um ou vários Instagrams profissionais vistos por um login do Facebook.

Uso:
  py -I ligar-instagram.py @perfil [@outro ...]
  py -I ligar-instagram.py --todos

Lê META_APP_ID e META_APP_SECRET do .env, abre o login no navegador e grava, em
uma única reescrita, META_IG_TOKEN_<SLUG>, META_IG_ID_<SLUG> e
META_IG_PERFIS. Com exatamente um @perfil, também mantém as chaves compatíveis
META_IG_PAGE_TOKEN e META_IG_USER_ID.
"""
import http.server
import http.client
import json
import os
import re
import secrets
import sys
import urllib.error
import urllib.parse
import urllib.request
import webbrowser

ENV = os.environ.get("MAESTRO_ENV") or os.path.normpath(
    os.path.join(os.path.dirname(__file__), "..", "..", ".env")
)
V = "v23.0"
RET = "http://localhost:8765/retorno"
ESCOPO = "instagram_basic,instagram_content_publish,instagram_manage_insights,pages_show_list,pages_read_engagement,business_management,instagram_manage_messages,instagram_manage_comments,pages_manage_metadata"
USO = "Uso: py -I ligar-instagram.py @perfil [@outro ...]\n       py -I ligar-instagram.py --todos"


class ErroAPI(Exception):
    pass


def erro_api(corpo):
    try:
        erro = json.loads(corpo).get("error", {})
    except (json.JSONDecodeError, AttributeError):
        erro = {}
    mensagem = erro.get("message") or "erro da API da Meta"
    code = erro.get("code", "?")
    subcode = erro.get("error_subcode", "?")
    return f"{mensagem} ({code}/{subcode})"


def api(url, token=None, **parametros):
    if parametros:
        separador = "&" if "?" in url else "?"
        url += separador + urllib.parse.urlencode(parametros)
    requisicao = urllib.request.Request(url)
    if token:
        requisicao.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(requisicao, timeout=60) as resposta:
            return json.load(resposta)
    except urllib.error.HTTPError as exc:
        raise ErroAPI(erro_api(exc.read().decode("utf-8", "replace"))) from None
    except (urllib.error.URLError, TimeoutError, OSError, http.client.HTTPException):
        raise ErroAPI("não consegui acessar a API da Meta") from None
    except (json.JSONDecodeError, UnicodeError):
        raise ErroAPI("resposta inválida da API da Meta") from None


def ler_env():
    valores = {}
    with open(ENV, encoding="utf-8") as arquivo:
        for linha in arquivo:
            match = re.match(r"\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$", linha)
            if match:
                valores[match.group(1)] = match.group(2).strip('"').strip("'")
    return valores


def gravar_env(valores):
    with open(ENV, encoding="utf-8") as arquivo:
        linhas = arquivo.read().splitlines()
    chaves = set(valores)
    preservadas = []
    for linha in linhas:
        match = re.match(r"\s*([A-Z0-9_]+)\s*=", linha)
        if not match or match.group(1) not in chaves:
            preservadas.append(linha)
    preservadas.extend(f"{chave}={valor}" for chave, valor in valores.items())
    with open(ENV, "w", encoding="utf-8") as arquivo:
        arquivo.write("\n".join(preservadas) + "\n")


def slug(username):
    return re.sub(r"[^A-Z0-9]", "_", username.upper())


def listar_paginas(token):
    url = f"https://graph.facebook.com/{V}/me/accounts"
    parametros = {
        "fields": "name,access_token,instagram_business_account{id,username}",
        "limit": 100,
    }
    paginas = []
    while url:
        resposta = api(url, token, **parametros)
        paginas.extend(resposta.get("data", []))
        proxima = resposta.get("paging", {}).get("next")
        if proxima:
            partes = urllib.parse.urlsplit(proxima)
            consulta = urllib.parse.parse_qsl(partes.query, keep_blank_values=True)
            consulta = [(chave, valor) for chave, valor in consulta if chave != "access_token"]
            url = urllib.parse.urlunsplit((partes.scheme, partes.netloc, partes.path, urllib.parse.urlencode(consulta), partes.fragment))
        else:
            url = None
        parametros = {}
    return paginas


def main():
    argumentos = sys.argv[1:]
    if not argumentos:
        print(USO)
        return 2
    todos = argumentos == ["--todos"]
    if not todos and ("--todos" in argumentos or any(not item.startswith("@") or len(item) == 1 for item in argumentos)):
        print(USO)
        return 2
    pedidos = [] if todos else list(dict.fromkeys(item.lstrip("@").lower() for item in argumentos))

    try:
        ambiente = ler_env()
    except (OSError, UnicodeError):
        print("Não consegui ler o .env da pasta do Maestro")
        return 1
    app, segredo = ambiente.get("META_APP_ID"), ambiente.get("META_APP_SECRET")
    if not app or not segredo:
        print("Falta META_APP_ID ou META_APP_SECRET no .env da pasta do Maestro")
        return 1

    estado = secrets.token_urlsafe(16)
    codigo = {}

    class Retorno(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            consulta = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            ok = consulta.get("state", [""])[0] == estado and "code" in consulta
            if ok:
                codigo["valor"] = consulta["code"][0]
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            texto = "Instagram ligado. Pode fechar esta aba." if ok else "Falhou, tente de novo."
            self.wfile.write(f"<h2>{texto}</h2>".encode())

        def log_message(self, *args):
            pass

    url_login = f"https://www.facebook.com/{V}/dialog/oauth?" + urllib.parse.urlencode({
        "client_id": app,
        "redirect_uri": RET,
        "scope": ESCOPO,
        "state": estado,
        "response_type": "code",
    })
    print("Abra no navegador onde o seu Facebook está logado:\n" + url_login, flush=True)
    try:
        webbrowser.open(url_login)
    except Exception:
        pass
    servidor = http.server.HTTPServer(("127.0.0.1", 8765), Retorno)
    while "valor" not in codigo:
        servidor.handle_request()
    servidor.server_close()

    try:
        token = api(
            f"https://graph.facebook.com/{V}/oauth/access_token",
            client_id=app,
            client_secret=segredo,
            redirect_uri=RET,
            code=codigo["valor"],
        )["access_token"]
        token = api(
            f"https://graph.facebook.com/{V}/oauth/access_token",
            grant_type="fb_exchange_token",
            client_id=app,
            client_secret=segredo,
            fb_exchange_token=token,
        )["access_token"]
        paginas = listar_paginas(token)
    except (ErroAPI, KeyError) as exc:
        print(str(exc) if isinstance(exc, ErroAPI) else "resposta inválida da API da Meta")
        return 1

    contas = {}
    sem_instagram = []
    for pagina in paginas:
        instagram = pagina.get("instagram_business_account")
        if instagram and instagram.get("username") and instagram.get("id") and pagina.get("access_token"):
            contas.setdefault(instagram["username"].lower(), (pagina, instagram))
        else:
            sem_instagram.append(pagina.get("name", "sem nome"))
    escolhidos = list(contas) if todos else [pedido for pedido in pedidos if pedido in contas]
    faltantes = [] if todos else [pedido for pedido in pedidos if pedido not in contas]

    novos_valores = {}
    for username in escolhidos:
        pagina, instagram = contas[username]
        perfil_slug = slug(username)
        novos_valores[f"META_IG_TOKEN_{perfil_slug}"] = pagina["access_token"]
        novos_valores[f"META_IG_ID_{perfil_slug}"] = instagram["id"]
    perfis_anteriores = [item.strip().lstrip("@").lower() for item in ambiente.get("META_IG_PERFIS", "").split(",") if item.strip()]
    perfis = list(dict.fromkeys(perfis_anteriores + escolhidos))
    novos_valores["META_IG_PERFIS"] = ",".join(perfis)
    if len(argumentos) == 1 and not todos and escolhidos:
        pagina, instagram = contas[escolhidos[0]]
        novos_valores["META_IG_PAGE_TOKEN"] = pagina["access_token"]
        novos_valores["META_IG_USER_ID"] = instagram["id"]
    if escolhidos:
        try:
            gravar_env(novos_valores)
        except OSError:
            print("Não consegui gravar o .env da pasta do Maestro")
            return 1

    for username in escolhidos:
        pagina, instagram = contas[username]
        print(f"OK: @{username} (id {instagram['id']}, página {pagina['name']})")
    for username in faltantes:
        print(f"NÃO ACHEI: @{username}")
    if sem_instagram:
        print("Páginas sem Instagram: " + ", ".join(sem_instagram))
    if faltantes or (todos and not escolhidos):
        vistos = ", ".join(f"@{username}" for username in contas) or "nenhum"
        print("@ vistos: " + vistos)
        print("Rode de novo e, na tela do Facebook, clique em Editar acesso e marque todas as Páginas e Instagrams")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
