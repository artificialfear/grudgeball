"""The outside PeerJS service goes down mid-game: a connected remote must keep working, and new remotes can join once it's back.
Run: python3 tests/service_outage_e2e.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from helper import serve, peer_server, no_fonts, no_sheet
bad = []
def check(n, c, i=None):
    print(("PASS " if c else "FAIL ") + n, "" if c else i)
    if not c: bad.append(n)
ps = peer_server(); web = serve(8782)
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel="chromium", args=["--autoplay-policy=no-user-gesture-required"])
        def page(w, h):
            p = br.new_context(viewport={"width": w, "height": h}).new_page(); no_fonts(p); no_sheet(p); return p
        b = page(1870, 841); b.goto("http://127.0.0.1:8782/index.html?peerhost=127.0.0.1&peerport=9000"); B = b.evaluate
        b.click("#splash", force=True); b.wait_for_timeout(500); b.click("#setupRemoteBtn", force=True)
        b.wait_for_function("/waiting/.test((document.querySelector('#rpStatus')||{}).textContent)", timeout=15000); url = B("document.querySelector('.rp-url').textContent")
        OK = "document.querySelector('#rcConn').classList.contains('ok')"
        r = page(820, 1180); r.goto(url); r.wait_for_function(OK, timeout=20000); B("$('#modalRoot').innerHTML=''")
        r.evaluate("window.__lost=0; new MutationObserver(()=>{ if(!%s) window.__lost++; }).observe(document.querySelector('#rcConn'),{attributes:true})" % OK)
        r.locator('[data-ra="start"]').first.click(force=True); b.wait_for_function("!!S")
        ps.kill(); ps.wait(); r.wait_for_timeout(12000)
        check("the remote never loses the board during a 12 s outage", r.evaluate("window.__lost") == 0 and B("RemoteHost.connected") == 1, (r.evaluate("window.__lost"), B("RemoteHost.connected")))
        i = B("S.boxes.findIndex(x=>x.kind==='q'&&!x.media)"); B("pickBox(%d)" % i)
        try: r.wait_for_selector('[data-ra="correct"]', timeout=3000); r.locator('[data-ra="correct"]').first.click(force=True); b.wait_for_function("S.phase==='attack'", timeout=3000); check("buttons on the remote still work during the outage", True)
        except Exception as e: check("buttons on the remote still work during the outage", False, str(e)[:80])
        ps = peer_server(); r2 = page(820, 1180); r2.goto(url)
        try: r2.wait_for_function(OK, timeout=40000); check("a second remote can join once the service is back", True)
        except Exception: check("a second remote can join once the service is back", False)
        br.close()
finally: ps.kill(); web.terminate()
print("\nFAILED", len(bad), bad); sys.exit(1 if bad else 0)
