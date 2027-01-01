"""Tests use their own empty storage folder, never the real one."""

import os
import tempfile

os.environ["TUNERACE_STORAGE"] = tempfile.mkdtemp(prefix="tunerace-test-")
