import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

spec = importlib.util.spec_from_file_location("offline_engine", Path(__file__).with_name("offline-engine.py"))
engine = importlib.util.module_from_spec(spec)
spec.loader.exec_module(engine)


class OfflineEngineTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / "models"
        self.root.mkdir()

    def model(self, name, source, target):
        folder = self.root / name
        folder.mkdir()
        (folder / "metadata.json").write_text(json.dumps({"from_code":source,"to_code":target}))
        return folder

    def test_direction_and_pivot(self):
        self.assertEqual(engine.language_pairs("ar", "en"), [("ar","en")])
        self.assertEqual(engine.language_pairs("de", "ar"), [("de","en"),("en","ar")])
        self.assertEqual(engine.language_pairs("en", "ar"), [("en","ar")])
        with self.assertRaises(engine.EngineError):
            engine.language_pairs("auto", "ar")

    def test_corrupt_other_pack_does_not_break_translation(self):
        (self.root / "broken").mkdir()
        good = self.model("old-en-ar", "en", "ar")
        with patch.object(engine, "translate_model", return_value="مرحبا") as model:
            self.assertEqual(engine.translate_pair(self.root,"en","ar","hello"),"مرحبا")
            self.assertEqual(model.call_args.args[0],good)
        with patch.object(engine, "translate_model", side_effect=ValueError("broken model")):
            with self.assertRaises(engine.EngineError) as err:
                engine.translate_pair(self.root,"en","ar","hello")
            self.assertEqual(err.exception.code,"model_failed")

    def test_pivot_uses_both_model_directions(self):
        self.model("de-en","de","en")
        self.model("en-ar","en","ar")
        with patch.object(engine,"translate_model",side_effect=["hello","مرحبا"]) as model:
            self.assertEqual(engine.translate_chain(self.root,engine.language_pairs("de","ar"),"Hallo"),"مرحبا")
            self.assertEqual(model.call_args_list[1].args[2],"hello")

    def test_missing_model_not_ready_and_no_network_during_status(self):
        with patch.object(engine.socket,"create_connection"), patch.object(engine.socket.socket,"connect"), patch.object(engine.socket.socket,"connect_ex"), patch.object(engine,"fetch_index") as fetch:
            with self.assertRaises(engine.EngineError) as err:
                engine.run("status","ar","en",self.root,"")
            self.assertEqual(err.exception.code,"pack_missing")
            fetch.assert_not_called()

    def test_repair_downloads_only_missing_direction(self):
        self.model("de-en", "de", "en")
        with patch.object(engine,"translate_model",return_value="hello"), patch.object(engine,"https_open") as download:
            engine.install_pair(self.root,"de","en",[])
            download.assert_not_called()
        with patch.object(engine,"https_open") as download:
            with self.assertRaises(engine.EngineError) as err:
                engine.install_pair(self.root,"en","ar",[])
            self.assertEqual(err.exception.code,"unsupported_pair")
            download.assert_not_called()

    def test_rejects_archive_traversal_and_unverified_pack(self):
        archive = Path(self.temp.name) / "bad.zip"
        with zipfile.ZipFile(archive, "w") as out:
            out.writestr("../escaped.txt","bad")
        dest = Path(self.temp.name) / "extract"
        dest.mkdir()
        with self.assertRaises(ValueError):
            engine.extract_model(archive,dest,"en","ar")
        self.assertFalse((Path(self.temp.name) / "escaped.txt").exists())
        with zipfile.ZipFile(archive,"w") as out:
            out.writestr("model/metadata.json",json.dumps({"from_code":"en","to_code":"ar"}))
        with patch.object(engine,"translate_model",side_effect=ValueError("damaged")):
            with self.assertRaises(ValueError):
                engine.extract_model(archive,dest,"en","ar")
        self.assertFalse((self.root / "wordtap-en-ar").exists())


if __name__ == "__main__":
    unittest.main()
