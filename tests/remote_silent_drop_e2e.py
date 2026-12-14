"""Remote silent drop (Mat, 12/14/2026): the MacBook remote stopped working ~30 min into a game.
A WebRTC link can die without either side getting a 'close' (Wi-Fi blip, network drops the route, laptop
screen lock). This test freezes the data channel on the board side with no close event and checks that
the remote notices, says so, reconnects by itself, and that the board drops the dead connection.

Run (needs a local PeerJS server; `npm i peer@1 express@4` in a folder with tests/peer-test-server.js as server.js):
  PEERSRV=/tmp/peersrv python3 tests/remote_silent_drop_e2e.py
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

# Records every RTCDataChannel so the test can freeze one without closing it.
SPY = """(()=>{ window.__dcs = [];
  const wrap = d => { if(d.__w) return d; d.__w = true; window.__dcs.push(d);
    const ael = d.addEventListener.bind(d);
    d.addEventListener = (t, fn, o) => ael(t, t==='message' ? (e => { if(!d.__frozen) fn(e); }) : fn, o);
    let om = null; Object.defineProperty(d, 'onmessage', {configurable:true, get(){ return om; }, set(f){ om = f; }});
    ael('message', e => { if(!d.__frozen && om) om.call(d, e); });
    const snd = d.send.bind(d); d.send = (...a) => { if(!d.__frozen) return snd(...a); };
    return d; };
  const O = window.RTCPeerConnection; if(!O) return;
  window.RTCPeerConnection = function(...a){ const pc = new O(...a);
    pc.addEventListener('datachannel', e => wrap(e.channel));
    const cd = pc.createDataChannel.bind(pc); pc.createDataChannel = (...b) => wrap(cd(...b));
    return pc; };
  window.RTCPeerConnection.prototype = O.prototype;
  window.__freeze = () => window.__dcs.forEach(d => { d.__frozen = true; });   // both directions, no close event
})();"""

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
            board = br.new_page(viewport={"width": 1600, "height": 900}); board.add_init_script(SPY)
            berr = []; board.on("pageerror", lambda e: berr.append(str(e)))
            board.goto(f"{base}?{Q}"); board.evaluate("localStorage.clear()"); board.reload(); board.wait_for_timeout(400)
            B = board.evaluate
            board.click("#splash", force=True); board.wait_for_timeout(400)
            board.click("#setupRemoteBtn", force=True)
            board.wait_for_function("document.querySelector('#rpStatus') && /waiting/.test(document.querySelector('#rpStatus').textContent)", timeout=15000)
            url = B("document.querySelector('.rp-url').textContent")
            ctx = br.new_context(viewport={"width": 1280, "height": 800})
            mac = ctx.new_page(); perr = []; mac.on("pageerror", lambda e: perr.append(str(e)))
            mac.goto(url)
            mac.wait_for_function("document.querySelector('#rcConn').classList.contains('ok')", timeout=20000)
            board.wait_for_timeout(500)
            check("remote connects", "1 device" in B("document.querySelector('#rpStatus').textContent"))

            # the link dies silently: no close event on either side
            mac.evaluate("""window.__log = []; new MutationObserver(()=>window.__log.push([performance.now(), document.querySelector('#rcConn').className, document.querySelector('#rcConn').textContent]))
              .observe(document.querySelector('#rcConn'), {attributes:true, childList:true, subtree:true}); window.__t0 = performance.now();""")
            B("window.__freeze()")
            mac.wait_for_timeout(30000)
            log = mac.evaluate("window.__log.map(x=>[Math.round((x[0]-window.__t0)/100)/10, x[1], x[2]])")
            lost = [x for x in log if "ok" not in x[1]]
            check("remote notices the dead link within 20 s (it used to stay 'Connected' forever)", bool(lost) and lost[0][0] < 20, log)
            if lost: print(f"  noticed after {lost[0][0]}s: {lost[0][2]!r}")
            back = [x for x in log[log.index(lost[0])+1:] if "ok" in x[1]] if lost else []
            check("remote reconnects by itself", bool(back) and "ok" in mac.evaluate("document.querySelector('#rcConn').className"), log)
            if back: print(f"  connected again after {back[0][0]}s")
            board.wait_for_timeout(15000)   # the board drops the frozen connection
            st = B("document.querySelector('#rpStatus') ? document.querySelector('#rpStatus').textContent : ''")
            check("board drops the dead connection (shows 1 device, not 2)", "1 device" in st, st)

            # the reconnected remote really controls the board
            mac.locator('[data-ra="start"]').first.click(force=True); mac.wait_for_timeout(800)
            check("after reconnecting, the remote still runs the board", B("!!S && !$('#game').classList.contains('hidden')"))
            check("no page errors", not berr and not perr, (berr, perr))
            br.close()
    finally:
        ps.terminate(); web.shutdown()
    print(f"{len(ok)}/{len(ok)+len(bad)} passed"); sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main()
