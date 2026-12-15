"""Shared by the browser tests: a local web server for the repo, a local PeerJS server, and no outside font requests.
The PeerJS server needs `npm i peer@1 express@4` somewhere; point PEER_NODE_MODULES at that node_modules folder."""
import os, socket, subprocess, sys, time
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
NODE_MODULES = os.environ.get("PEER_NODE_MODULES", str(ROOT.parent / "peerserver" / "node_modules"))
def wait_port(p):
    for _ in range(100):
        try: socket.create_connection(("127.0.0.1", p), 0.2).close(); return
        except OSError: time.sleep(0.1)
    sys.exit("port %d never opened" % p)
def serve(port):
    w = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "--directory", str(ROOT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); wait_port(port); return w
def peer_server():
    p = subprocess.Popen(["node", str(ROOT / "tests" / "peer-test-server.js")], env=dict(os.environ, NODE_PATH=NODE_MODULES), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); wait_port(9000); return p
def no_fonts(page):
    page.route("https://fonts.googleapis.com/**", lambda r: r.abort()); page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
def no_sheet(page):
    page.route("https://docs.google.com/**", lambda r: r.abort())
