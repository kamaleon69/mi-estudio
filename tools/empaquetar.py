#!/usr/bin/env python3
"""Regenera las extensiones y el paquete completo. Solo usa la biblioteca estándar."""
import argparse
import json
import shutil
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", type=Path, default=root.parent / "mi-estudio.zip")
args = parser.parse_args()
output = args.output.resolve()
output.parent.mkdir(parents=True, exist_ok=True)

# El paquete se reconstruye a partir de una sola copia del código compartido.
chrome = root / "extension-chrome"
firefox = root / "extension-firefox"
shutil.copyfile(root / "ai-providers.js", chrome / "ai-providers.js")
shutil.copyfile(root / "task-autofill.js", chrome / "task-autofill.js")
for source in chrome.iterdir():
    if source.is_file() and source.suffix in (".js", ".css", ".html"):
        shutil.copyfile(source, firefox / source.name)
version = json.loads((root / "version.json").read_text())["extension"]
for directory in (chrome, firefox):
    manifest_path = directory / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    manifest["version"] = version
    for entry in manifest["content_scripts"]:
        for filename in entry["js"]:
            if not (directory / filename).is_file():
                raise SystemExit(f"Falta {directory.name}/{filename}")
    if not (directory / manifest["options_ui"]["page"]).is_file():
        raise SystemExit("Falta la página de estado de la extensión")
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")

def add_file(archive, file, relative):
    info = ZipInfo(relative.as_posix(), date_time=(1980, 1, 1, 0, 0, 0))
    info.create_system = 3
    info.external_attr = (0o100000 | (file.stat().st_mode & 0o777)) << 16
    archive.writestr(info, file.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)


for directory, filename in [
    ("extension-chrome", "mi-estudio-extension.zip"),
    ("extension-firefox", "mi-estudio-extension-firefox.zip"),
]:
    with ZipFile(root / filename, "w", ZIP_DEFLATED, compresslevel=9) as archive:
        for file in sorted((root / directory).rglob("*")):
            if file.is_file() and not any(part.startswith(".") or part == "__pycache__" for part in file.relative_to(root / directory).parts):
                add_file(archive, file, file.relative_to(root / directory))
    print(filename)

with ZipFile(output, "w", ZIP_DEFLATED, compresslevel=9) as archive:
    for file in sorted(root.rglob("*")):
        relative = file.relative_to(root)
        if file.is_file() and file.resolve() != output and not any(part.startswith(".") or part == "__pycache__" for part in relative.parts):
            add_file(archive, file, relative)
print(output)
