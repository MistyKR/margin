from pathlib import Path
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser

ROOT = Path(__file__).resolve().parent
URL = "http://127.0.0.1:8767/"
MARKER = b"margin.workspace.v1"

def ready():
    try:
        with urllib.request.urlopen(URL + "app.js", timeout=.6) as reply:
            return reply.status == 200 and MARKER in reply.read()
    except (OSError, urllib.error.URLError):
        return False

def main():
    if not ready():
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "DETACHED_PROCESS", 0)
        server = subprocess.Popen([sys.executable, str(ROOT / "serve.py")],
                                  cwd=ROOT, creationflags=flags,
                                  stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(24):
            if ready():
                break
            if server.poll() is not None:
                break
            time.sleep(.2)
        if not ready():
            print("MARGIN could not start on port 8767.")
            return 1
    print("MARGIN local preview is ready.")
    if "--check" not in sys.argv:
        webbrowser.open(URL + "#/home")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
