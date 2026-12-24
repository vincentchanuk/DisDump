"""Tests for label-script/qwen-rtx.py with the model and image libraries mocked."""
import contextlib
import importlib.util
import io
import json
import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).parents[1] / "label-script" / "qwen-rtx.py"


class OutOfMemoryError(RuntimeError):
    pass


def load_script():
    names = ["PIL", "torch", "tqdm", "transformers", "qwen_vl_utils"]
    with mock.patch.dict("sys.modules", {name: mock.MagicMock() for name in names}):
        spec = importlib.util.spec_from_file_location("qwen_rtx", SCRIPT)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    module.torch.cuda.OutOfMemoryError = OutOfMemoryError
    return module


def reply(ocr="hello", kind="Meme"):
    return json.dumps({"game_or_type": kind, "visual_tags": "", "ocr_text": ocr})


class ParsingTests(unittest.TestCase):
    def setUp(self):
        self.script = load_script()

    def test_truncated_reply_keeps_text(self):
        for cut, expected in [
            ('Grüße 你好 🎉\\nline \\"two\\"', 'Grüße 你好 🎉\nline "two"'),
            ("C:\\Users\\", "C:\\Users"),
            ("caf\\u00e9 \\ud83c", "café ?"),
        ]:
            with self.subTest(cut=cut):
                raw = '```json\n{"game_or_type": "Code", "visual_tags": "red car", "ocr_text": "' + cut
                self.assertEqual(self.script.clean_vlm_output(raw), (expected, "Code, red car"))

    def test_groupings_match_whole_words(self):
        for tags, expected in [
            ("team photo", "team photo"),
            ("location map", "location map"),
            ("instagram", "instagram"),
            ("cats", "animal, cats"),
            ("RTX4090", "hardware, RTX4090"),
            ("elden ring", "gaming, elden ring"),
            ("food, pizza", "food, pizza"),
        ]:
            with self.subTest(tags=tags):
                self.assertEqual(self.script.enrich_tags_with_groupings(tags), expected)


class IndexingTests(unittest.TestCase):
    def setUp(self):
        self.script = load_script()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(tmp.name)
        self.script.ImageOps.exif_transpose.side_effect = lambda image: image

    def add_images(self, *names):
        for name in names:
            Path(name).parent.mkdir(parents=True, exist_ok=True)
            Path(name).touch()

    def run_main(self, generate):
        """Run main(); generate(names) stands in for the model. Returns (batches, output)."""
        batches = []

        def open_image(path):
            if path.name.startswith("unreadable"):
                raise OSError("bad file")
            image = mock.MagicMock()
            image.__enter__.return_value.convert.return_value = path.name
            return image

        def generate_labels(model, processor, messages):
            names = [m[0]["content"][0]["image"] for m in messages]
            batches.append(len(names))
            return generate(names)

        out = io.StringIO()
        with mock.patch.object(self.script.Image, "open", open_image), \
             mock.patch.object(self.script, "load_qwen_model", return_value=(None, None)), \
             mock.patch.object(self.script, "generate_labels", generate_labels), \
             contextlib.redirect_stdout(out):
            self.script.main()
        return batches, out.getvalue()

    def rows(self):
        with contextlib.closing(sqlite3.connect("screenshots.db")) as conn:
            return dict(conn.execute("SELECT image_filename, ocr_text FROM screenshot_search"))

    def test_out_of_memory_lowers_batch_size(self):
        self.add_images(*[f"png/{i}.png" for i in range(8)])

        def generate(names):
            if len(names) > 1:
                raise OutOfMemoryError("CUDA out of memory")
            return [reply(names[0])]

        batches, _ = self.run_main(generate)
        self.assertEqual(batches, [4, 2] + [1] * 8)
        self.assertEqual(self.rows(), {f"{i}.png": f"{i}.png" for i in range(8)})

    def test_failed_images_are_reported_and_retried(self):
        self.add_images("a.png", "b.png", "bad.png", "unreadable.png", "prose.png", "cut.png", "error.png")

        broken = {
            "prose.png": "Sorry, no.",
            "cut.png": '{"game_or_type": "Photo", "ocr_text":',
            "error.png": '{"error": "unable to process image"}',
        }

        def generate(names):
            if "bad.png" in names:
                raise RuntimeError("boom")
            return [broken.get(n) or reply() for n in names]

        _, output = self.run_main(generate)
        self.assertEqual(set(self.rows()), {"a.png", "b.png"})
        for line in ["bad.png: boom", "unreadable.png: could not read", "prose.png: the model", "cut.png: the model", "error.png: the model"]:
            self.assertIn(line, output)

        self.run_main(lambda names: [reply() for _ in names])
        self.assertEqual(set(self.rows()), {"a.png", "b.png", "bad.png", "prose.png", "cut.png", "error.png"})

    def test_old_blank_rows_are_retried_once(self):
        self.add_images("blank.png", "tagged.png")
        conn = self.script.init_database("screenshots.db")
        conn.execute("INSERT INTO screenshot_search VALUES ('blank.png', '', ''), ('tagged.png', '', 'car')")
        conn.execute("PRAGMA user_version = 0")  # as left by earlier versions
        conn.commit()
        conn.close()

        batches, _ = self.run_main(lambda names: [reply(ocr="", kind="Photo") for _ in names])
        self.assertEqual(batches, [1])
        self.assertEqual(self.rows(), {"blank.png": "", "tagged.png": ""})
        batches, _ = self.run_main(lambda names: self.fail("already indexed"))
        self.assertEqual(batches, [])

    def test_skips_virtual_environments_and_hidden_folders(self):
        self.add_images("png/a.png", "myenv/lib/b.png", ".cache/c.png", "myenv/pyvenv.cfg")
        self.assertEqual([p.name for p in self.script.find_images(Path.cwd())], ["a.png"])


if __name__ == "__main__":
    unittest.main()
