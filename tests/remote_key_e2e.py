"""Remote key (privacy audit 12/13/2026, Mat): only the QR / link (room code + secret key) can control the board.
A device with just the room code, or an old link after "New code", is refused before it gets any answer or button.

Run (needs a local PeerJS server; `npm i peer@1 express@4` in a folder with tests/peer-test-server.js as server.js):
  PEERSRV=/tmp/peersrv python3 tests/remote_key_e2e.py
"""
import os, subprocess, sys, time, http.server, socketserver, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PEERSRV = os.environ.get("PEERSRV", "/tmp/peersrv")
Q = "peerhost=127.0.0.1&peerport=9000"
ok, bad = [], []


def check(name, cond, info=""):
    (ok if cond else bad).append(name)
    print(("PASS " if cond else "FAIL ") + name, "" if cond else info)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(ROOT), **k)
    def log_message(self, *a): pass


def main():
    ps = subprocess.Popen(["node", "server.js"], cwd=PEERSRV, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    web = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Quiet); port = web.server_address[1]
    web.daemon_threads = True; threading.Thread(target=web.serve_forever, daemon=True).start()
    time.sleep(1.5)
    base = f"http://127.0.0.1:{port}/index.html"
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required", "--disable-features=WebRtcHideLocalIpsWithMdns"])
            board = br.new_page(viewport={"width": 1600, "height": 900})
            berr = []; board.on("pageerror", lambda e: berr.append(str(e)))
            board.goto(f"{base}?{Q}"); board.evaluate("localStorage.clear()"); board.reload(); board.wait_for_timeout(400)
            B = board.evaluate
            board.click("#splash", force=True); board.wait_for_timeout(400)
            board.click("#setupRemoteBtn", force=True)
            board.wait_for_function("document.querySelector('#rpStatus') && /waiting/.test(document.querySelector('#rpStatus').textContent)", timeout=15000)
            url = B("document.querySelector('.rp-url').textContent"); code = B("document.querySelector('.rp-code').textContent")
            key = url.split("key=")[1].split("&")[0] if "key=" in url else ""
            check("link carries the room code and a 10-character key", ("remote=" + code) in url and len(key) == 10, url)
            check("panel note says the code alone can't connect", "room code alone can't connect" in B("document.querySelector('.rboard-note').textContent"))

            def pad(link):
                ctx = br.new_context(viewport={"width": 820, "height": 1180}, has_touch=True, is_mobile=True)
                p = ctx.new_page(); p.goto(link); return p

            # 1) code only (what a student could read off the board): refused, never sees the game
            p1 = pad(f"{base}?remote={code}&{Q}")
            p1.wait_for_timeout(1500)
            check("code only: refused before connecting", "missing its key" in p1.inner_text("#rcConn"), p1.inner_text("#rcConn"))
            # a forged hello with a wrong key straight to the board's peer
            p2 = pad(f"{base}?remote={code}&key=WRONGKEY99&{Q}")
            p2.wait_for_function("/out of date/.test(document.querySelector('#rcConn').textContent)", timeout=20000)
            check("wrong key: the board refuses it", True)
            p2.wait_for_timeout(4000)
            check("wrong key: stays refused (no retry loop)", "out of date" in p2.inner_text("#rcConn"), p2.inner_text("#rcConn"))
            txt = p2.evaluate("document.dispatchEvent(new Event('visibilitychange')); document.querySelector('#rcConn').textContent")
            check("wrong key: coming back to the tab doesn't try again", "out of date" in txt, txt)
            check("wrong key: got no game state (no answers)", p2.evaluate("!!document.querySelector('#rcCard .rc-wait')"))
            board.wait_for_timeout(300)
            check("board counts 0 devices after refusals", "waiting" in B("document.querySelector('#rpStatus').textContent"), B("document.querySelector('#rpStatus').textContent"))

            # 2) the real QR link: connects as before
            p3 = pad(url)
            p3.wait_for_function("document.querySelector('#rcConn').classList.contains('ok')", timeout=20000)
            board.wait_for_timeout(600)
            check("right link: connects", True)
            check("board shows 1 device connected", "1 device" in B("document.querySelector('#rpStatus').textContent"), B("document.querySelector('#rpStatus').textContent"))
            check("key saved on the board (survives a refresh)", B("JSON.parse(localStorage.getItem('gb_remote_key') || 'null')") == key or key in B("Object.values(localStorage).join(' ')"))

            # 3) New code: the old link (and its key) stops working
            board.click("#rpNew", force=True); board.wait_for_timeout(300)
            board.wait_for_function("/waiting|connected/.test(document.querySelector('#rpStatus').textContent)", timeout=15000)
            url2 = B("document.querySelector('.rp-url').textContent")
            check("New code makes a new key too", url2.split("key=")[1].split("&")[0] != key, url2)
            code2 = B("document.querySelector('.rp-code').textContent")
            p4 = pad(f"{base}?remote={code2}&key={key}&{Q}")
            p4.wait_for_function("/out of date/.test(document.querySelector('#rcConn').textContent)", timeout=20000)
            check("old key with the new code: refused", True)
            check("no errors on the board", not berr, berr)
            br.close()
    finally:
        ps.terminate(); web.shutdown()
    print(f"{len(ok)}/{len(ok) + len(bad)} passed")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
