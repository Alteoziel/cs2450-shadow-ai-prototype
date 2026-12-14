"""Point the database and key file at a temp folder so tests never touch data/."""
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from app.database import store
from app.proxy.providers import keys


class TempDataCase(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        for target, name, value in (
            (store, "_DB", root / "shadow.db"),
            (keys, "_PATH", root / "providers.json"),
        ):
            patcher = mock.patch.object(target, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
