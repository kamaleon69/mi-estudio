import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "tools" / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ReleaseTests(unittest.TestCase):
    def test_chrome_waits_for_upload_before_submitting(self):
        module = load("publicar-extension")
        answers = [
            ({"access_token": "fixture"}, {}),
            ({"uploadState": "IN_PROGRESS"}, {}),
            ({"lastAsyncUploadState": "SUCCEEDED"}, {}),
            ({}, {}),
        ]
        config = {
            "CHROME_PUBLISHER_ID": "publisher-123",
            "CHROME_EXTENSION_ID": "a" * 32,
            "CHROME_CLIENT_ID": "client",
            "CHROME_CLIENT_SECRET": "not-real",
            "CHROME_REFRESH_TOKEN": "not-real",
        }
        with patch.dict(module.os.environ, config), patch.object(module, "request", side_effect=answers) as calls, patch.object(module.time, "sleep"):
            module.publish_chrome(b"ZIP fixture")
        self.assertTrue(calls.call_args_list[1].args[0].endswith(":upload"))
        self.assertTrue(calls.call_args_list[2].args[0].endswith(":fetchStatus"))
        self.assertTrue(calls.call_args_list[3].args[0].endswith(":publish"))

    def test_edge_rejects_redirected_operation_urls(self):
        module = load("publicar-extension")
        path = "/v1/products/123/submissions/draft/package/operations"
        self.assertEqual(module.operation_url("operation-123", module.EDGE, path), module.EDGE + path + "/operation-123")
        with self.assertRaises(RuntimeError):
            module.operation_url("https://other.example" + path + "/operation-123", module.EDGE, path)

    def test_firefox_requires_signature_files_and_rejects_changed_bytes(self):
        module = load("actualizar-canal-firefox")
        manifest = json.loads((ROOT / "extension-firefox/manifest.json").read_text())
        version = manifest["version"]
        identity = manifest["browser_specific_settings"]["gecko"]["id"]
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work)
            xpi = folder / f"mi-estudio-{version}.xpi"
            feed = folder / "update.json"
            feed.write_text(json.dumps({"addons": {identity: {"updates": []}}}))

            def write_xpi(marker=None):
                with ZipFile(xpi, "w") as archive:
                    archive.writestr("manifest.json", json.dumps(manifest))
                    if marker:
                        archive.writestr("META-INF/mozilla.rsa", marker)

            write_xpi()
            with self.assertRaisesRegex(ValueError, "firma"):
                module.update_feed(xpi, feed)
            write_xpi(marker="fixture only")
            module.update_feed(xpi, feed)
            module.update_feed(xpi, feed)
            updates = json.loads(feed.read_text())["addons"][identity]["updates"]
            self.assertEqual(len(updates), 1)
            self.assertRegex(updates[0]["update_hash"], r"^sha256:[0-9a-f]{64}$")
            write_xpi(marker="different fixture")
            with self.assertRaisesRegex(ValueError, "otros bytes"):
                module.update_feed(xpi, feed)
