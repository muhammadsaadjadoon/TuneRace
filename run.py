"""Start TuneRace with one command: python run.py

It creates its own Python environment, installs what is missing, and opens the app in your browser.
Node.js is only needed when the web app has to be built (after a git clone, or when you change it).
"""
from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND, WEB, VENV = ROOT / "backend", ROOT / "frontend", ROOT / ".venv"
PY = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def run(cmd: list, cwd: Path) -> None:
    if subprocess.run([str(c) for c in cmd], cwd=cwd).returncode:
        sys.exit(f"\nThis step failed: {' '.join(map(str, cmd))}\nRead the message above, fix it, and start again.")


def web_version() -> str:
    """A fingerprint of the web app source, the same on every system."""
    h = hashlib.sha256()
    files = [*(WEB / "src").rglob("*"), *(WEB / "public").rglob("*"), WEB / "index.html", WEB / "package-lock.json"]
    for f in sorted((f for f in files if f.is_file()), key=lambda f: f.relative_to(WEB).as_posix()):
        h.update(f.relative_to(WEB).as_posix().encode() + f.read_bytes().replace(b"\r\n", b"\n"))
    return h.hexdigest()


def build_web(force: bool = False) -> None:
    stamp, now = WEB / "dist" / ".version", web_version()
    if not force and stamp.exists() and stamp.read_text().strip() == now:
        return
    npm = shutil.which("npm")
    if not npm:
        sys.exit("The web app must be built, but Node.js was not found.\nInstall the LTS version from https://nodejs.org, open a new terminal and start again.")
    if not (WEB / "node_modules").exists():
        print("Installing web packages")
        run([npm, "ci", "--no-fund", "--no-audit"], WEB)
    print("Building the web app")
    run([npm, "run", "build"], WEB)
    stamp.write_text(now)


def main() -> None:
    p = argparse.ArgumentParser(description="Start TuneRace")
    p.add_argument("--port", type=int, default=8000)
    p.add_argument("--no-browser", action="store_true", help="do not open the browser")
    p.add_argument("--build", action="store_true", help="only build the web app")
    a = p.parse_args()
    if sys.version_info < (3, 11):
        sys.exit("TuneRace needs Python 3.11 or newer.")
    build_web(force=a.build)
    if a.build:
        return

    stamp, req = VENV / ".installed", BACKEND / "requirements.txt"
    want = f"{sys.version_info[0]}.{sys.version_info[1]}\n{req.read_text()}"
    if not stamp.exists() or stamp.read_text() != want:
        print("Creating a Python environment")
        # --clear also repairs an environment that was left unfinished or made by another Python version.
        run([sys.executable, "-m", "venv", "--clear", VENV], ROOT)
        print("Installing Python packages. This happens once and takes a few minutes.")
        run([PY, "-m", "pip", "install", "-q", "--disable-pip-version-check", "-r", req], ROOT)
        stamp.write_text(want)

    with socket.socket() as s:
        if s.connect_ex(("127.0.0.1", a.port)) == 0:
            sys.exit(f"Port {a.port} is already in use. TuneRace may already be running.\nOpen http://localhost:{a.port} or start with: python run.py --port 8001")

    url = f"http://localhost:{a.port}"
    print(f"\nTuneRace is starting at {url}\nKeep this window open. Press Ctrl+C to stop.\n")

    def open_when_ready() -> None:
        for _ in range(120):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{a.port}/api/health", timeout=1)
                webbrowser.open(url)
                return
            except OSError:
                time.sleep(0.5)

    if not a.no_browser:
        threading.Thread(target=open_when_ready, daemon=True).start()
    try:
        subprocess.run([str(PY), "-m", "uvicorn", "tunerace.api:app", "--port", str(a.port), "--log-level", "warning"], cwd=BACKEND)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
