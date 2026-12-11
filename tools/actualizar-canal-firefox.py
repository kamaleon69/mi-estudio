#!/usr/bin/env python3
"""Registra en el canal únicamente un XPI publicado con la versión e ID del proyecto."""
import argparse
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
REPO = "kamaleon69/mi-estudio"


def version_number(version):
    if not re.fullmatch(r"\d+(?:\.\d+){1,3}", version):
        raise ValueError("El canal solo acepta versiones numéricas.")
    return tuple(int(part) for part in version.split("."))


def update_feed(xpi, feed):
    expected = json.loads((ROOT / "extension-firefox/manifest.json").read_text())
    version = expected["version"]
    identity = expected["browser_specific_settings"]["gecko"]
    addon_id = identity["id"]
    if str(xpi.name) != f"mi-estudio-{version}.xpi":
        raise ValueError("El XPI debe llamarse mi-estudio-<versión>.xpi.")
    with ZipFile(xpi) as package:
        if package.testzip():
            raise ValueError("El XPI está dañado.")
        manifest = json.loads(package.read("manifest.json"))
        if manifest["version"] != version or manifest["browser_specific_settings"]["gecko"] != identity:
            raise ValueError("La versión, el identificador o el canal del XPI no coinciden con el proyecto.")
        if not {"META-INF/mozilla.rsa", "META-INF/cose.sig"}.intersection(package.namelist()):
            raise ValueError("El XPI no contiene los archivos de firma esperados de Mozilla.")
    release = {
        "version": version,
        "update_link": f"https://github.com/{REPO}/releases/download/firefox-v{version}/{xpi.name}",
        "update_hash": f"sha256:{hashlib.sha256(xpi.read_bytes()).hexdigest()}",
    }
    manifest = json.loads(feed.read_text())
    updates = manifest["addons"][addon_id]["updates"]
    if any(version_number(item["version"]) > version_number(version) for item in updates):
        raise ValueError("El canal ya contiene una versión más reciente.")
    if any(item["version"] == version and item != release for item in updates):
        raise ValueError("Esa versión ya se publicó con otros bytes. Sube el número de versión.")
    if release not in updates:
        updates.append(release)
    feed.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("xpi", type=Path)
    parser.add_argument("--feed", type=Path, default=ROOT / "firefox-updates.json")
    args = parser.parse_args()
    try:
        update_feed(args.xpi, args.feed)
    except (ValueError, KeyError, OSError) as error:
        parser.exit(1, f"{error}\n")
