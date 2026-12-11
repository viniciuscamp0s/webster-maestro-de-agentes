"""Publica em Instagrams ligados pelo ligar-instagram.py usando a API oficial.

Uso:
  py -I ferramentas/meta/publicar-instagram.py perfis
  py -I ferramentas/meta/publicar-instagram.py postar --perfil @x --tipo foto|carrossel|reels|stories --midia <arquivo-ou-url> [--midia ...] [--legenda "texto" | --legenda-arquivo legenda.txt] [--teste]
  py -I ferramentas/meta/publicar-instagram.py fila agenda.json [--teste]

A agenda é uma lista JSON de itens como
{"id":"opcional","quando":"2026-12-11T18:00","perfil":"@x",
 "tipo":"foto|carrossel|reels|stories","midias":["..."],
 "legenda":"opcional"}. ``quando`` é a hora local do PC, sem fuso, e mídia
relativa parte da pasta da agenda. A fila publica os itens vencidos em ordem,
não repete chaves já registradas e pode ser chamada pelo Agendador de Tarefas a
cada 15 minutos. A chave é o id ou um SHA-1 dos dados; itens já registrados,
inclusive ambíguos, não se repetem. Todos os vencidos são tentados em ordem.

Foto e Reels aceitam uma imagem e um vídeo, respectivamente; Stories aceita
uma mídia e ignora legenda; carrossel aceita de 2 a 10 mídias. URL precisa ser
HTTPS. Imagem local é enviada à hospedagem Supabase configurada no .env e
apagada ao final; PNG/WebP também exigem ffmpeg. Vídeo local usa o upload
resumível da Meta. Legendas acima de 2200 caracteres são cortadas.

Depois de criar cada contêiner, espera FINISHED. ``--teste`` para aí, sem
publicar nem registrar. Uma publicação confirmada ou ambígua entra em
estado/instagram/publicados.jsonl; erro de rede, tempo esgotado ou HTTP 5xx no
media_publish é ambíguo e nunca é repetido automaticamente. Códigos de saída:
0 ok, 1 erro, 2 uso errado e 3 resultado ambíguo.
"""
import argparse
import datetime
import hashlib
import http.client
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

ENV = os.environ.get("MAESTRO_ENV") or os.path.normpath(
    os.path.join(os.path.dirname(__file__), "..", "..", ".env")
)
REGISTRO = os.path.normpath(
    os.path.join(os.path.dirname(__file__), "..", "..", "estado", "instagram", "publicados.jsonl")
)
V = "v23.0"
IMAGENS = {".jpg", ".jpeg", ".png", ".webp"}
VIDEOS = {".mp4", ".mov"}
TIPOS = ("foto", "carrossel", "reels", "stories")


class Erro(Exception):
    pass


class ErroUso(Erro):
    pass


class ErroAPI(Erro):
    def __init__(self, mensagem, status):
        super().__init__(mensagem)
        self.status = status


class ErroRede(Erro):
    pass


class Ambiguo(Exception):
    pass


def ler_env():
    valores = {}
    try:
        with open(ENV, encoding="utf-8") as arquivo:
            for linha in arquivo:
                match = re.match(r"\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$", linha)
                if match:
                    valores[match.group(1)] = match.group(2).strip('"').strip("'")
    except (OSError, UnicodeError):
        raise Erro("não consegui ler o .env da pasta do Maestro") from None
    return valores


def slug(username):
    return re.sub(r"[^A-Z0-9]", "_", username.upper())


def erro_api(corpo):
    try:
        erro = json.loads(corpo).get("error", {})
    except (json.JSONDecodeError, AttributeError):
        erro = {}
    mensagem = erro.get("message") or "erro da API da Meta"
    return f"{mensagem} ({erro.get('code', '?')}/{erro.get('error_subcode', '?')})"


def requisitar(requisicao, api=True):
    try:
        with urllib.request.urlopen(requisicao, timeout=60) as resposta:
            corpo = resposta.read()
    except urllib.error.HTTPError as exc:
        corpo = exc.read().decode("utf-8", "replace")
        if api:
            raise ErroAPI(erro_api(corpo), exc.code) from None
        raise Erro(f"falha na hospedagem de mídia (HTTP {exc.code})") from None
    except (urllib.error.URLError, TimeoutError, OSError, http.client.HTTPException):
        if api:
            raise ErroRede("não consegui acessar a API da Meta") from None
        raise Erro("não consegui acessar a hospedagem de mídia") from None
    try:
        return json.loads(corpo)
    except json.JSONDecodeError:
        if api:
            raise Erro("resposta inválida da API da Meta") from None
        return {}


def meta(metodo, caminho, token, parametros=None):
    url = f"https://graph.facebook.com/{V}/{caminho.lstrip('/')}"
    dados = None
    if metodo == "GET" and parametros:
        url += "?" + urllib.parse.urlencode(parametros)
    elif parametros is not None:
        dados = urllib.parse.urlencode(parametros).encode()
    requisicao = urllib.request.Request(url, data=dados, method=metodo)
    requisicao.add_header("Authorization", f"Bearer {token}")
    if dados is not None:
        requisicao.add_header("Content-Type", "application/x-www-form-urlencoded")
    return requisitar(requisicao)


def perfil_ligado(ambiente, perfil):
    username = perfil.lstrip("@").lower()
    perfil_slug = slug(username)
    token = ambiente.get(f"META_IG_TOKEN_{perfil_slug}")
    ig_id = ambiente.get(f"META_IG_ID_{perfil_slug}")
    if not token or not ig_id:
        raise Erro(f"perfil @{username} não ligado: rode ferramentas/meta/ligar-instagram.py @{username}")
    return username, ig_id, token


def classificar(valor):
    if "://" in valor and not valor.lower().startswith("https://"):
        raise ErroUso("URL de mídia precisa começar com https://")
    caminho = urllib.parse.urlsplit(valor).path if valor.lower().startswith("https://") else valor
    extensao = os.path.splitext(caminho)[1].lower()
    if extensao in IMAGENS:
        return "imagem"
    if extensao in VIDEOS:
        return "video"
    raise ErroUso("extensão de mídia inválida; use JPG, JPEG, PNG, WebP, MP4 ou MOV")


def validar_midias(tipo, valores):
    classes = [classificar(valor) for valor in valores]
    if tipo == "foto" and (len(valores) != 1 or classes != ["imagem"]):
        raise ErroUso("foto exige exatamente 1 imagem")
    if tipo == "reels" and (len(valores) != 1 or classes != ["video"]):
        raise ErroUso("reels exige exatamente 1 vídeo")
    if tipo == "stories" and len(valores) != 1:
        raise ErroUso("stories exige exatamente 1 mídia")
    if tipo == "carrossel" and not 2 <= len(valores) <= 10:
        raise ErroUso("carrossel exige de 2 a 10 mídias")
    return classes


def legenda_valida(legenda):
    if not isinstance(legenda, str):
        raise Erro("legenda precisa ser texto")
    legenda = legenda or ""
    if len(legenda) > 2200:
        print("Aviso: legenda cortada para 2200 caracteres")
        return legenda[:2200]
    return legenda


def subir_imagem(caminho, ambiente):
    base = ambiente.get("IG_SUPABASE_URL")
    chave = ambiente.get("IG_SUPABASE_KEY")
    bucket = ambiente.get("IG_SUPABASE_BUCKET")
    if not base or not chave or not bucket:
        raise Erro("imagem local precisa de hospedagem pública: configure IG_SUPABASE_URL, IG_SUPABASE_KEY e IG_SUPABASE_BUCKET no .env ou passe uma URL https")
    nome = f"{uuid.uuid4()}.jpg"
    rota = f"{urllib.parse.quote(bucket, safe='')}/{nome}"
    try:
        with open(caminho, "rb") as arquivo:
            dados = arquivo.read()
    except OSError:
        raise Erro("não consegui ler a imagem local") from None
    requisicao = urllib.request.Request(
        f"{base.rstrip('/')}/storage/v1/object/{rota}", data=dados, method="POST"
    )
    requisicao.add_header("Authorization", f"Bearer {chave}")
    requisicao.add_header("apikey", chave)
    requisicao.add_header("Content-Type", "image/jpeg")
    requisicao.add_header("x-upsert", "true")
    requisitar(requisicao, api=False)
    publica = f"{base.rstrip('/')}/storage/v1/object/public/{rota}"
    return publica, nome


def apagar_imagem(nome, ambiente):
    base = ambiente["IG_SUPABASE_URL"]
    chave = ambiente["IG_SUPABASE_KEY"]
    bucket = urllib.parse.quote(ambiente["IG_SUPABASE_BUCKET"], safe="")
    dados = json.dumps({"prefixes": [nome]}).encode()
    requisicao = urllib.request.Request(
        f"{base.rstrip('/')}/storage/v1/object/{bucket}", data=dados, method="DELETE"
    )
    requisicao.add_header("Authorization", f"Bearer {chave}")
    requisicao.add_header("apikey", chave)
    requisicao.add_header("Content-Type", "application/json")
    try:
        requisitar(requisicao, api=False)
    except Erro as exc:
        print(f"Aviso: não consegui apagar mídia temporária: {exc}")


def preparar_midias(valores, classes, ambiente):
    preparadas = []
    temporarios = []
    try:
        for valor, classe in zip(valores, classes):
            if valor.lower().startswith("https://"):
                preparadas.append({"tipo": classe, "url": valor})
                continue
            if not os.path.isfile(valor):
                raise Erro("arquivo de mídia local não encontrado")
            if classe == "video":
                preparadas.append({"tipo": classe, "arquivo": valor})
                continue
            caminho = valor
            if os.path.splitext(valor)[1].lower() in {".png", ".webp"}:
                if not shutil.which("ffmpeg"):
                    raise Erro("converta para JPG ou instale o ffmpeg")
                temporario = tempfile.NamedTemporaryFile(suffix=".jpg", delete=False)
                temporario.close()
                temporarios.append(temporario.name)
                try:
                    processo = subprocess.run(
                        ["ffmpeg", "-y", "-loglevel", "error", "-i", valor, "-q:v", "2", temporario.name],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                except OSError:
                    raise Erro("converta para JPG ou instale o ffmpeg") from None
                if processo.returncode:
                    raise Erro("não consegui converter a imagem para JPEG")
                caminho = temporario.name
            url, nome = subir_imagem(caminho, ambiente)
            preparadas.append({"tipo": classe, "url": url, "hospedada": nome})
        return preparadas, temporarios
    except Exception:
        for midia in preparadas:
            if midia.get("hospedada"):
                apagar_imagem(midia["hospedada"], ambiente)
        for caminho in temporarios:
            try:
                os.unlink(caminho)
            except OSError:
                pass
        raise


def upload_video(container_id, caminho, token):
    try:
        tamanho = os.path.getsize(caminho)
        arquivo = open(caminho, "rb")
    except OSError:
        raise Erro("não consegui ler o vídeo local") from None
    requisicao = urllib.request.Request(
        f"https://rupload.facebook.com/ig-api-upload/{V}/{container_id}", data=arquivo, method="POST"
    )
    requisicao.add_header("Authorization", f"OAuth {token}")
    requisicao.add_header("offset", "0")
    requisicao.add_header("file_size", str(tamanho))
    requisicao.add_header("Content-Length", str(tamanho))
    try:
        resposta = requisitar(requisicao)
    finally:
        arquivo.close()
    if resposta.get("success") is not True:
        raise Erro("upload do vídeo não foi aceito pela Meta")


def criar_container(ig_id, token, parametros, midia=None):
    if midia and midia["tipo"] == "video":
        if "url" in midia:
            parametros["video_url"] = midia["url"]
        else:
            parametros["upload_type"] = "resumable"
    elif midia:
        parametros["image_url"] = midia["url"]
    resposta = meta("POST", f"{ig_id}/media", token, parametros)
    container_id = resposta.get("id")
    if not container_id:
        raise Erro("a Meta não devolveu o id do contêiner")
    if midia and midia["tipo"] == "video" and "arquivo" in midia:
        upload_video(container_id, midia["arquivo"], token)
    return container_id


def esperar(container_id, token, video):
    limite = time.monotonic() + (600 if video else 120)
    while True:
        resposta = meta("GET", container_id, token, {"fields": "status_code,status"})
        estado = resposta.get("status_code")
        if estado == "FINISHED":
            return
        if estado in {"ERROR", "EXPIRED"}:
            raise Erro(str(resposta.get("status") or f"contêiner {estado.lower()}"))
        if time.monotonic() >= limite:
            raise Erro("tempo esgotado esperando o contêiner")
        time.sleep(5)


def montar_container(ig_id, token, tipo, midias, legenda):
    if tipo == "foto":
        container_id = criar_container(ig_id, token, {"caption": legenda}, midias[0])
        esperar(container_id, token, False)
        return container_id
    if tipo == "reels":
        container_id = criar_container(
            ig_id, token, {"media_type": "REELS", "share_to_feed": "true", "caption": legenda}, midias[0]
        )
        esperar(container_id, token, True)
        return container_id
    if tipo == "stories":
        container_id = criar_container(ig_id, token, {"media_type": "STORIES"}, midias[0])
        esperar(container_id, token, midias[0]["tipo"] == "video")
        return container_id

    filhos = []
    for midia in midias:
        parametros = {"is_carousel_item": "true"}
        if midia["tipo"] == "video":
            parametros["media_type"] = "VIDEO"
        filho = criar_container(ig_id, token, parametros, midia)
        esperar(filho, token, midia["tipo"] == "video")
        filhos.append(filho)
    pai = criar_container(ig_id, token, {
        "media_type": "CAROUSEL", "children": ",".join(filhos), "caption": legenda
    })
    esperar(pai, token, False)
    return pai


def registrar(perfil, tipo, valores, media_id, permalink, resultado, chave):
    linha = {
        "em": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
        "perfil": f"@{perfil}",
        "tipo": tipo,
        "midias": valores,
        "media_id": media_id,
        "permalink": permalink,
        "resultado": resultado,
        "chave": chave,
    }
    try:
        os.makedirs(os.path.dirname(REGISTRO), exist_ok=True)
        with open(REGISTRO, "a", encoding="utf-8") as arquivo:
            arquivo.write(json.dumps(linha, ensure_ascii=False) + "\n")
    except OSError:
        raise Erro("não consegui gravar o registro de publicações") from None


def executar_publicacao(ambiente, perfil, tipo, valores, legenda, teste=False, chave=None, valores_registro=None):
    username, ig_id, token = perfil_ligado(ambiente, perfil)
    classes = validar_midias(tipo, valores)
    legenda = legenda_valida(legenda)
    if tipo == "stories" and legenda:
        print("Stories ignora legenda")
        legenda = ""
    preparadas, temporarios = preparar_midias(valores, classes, ambiente)
    try:
        container_id = montar_container(ig_id, token, tipo, preparadas, legenda)
        if teste:
            print(f"contêiner pronto, NÃO publicado: @{username} {tipo}")
            return "teste"
        try:
            resposta = meta("POST", f"{ig_id}/media_publish", token, {"creation_id": container_id})
        except ErroRede:
            registrar(username, tipo, valores_registro or valores, None, None, "ambiguo", chave)
            print("resultado ambíguo: confira no app do Instagram antes de tentar de novo")
            raise Ambiguo
        except ErroAPI as exc:
            if exc.status < 500:
                raise
            registrar(username, tipo, valores_registro or valores, None, None, "ambiguo", chave)
            print("resultado ambíguo: confira no app do Instagram antes de tentar de novo")
            raise Ambiguo
        media_id = resposta.get("id")
        if not media_id:
            raise Erro("a Meta não devolveu o id da publicação")
        permalink = None
        try:
            confirmacao = meta("GET", media_id, token, {"fields": "permalink,media_product_type,timestamp"})
            permalink = confirmacao.get("permalink")
        except Erro as exc:
            print(f"Aviso: publicação feita, mas não consegui confirmar: {exc}")
        registrar(username, tipo, valores_registro or valores, media_id, permalink, "publicado", chave)
        print(f"PUBLICADO: @{username} {tipo} {permalink or media_id}")
        return "publicado"
    finally:
        for midia in preparadas:
            if midia.get("hospedada"):
                apagar_imagem(midia["hospedada"], ambiente)
        for caminho in temporarios:
            try:
                os.unlink(caminho)
            except OSError:
                pass


def comando_perfis(ambiente):
    perfis = [item.strip().lstrip("@").lower() for item in ambiente.get("META_IG_PERFIS", "").split(",") if item.strip()]
    falhou = False
    for perfil in perfis:
        try:
            username, ig_id, token = perfil_ligado(ambiente, perfil)
        except Erro as exc:
            print(exc)
            falhou = True
            continue
        try:
            resposta = meta("GET", f"{ig_id}/content_publishing_limit", token, {"fields": "quota_usage,config"})
            dados = resposta.get("data")
            limite = dados[0] if isinstance(dados, list) and dados else resposta
            print(f"@{username}  id {ig_id}  publicações nas últimas 24 h: {limite.get('quota_usage')}/{limite.get('config', {}).get('quota_total')}")
        except Erro as exc:
            print(f"@{perfil}  id {ig_id}  limite: não consegui ler ({exc})")
    return 1 if falhou else 0


def ler_registradas():
    chaves = {}
    try:
        with open(REGISTRO, encoding="utf-8") as arquivo:
            for linha in arquivo:
                try:
                    registro = json.loads(linha)
                    chave = registro.get("chave")
                except json.JSONDecodeError:
                    continue
                if chave is not None:
                    chaves[str(chave)] = registro.get("resultado")
    except FileNotFoundError:
        pass
    except (OSError, UnicodeError):
        raise Erro("não consegui ler o registro de publicações") from None
    return chaves


def chave_item(item):
    if item.get("id") is not None:
        return str(item["id"])
    texto = "|".join([
        str(item["perfil"]), str(item["tipo"]), str(item["quando"]),
        *(str(valor) for valor in item["midias"]),
    ])
    return hashlib.sha1(texto.encode()).hexdigest()


def comando_fila(ambiente, caminho, teste):
    try:
        with open(caminho, encoding="utf-8") as arquivo:
            agenda = json.load(arquivo)
    except (OSError, UnicodeError, json.JSONDecodeError):
        raise Erro("não consegui ler a agenda JSON") from None
    if not isinstance(agenda, list):
        raise Erro("a agenda precisa ser uma lista JSON")
    pasta = os.path.dirname(os.path.abspath(caminho))
    agora = datetime.datetime.now()
    registradas = ler_registradas()
    prontos = []
    erros = 0
    ambiguos = 0
    futuros = 0
    for item in agenda:
        try:
            if not isinstance(item, dict):
                raise ValueError
            quando = datetime.datetime.fromisoformat(item["quando"])
            if quando.tzinfo is not None:
                raise ValueError
            if item["tipo"] not in TIPOS or not isinstance(item["midias"], list) or not item["midias"]:
                raise ValueError
            item["perfil"]
            chave = chave_item(item)
        except (KeyError, TypeError, ValueError):
            print("Erro na fila: item inválido")
            erros += 1
            continue
        if quando > agora:
            futuros += 1
        elif registradas.get(chave) == "ambiguo":
            ambiguos += 1
        elif chave not in registradas:
            prontos.append((quando, item, chave))
    publicados = 0
    for _, item, chave in sorted(prontos, key=lambda valor: valor[0]):
        if chave in registradas:
            continue
        originais = [str(valor) for valor in item["midias"]]
        valores = [
            valor if valor.lower().startswith("https://") or os.path.isabs(valor) else os.path.join(pasta, valor)
            for valor in originais
        ]
        try:
            resultado = executar_publicacao(
                ambiente, str(item["perfil"]), item["tipo"], valores, item.get("legenda", ""),
                teste, chave, originais,
            )
            if resultado == "publicado":
                publicados += 1
                registradas[chave] = "publicado"
        except Ambiguo:
            ambiguos += 1
            registradas[chave] = "ambiguo"
        except Erro as exc:
            print(f"Erro na fila: {exc}")
            erros += 1
    print(f"Resumo: {publicados} publicados, {erros} com erro, {ambiguos} ambíguos, {futuros} ainda no futuro")
    if ambiguos:
        print("ambíguo, confira no app")
        return 3
    return 1 if erros else 0


def parser_cli():
    parser = argparse.ArgumentParser(description="Publica fotos, carrosséis, Reels e Stories no Instagram.")
    sub = parser.add_subparsers(dest="comando")
    sub.add_parser("perfis")
    postar = sub.add_parser("postar")
    postar.add_argument("--perfil", required=True)
    postar.add_argument("--tipo", required=True, choices=TIPOS)
    postar.add_argument("--midia", required=True, action="append")
    legenda = postar.add_mutually_exclusive_group()
    legenda.add_argument("--legenda")
    legenda.add_argument("--legenda-arquivo")
    postar.add_argument("--teste", action="store_true")
    fila = sub.add_parser("fila")
    fila.add_argument("agenda")
    fila.add_argument("--teste", action="store_true")
    return parser


def main():
    parser = parser_cli()
    if len(sys.argv) == 1:
        parser.print_usage()
        return 2
    argumentos = parser.parse_args()
    try:
        ambiente = ler_env()
        if argumentos.comando == "perfis":
            return comando_perfis(ambiente)
        if argumentos.comando == "fila":
            return comando_fila(ambiente, argumentos.agenda, argumentos.teste)
        if argumentos.comando == "postar":
            legenda = argumentos.legenda or ""
            if argumentos.legenda_arquivo:
                try:
                    with open(argumentos.legenda_arquivo, encoding="utf-8") as arquivo:
                        legenda = arquivo.read()
                except (OSError, UnicodeError):
                    raise Erro("não consegui ler o arquivo de legenda") from None
            executar_publicacao(
                ambiente, argumentos.perfil, argumentos.tipo, argumentos.midia, legenda, argumentos.teste
            )
            return 0
        parser.print_usage()
        return 2
    except Ambiguo:
        return 3
    except ErroUso as exc:
        print(exc)
        return 2
    except Erro as exc:
        print(exc)
        return 1


if __name__ == "__main__":
    sys.exit(main())
