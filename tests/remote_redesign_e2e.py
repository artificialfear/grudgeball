import os, subprocess, time, http.server, socketserver, threading, sys
from playwright.sync_api import sync_playwright
"""Remote redesign check: walks every phase on iPad landscape/portrait and phone,
checks the freshness banner, theme following, More panel. Screenshots go to SHOTS.
Run: PEERSRV=/path/to/peersrv python3 tests/remote_redesign_e2e.py"""
import tempfile
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SP=os.environ.get("SHOTS", tempfile.gettempdir())
PEERSRV=os.environ.get("PEERSRV","/tmp/peersrv")
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory=ROOT,**k)
    def log_message(s,*a): pass
# board-side spy: can drop outgoing state messages without closing anything
SPY = """(()=>{ window.__dropState=false; const O=window.RTCPeerConnection; if(!O) return;
  const td=new TextDecoder(); const txt=m=> typeof m==='string' ? m : (m instanceof ArrayBuffer ? td.decode(new Uint8Array(m)) : (ArrayBuffer.isView(m) ? td.decode(m) : ''));
  const wrap=d=>{ const snd=d.send.bind(d); d.send=(m)=>{ if(window.__dropState && txt(m).indexOf('"type":"state"')>=0){ window.__dropped=(window.__dropped||0)+1; return; } return snd(m); }; return d; };
  window.RTCPeerConnection=function(...a){ const pc=new O(...a); pc.addEventListener('datachannel',e=>wrap(e.channel)); const cd=pc.createDataChannel.bind(pc); pc.createDataChannel=(...b)=>wrap(cd(...b)); return pc; };
  window.RTCPeerConnection.prototype=O.prototype; })();"""
ps=subprocess.Popen(["node","server.js"],cwd=PEERSRV,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
socketserver.ThreadingTCPServer.allow_reuse_address=True
w=socketserver.ThreadingTCPServer(("127.0.0.1",0),Q); port=w.server_address[1]; threading.Thread(target=w.serve_forever,daemon=True).start(); time.sleep(1.5)
res=[]
def ok(n,c,i=""): res.append(c); print(("PASS " if c else "FAIL ")+n, "" if c else i)
try:
  with sync_playwright() as pw:
    br=pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    bd=br.new_page(viewport={"width":1600,"height":900}); bd.add_init_script(SPY); berr=[]; bd.on("pageerror",lambda e:berr.append(str(e)))
    bd.goto(f"http://127.0.0.1:{port}/index.html?peerhost=127.0.0.1&peerport=9000")
    bd.evaluate("localStorage.clear()"); bd.reload(); bd.wait_for_timeout(400); bd.click("#splash",force=True); bd.wait_for_timeout(300)
    bd.click("#setupRemoteBtn",force=True); bd.wait_for_function("/waiting/.test((document.querySelector('#rpStatus')||{}).textContent||'')",timeout=15000)
    url=bd.evaluate("document.querySelector('.rp-url').textContent")
    B=bd.evaluate
    views={"land":(1024,768),"port":(768,1024),"phone":(390,844)}
    pages={}
    for n,(wd,ht) in views.items():
        ctx=br.new_context(viewport={"width":wd,"height":ht}, has_touch=True, is_mobile=(n=="phone"))
        pg=ctx.new_page(); pe=[]; pg.on("pageerror",lambda e,pe=pe:pe.append(str(e))); pg.__errs=pe
        pg.goto(url); pg.wait_for_function("document.querySelector('#rcConn').classList.contains('ok')",timeout=20000); pages[n]=pg
    B("document.querySelectorAll('.modal').forEach(m=>m.remove())")
    def snap(tag):
        for n,pg in pages.items(): pg.wait_for_timeout(250); pg.screenshot(path=f"{SP}/rc_{tag}_{n}.png")
    pages["land"].wait_for_timeout(600); snap("setup")
    ok("remote follows board theme (winter default)", pages["land"].evaluate("document.body.classList.contains('winter')"))
    B("CFG.players=6; newGame(); CFG.anims=0; S.cfg.players=6; render(); RemoteHost.sync()"); pages["land"].wait_for_timeout(700); snap("pick")
    ok("pick shows N LEFT + Random", "LEFT" in pages["land"].inner_text("#rcCard") and pages["land"].locator('[data-ra="ui:random"]').count()==1)
    pages["land"].click('[data-ra="ui:random"]'); bd.wait_for_timeout(700)
    ok("🎲 Random box opens a box on the board", B("S.phase")!="pick", B("S.phase"))
    B("if(S.phase!=='question'){ S.phase='pick'; S.cur={}; pickBox(S.boxes.findIndex(b=>!b.opened&&b.kind==='q'&&!b.media)); }"); pages["land"].wait_for_timeout(700); snap("question")
    big=pages["land"].evaluate("document.querySelector('.rc-btns.big .rc-b').getBoundingClientRect().height")
    ok(f"Correct/Wrong are big (>=96px, got {big:.0f})", big>=96)
    low=pages["land"].evaluate("document.querySelector('.rc-act').getBoundingClientRect().bottom > innerHeight*0.6")
    ok("big buttons sit in the lower part of the screen", low)
    B("startTimer(5.4); RemoteHost.sync()"); pages["land"].wait_for_timeout(900)
    ok("timer turns orange at <=5 s", "warn" in pages["land"].evaluate("document.querySelector('.rc-tnum').className"))
    B("answerWrong()"); pages["land"].wait_for_timeout(700); snap("steal")
    ok("steal order shown", "Steal order" in pages["land"].inner_text("#rcCard"))
    B("stealGo()"); pages["land"].wait_for_timeout(500); snap("stealing")
    B("stealCorrect()"); pages["land"].wait_for_timeout(500); snap("reveal")
    B("revealDone(); S.phase='pick'; S.cur={}; pickBox(S.boxes.findIndex(b=>!b.opened&&b.kind==='q'&&!b.media)); answerCorrect()"); pages["land"].wait_for_timeout(700); snap("attack")
    ok("attack targets big", pages["land"].evaluate("document.querySelector('.rc-targets.big .rc-target').getBoundingClientRect().height")>=90)
    ok("team panel no longer duplicates attack targets", pages["land"].locator("#rcTeams .rc-team.target").count()==0)
    B("doAttackTarget(validTargets(S.cur.attacker)[0])"); pages["land"].wait_for_timeout(700); snap("shoot")
    ok("team panel shows shooter numbers", "shooter" in pages["land"].inner_text("#rcTeams"))
    B("S.teams[2].hearts=0; S.teams[2].status='sd'; render(); RemoteHost.sync()"); pages["land"].wait_for_timeout(500); snap("shoot_sd")
    # bottom bar + menu
    ok("bottom bar is Undo / Final round / More", pages["land"].locator("#rcBottom .rc-mini").count()==3)
    pages["land"].click('[data-ra="ui:more"]'); pages["land"].wait_for_timeout(300); snap_tag="menu"; pages["land"].screenshot(path=f"{SP}/rc_menu_land.png")
    ok("End game is in the menu, not the bar", pages["land"].locator('#rcCard [data-ra="ui:end"]').count()==1 and pages["land"].locator('#rcBottom [data-ra="ui:end"]').count()==0)
    pages["land"].click('#rcCard [data-ra="ui:end"]'); pages["land"].wait_for_timeout(300)
    ok("End game asks to confirm", "END THE GAME NOW" in pages["land"].inner_text("#rcCard"))
    pages["land"].click('#rcCard [data-ra="ui:close"]'); pages["land"].wait_for_timeout(200)
    # freshness: drop state messages in transit, change something on the board
    ok("fresh indicator says live", "live" in pages["land"].inner_text("#rcFresh"))
    B("window.__dropState=true; S.teams[0].hearts=3; render(); RemoteHost.sync()")
    t0=time.time(); shown=False
    while time.time()-t0<15:
        if pages["land"].evaluate("document.querySelector('#rcStale').classList.contains('show')"): shown=True; break
        pages["land"].wait_for_timeout(300)
    print("  state messages dropped in transit:", B("window.__dropped||0"))
    ok(f"remote notices it missed an update ({time.time()-t0:.1f}s)", shown, pages["land"].inner_text("#rcFresh"))
    pages["land"].screenshot(path=f"{SP}/rc_stale_land.png")
    B("window.__dropState=false")
    try:
        pages["land"].wait_for_function("!document.querySelector('#rcStale').classList.contains('show') && /3/.test(document.querySelector('#rcTeams .rc-hearts').textContent)", timeout=20000); fixed=True
    except Exception: fixed=False
    ok("…and repairs itself (gets the missed update)", fixed, pages["land"].inner_text("#rcTeams")[:80])
    # theme switch on the board flips the remote
    B("applyTheme('classic')"); pages["land"].wait_for_timeout(800)
    ok("board switches to classic -> remote follows", not pages["land"].evaluate("document.body.classList.contains('winter')"))
    snap("classic")
    B("applyTheme('winter')")
    errs=berr+[e for pg in pages.values() for e in pg.__errs]
    ok("no page errors", not errs, errs)
    br.close()
finally: ps.terminate(); w.shutdown()
print(f"{sum(res)}/{len(res)} passed")
