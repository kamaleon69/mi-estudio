#!/usr/bin/env python3
"""Publica una revisión de una extensión que ya existe en Chrome Web Store o Edge Add-ons."""
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
GOOGLE = "https://chromewebstore.googleapis.com"
EDGE = "https://api.addons.microsoftedge.microsoft.com"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def required(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise ValueError(f"Falta configurar {name}.")
    return value


def request(url, method="GET", headers=None, data=None, expected=200):
    req = Request(url, method=method, headers={"Accept": "application/json", **(headers or {})}, data=data)
    try:
        with build_opener(NoRedirect()).open(req, timeout=30) as response:
            if response.status != expected:
                raise RuntimeError(f"El proveedor respondió con HTTP {response.status}.")
            content = response.read()
            return (json.loads(content) if content else {}), response.headers
    except HTTPError as error:
        raise RuntimeError(f"La solicitud {method} del proveedor respondió con HTTP {error.code}.") from None
    except URLError:
        raise RuntimeError(f"No se pudo completar la solicitud {method} al proveedor.") from None


def wait_state(initial, read, complete, pending, description):
    state = initial
    for _ in range(24):
        if state == complete:
            return
        if state not in pending:
            raise RuntimeError(f"{description}: estado inesperado {state!r}.")
        time.sleep(5)
        state = read()
    if state != complete:
        raise RuntimeError(f"{description}: no terminó a tiempo. Consulta el panel de la tienda antes de repetir.")


def publish_chrome(package):
    publisher, item = required("CHROME_PUBLISHER_ID"), required("CHROME_EXTENSION_ID")
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", publisher) or not re.fullmatch(r"[a-p]{32}", item):
        raise ValueError("Revisa el identificador de editor y de extensión de Chrome.")
    token, _ = request("https://oauth2.googleapis.com/token", "POST",
                       {"Content-Type": "application/x-www-form-urlencoded"},
                       urlencode(dict(client_id=required("CHROME_CLIENT_ID"),
                                      client_secret=required("CHROME_CLIENT_SECRET"),
                                      refresh_token=required("CHROME_REFRESH_TOKEN"),
                                      grant_type="refresh_token")).encode())
    auth = {"Authorization": "Bearer " + token["access_token"]}
    path = f"/v2/publishers/{publisher}/items/{item}"
    upload, _ = request(GOOGLE + "/upload" + path + ":upload", "POST", auth, package)
    wait_state(upload.get("uploadState"),
               lambda: request(GOOGLE + path + ":fetchStatus", headers=auth)[0].get("lastAsyncUploadState"),
               "SUCCEEDED", {"IN_PROGRESS"}, "Carga de Chrome")
    request(GOOGLE + path + ":publish", "POST", {**auth, "Content-Type": "application/json"}, b"{}")
    print("Revisión enviada a Chrome Web Store.")


def operation_url(location, base, expected_path):
    if not location:
        raise RuntimeError("Edge no devolvió el identificador de operación.")
    value = urlsplit(location)
    if value.query or value.fragment or (value.netloc and (value.scheme, value.netloc) != ("https", "api.addons.microsoftedge.microsoft.com")):
        raise RuntimeError("Edge devolvió una URL de operación inesperada.")
    operation = value.path.rstrip("/").rsplit("/", 1)[-1]
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", operation):
        raise RuntimeError("Edge devolvió un identificador de operación no válido.")
    if "/" in value.path.strip("/") and not value.path.startswith(expected_path + "/"):
        raise RuntimeError("Edge devolvió una ruta de operación inesperada.")
    return base + expected_path + "/" + operation


def publish_edge(package):
    product = required("EDGE_PRODUCT_ID")
    if not re.fullmatch(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", product, re.IGNORECASE):
        raise ValueError("Revisa el identificador de producto de Edge.")
    auth = {"Authorization": "ApiKey " + required("EDGE_API_KEY"), "X-ClientID": required("EDGE_CLIENT_ID")}
    path = f"/v1/products/{product}/submissions"
    _, upload = request(EDGE + path + "/draft/package", "POST",
                        {**auth, "Content-Type": "application/zip"}, package, expected=202)
    poll = operation_url(upload.get("Location"), EDGE, path + "/draft/package/operations")
    wait_state("InProgress", lambda: request(poll, headers=auth)[0].get("status"),
               "Succeeded", {"InProgress"}, "Carga de Edge")
    _, publish = request(EDGE + path, "POST", {**auth, "Content-Type": "application/json"},
                         json.dumps({"notes": "Actualización de Mi Estudio."}).encode(), expected=202)
    poll = operation_url(publish.get("Location"), EDGE, path + "/operations")
    wait_state("InProgress", lambda: request(poll, headers=auth)[0].get("status"),
               "Succeeded", {"InProgress"}, "Envío a Edge")
    print("Revisión enviada a Edge Add-ons.")


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in {"chrome", "edge"}:
        raise ValueError("Uso: publicar-extension.py chrome|edge")
    archive = ROOT / "mi-estudio-extension.zip"
    expected = json.loads((ROOT / "version.json").read_text())["extension"]
    with ZipFile(archive) as zip_file:
        if zip_file.testzip() or json.loads(zip_file.read("manifest.json")).get("version") != expected:
            raise ValueError("El ZIP no es válido o su versión no coincide con version.json.")
    publish = publish_chrome if sys.argv[1] == "chrome" else publish_edge
    publish(archive.read_bytes())


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, ValueError, OSError, KeyError) as error:
        sys.exit(str(error))
