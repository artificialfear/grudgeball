"""Remote long game (Mat, 12/14/2026): the iPad remote stopped updating ~30 min into a game.
The board sent the whole game (incl. every question asked) on every update; past PeerJS's 16,300-byte JSON
limit each update was silently dropped. This plays 80 questions with long answers through a connected
remote and checks the remote still shows each new question's private answer at the end.

Run: PEERSRV=/tmp/peersrv python3 tests/remote_long_game_e2e.py
"""
import os, subprocess, sys, time, http.server, socketserver, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PEERSRV = os.environ.get("PEERSRV", "/tmp/peersrv")
Q = "peerhost=127.0.0.1&peerport=9000"
ok, bad = [], []
def check(name, cond, info=""):
    (ok if cond else bad).append(name); print(("PASS " if cond else "FAIL ") + name, "" if cond else info)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(ROOT), **k)
    def log_message(self, *a): pass

LONG = "\n".join(f"Winterlude question number {i} about the narrator notes for one of our concert pieces?\tA long answer like the ones in the Winterlude sets, with a full sentence of detail number {i}" for i in range(120))

def main():
    ps = subprocess.Popen(["node", "server.js"], cwd=PEERSRV, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    web = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Quiet); port = web.server_address[1]
    web.daemon_threads = True; threading.Thread(target=web.serve_forever, daemon=True).start()
    time.sleep(1.5)
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
            board = br.new_page(viewport={"width": 1600, "height": 900}); berr = []; board.on("pageerror", lambda e: berr.append(str(e)))
            warns = []; board.on("console", lambda m: warns.append(m.text) if "Remote" in m.text else None)
            board.goto(f"http://127.0.0.1:{port}/index.html?{Q}"); board.evaluate("localStorage.clear()"); board.reload(); board.wait_for_timeout(400)
            B = board.evaluate
            board.click("#splash", force=True); board.wait_for_timeout(300)
            B("t => { SETS['Long'] = t; CFG.set = 'Long'; }", LONG)
            board.click("#setupRemoteBtn", force=True)
            board.wait_for_function("document.querySelector('#rpStatus') && /waiting/.test(document.querySelector('#rpStatus').textContent)", timeout=15000)
            url = B("document.querySelector('.rp-url').textContent")
            ipad = br.new_context(viewport={"width": 1024, "height": 768}).new_page(); perr = []; ipad.on("pageerror", lambda e: perr.append(str(e)))
            ipad.goto(url); ipad.wait_for_function("document.querySelector('#rcConn').classList.contains('ok')", timeout=20000)
            board.keyboard.press("Escape"); B("document.querySelectorAll('.modal').forEach(m=>m.remove())")
            B("CFG.boxCount = 120; newGame(); CFG.anims = 0"); board.wait_for_timeout(500)
            print("  set Long parses:", B("parseSet(setText('Long')).length"))
            for n in range(80):
                B("""(()=>{ if(S.phase!=='pick'){ S.phase='pick'; S.cur={}; render(); }
                  let i=S.boxes.findIndex(b=>!b.opened && b.kind==='q' && !b.media); if(i<0) return;
                  pickBox(i); if(Math.random()<.5){ answerWrong(); while(S.phase==='steal') stealPass(); } else answerCorrect();
                  S.teams.forEach(t=>{ t.hearts=8; t.status='alive'; }); S.phase='pick'; S.cur={}; render(); RemoteHost.sync(); })()""")
                if n % 20 == 19: board.wait_for_timeout(150)
            print("  questions asked:", B("S.log.length"), "| full state would be", B("new TextEncoder().encode(JSON.stringify({type:'state',S})).length"), "bytes")
            # one more question: the remote must show THIS question's private answer
            B("pickBox(S.boxes.findIndex(b=>!b.opened && b.kind==='q' && !b.media)); RemoteHost.sync()")
            ans = B("curBox().a")
            try:
                ipad.wait_for_function("a => document.querySelector('.rc-ans') && document.querySelector('.rc-ans').textContent.includes(a)", arg=ans, timeout=8000)
                shown = True
            except Exception: shown = False
            check("after 80 long questions the remote still gets updates (shows the new answer)", shown, ipad.inner_text("body")[:200])
            ipad.locator('[data-ra="correct"]').first.click(force=True); board.wait_for_timeout(600)
            check("and the remote's Correct button still works", B("S.phase") in ("attack", "reveal", "shoot"), B("S.phase"))
            check("no 'too big' errors", not any("too big" in w.lower() or "MessageToBig" in w for w in warns), warns[-3:])
            check("no page errors", not berr and not perr, (berr, perr))
            br.close()
    finally:
        ps.terminate(); web.shutdown()
    print(f"{len(ok)}/{len(ok)+len(bad)} passed"); sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main()
