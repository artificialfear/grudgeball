/* ============================================================
   REMOTE CONTROL — run the game from an iPad or a computer.
   - The BOARD (this page, normal URL) is the host. It owns the game, keeps working by touch,
     sends its state to every connected controller, and runs the actions they send
     (each action is checked against the current phase first, exactly like a button tap).
   - A CONTROLLER is this same page opened with ?remote=CODE&key=KEY. It shows the private answer,
     every host button, the timer and the teams, and works by touch or keyboard.
   - PeerJS connects the two (directly over the Wi-Fi when possible, through a relay if not).
   - KEY (privacy audit 12/13/2026, Mat): the room code alone is no longer enough. The board makes a secret key (saved
     with the code, new with "New code") that only travels in the QR / link. A device that connects with just the code
     (a student who saw it on the board) is refused before it gets any answer or button. Same idea as Raven Trivia's host remote.
============================================================ */
const REMOTE_PREFIX = "grudgeball-v1-";
const REMOTE_ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ";   // no I or O (they look like 1 and 0)
function remotePeerOpts(){
  const q = new URLSearchParams(location.search), o = {debug:0};
  // test hook: point both sides at a local PeerJS server
  if(q.get("peerhost")){ o.host = q.get("peerhost"); o.port = +(q.get("peerport")||9000); o.path = q.get("peerpath")||"/"; o.secure = q.get("peersecure")==="1"; o.config = {iceServers:[]}; }
  return o;
}
function remoteExtraParams(){
  const q = new URLSearchParams(location.search);
  return ["peerhost","peerport","peerpath","peersecure"].filter(k=>q.get(k)).map(k=>`&${k}=${encodeURIComponent(q.get(k))}`).join("");
}

(function injectRemoteCSS(){
  const css = `
  /* ---- board: pairing panel ---- */
  .remotecard{max-width:min(860px,94vw)}
  .rp-grid{display:grid;grid-template-columns:auto minmax(0,1fr);gap:22px;align-items:center;margin:8px 0 16px}
  .rp-qr{background:#fff;padding:10px;border-radius:12px;width:min(300px,36vw);aspect-ratio:1}
  .rp-qr svg{width:100%;height:100%;display:block}
  .rp-step{color:var(--dim);font-size:15px;margin:10px 0 6px}
  .rp-url{font-family:"Atkinson Hyperlegible",Verdana,sans-serif;font-weight:700;font-size:16px;background:rgba(0,0,0,0.67);border:2px solid var(--line);border-radius:8px;padding:8px 10px;word-break:break-all;user-select:text;-webkit-user-select:text}
  .rp-code{font-family:"Press Start 2P";font-size:44px;letter-spacing:10px;color:var(--gold);text-shadow:4px 4px 0 #000}
  .rp-status{margin-top:14px;font-weight:700;font-size:17px;padding:8px 12px;border-radius:8px;background:rgba(0,0,0,0.4);border-left:5px solid var(--dim)}
  .rp-status.ok{border-color:var(--good)} .rp-status.err{border-color:var(--red)} .rp-status.wait{border-color:var(--gold)}
  #remoteBtn.on{background:#0b5d2a;border-color:#3dff7a}
  .rboard-note{font-size:14px;color:var(--dim);margin-top:6px}
  /* ---- controller ---- */
  #remote{position:fixed;top:0;right:0;bottom:0;left:0;overflow-y:auto;-webkit-overflow-scrolling:touch;background:radial-gradient(ellipse at 50% 0%,#3a0d16,var(--bg) 60%);color:#fff;
    display:flex;flex-direction:column;font-family:"Pixelify Sans",system-ui,sans-serif;touch-action:manipulation;user-select:none;-webkit-user-select:none}
  #remote.hidden{display:none}
  .rc-top{display:flex;align-items:center;gap:10px;padding:10px 14px;background:rgba(0,0,0,0.67);border-bottom:2px solid var(--line);position:sticky;top:0;z-index:5}
  .rc-title{font-family:"Press Start 2P";font-size:15px;text-shadow:2px 2px 0 #b00000;white-space:nowrap}
  .rc-title span{color:var(--gold)}
  .rc-conn{flex:1;min-width:0;font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .rc-conn .dot{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:6px;background:#888;vertical-align:middle}
  .rc-conn.ok .dot{background:#3dff7a;box-shadow:0 0 8px #3dff7a} .rc-conn.wait .dot{background:#ffd400;animation:pulse 1s infinite} .rc-conn.err .dot{background:#ff3b3b}
  .rc-banner{display:none;margin:10px 14px 0;padding:10px 14px;border-radius:10px;background:#5a3b00;border:2px solid var(--gold);font-weight:700;font-size:16px}
  .rc-banner.show{display:block}
  .rc-body{flex:1;display:grid;grid-template-columns:minmax(0,1fr);gap:14px;padding:12px 14px;align-content:start}
  @media (min-width:900px){ .rc-body{grid-template-columns:minmax(0,1.45fr) minmax(300px,1fr);align-items:stretch;align-content:stretch} }
  .rc-turn{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:17px;margin-bottom:10px}
  .rc-chip{display:inline-block;padding:4px 10px;border-radius:8px;color:#fff;font-family:"Press Start 2P";font-size:12px;text-shadow:2px 2px 0 #000;vertical-align:middle}
  .rc-pill{display:inline-block;padding:4px 8px;border-radius:6px;font-family:"Press Start 2P";font-size:10px;background:var(--gold);color:#000;vertical-align:middle}
  .rc-pill.final{background:#fff}
  .rc-next{margin-left:auto;color:var(--dim);font-size:15px}
  .rc-timer{display:flex;align-items:center;gap:10px;margin:0 0 10px}
  .rc-tnum{font-family:"Press Start 2P";font-size:26px;min-width:84px;text-align:center;padding:8px 6px;border-radius:10px;background:rgba(0,0,0,0.67);border:3px solid var(--gold)}
  .rc-tnum.low{color:var(--red);border-color:var(--red);animation:pulse .5s infinite} .rc-tnum.wait{font-size:22px}
  .rc-tbar{flex:1;height:12px;border-radius:6px;background:rgba(255,255,255,0.1);overflow:hidden} .rc-tbar i{display:block;height:100%;background:var(--gold);border-radius:6px}
  .rc-card{background:rgba(20,10,28,0.8);border:3px solid var(--line);border-radius:14px;padding:14px;position:relative}
  .rc-h{font-family:"Press Start 2P";font-size:14px;line-height:1.5;margin:0 0 10px;color:var(--gold)}
  .rc-q{background:#fff;color:#1a1020;border:5px solid var(--gold);border-radius:8px;padding:12px 14px;font-family:"Atkinson Hyperlegible",Verdana,sans-serif;font-weight:700;font-size:22px;line-height:1.25}
  .rc-q .tag{display:block;font-family:"Press Start 2P";font-size:10px;color:#8a5a00;margin-bottom:6px}
  .rc-staff{margin-top:8px;overflow-x:auto} .rc-staff .staffbox{--sh:110px;margin:0}
  .rc-ans{margin-top:10px;background:#123d1f;border:3px solid var(--good);border-radius:10px;padding:10px 14px;font-family:"Atkinson Hyperlegible",Verdana,sans-serif;font-weight:700;font-size:21px;line-height:1.25}
  .rc-ans small{display:block;font-family:"Press Start 2P";font-size:9px;color:#9fe3b4;margin-bottom:6px;line-height:1.5}
  .rc-msg{font-size:18px;margin:10px 0;line-height:1.35} .rc-msg b{color:var(--gold)}
  .rc-btns{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:12px}
  .rc-b{min-height:64px;border-radius:12px;border:3px solid rgba(255,255,255,0.2);background:#2a1b33;color:#fff;font-family:"Press Start 2P";font-size:14px;line-height:1.35;padding:8px;cursor:pointer;box-shadow:0 5px 0 rgba(0,0,0,0.53)}
  .rc-b:active{transform:translateY(3px);box-shadow:0 2px 0 rgba(0,0,0,0.53)}
  .rc-b.good{background:#147a35;border-color:#3dff7a} .rc-b.bad{background:#8d1717;border-color:#ff6b6b} .rc-b.gold{background:#7a5a00;border-color:var(--gold)}
  .rc-b.blue{background:#1d4fb8;border-color:#7fb0ff} .rc-b.ghost{background:rgba(0,0,0,0.4);min-height:50px;font-size:11px}
  .rc-b[disabled]{opacity:.35;pointer-events:none}
  .rc-b .k{display:block;font-family:"Pixelify Sans";font-size:12px;opacity:.65;margin-top:4px}
  .rc-sec{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
  .rc-boxes{display:grid;grid-template-columns:repeat(auto-fill,minmax(54px,1fr));gap:7px}
  .rc-box{aspect-ratio:1;border-radius:9px;border:2px solid rgba(255,212,0,0.53);background:#7a4b00;color:#fff;font-family:"Press Start 2P";font-size:13px;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 0 rgba(0,0,0,0.53)}
  .rc-box.opened{background:rgba(0,0,0,0.33);border-color:rgba(255,255,255,0.13);cursor:default;box-shadow:none} .rc-box img{width:70%;height:70%;object-fit:contain;opacity:.6}
  .rc-targets{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-top:10px}
  .rc-target{min-height:70px;border-radius:12px;border:3px solid #fff;color:#fff;font-family:"Press Start 2P";font-size:13px;text-shadow:2px 2px 0 #000;cursor:pointer;line-height:1.5;box-shadow:0 5px 0 rgba(0,0,0,0.53)}
  .rc-target small{display:block;font-family:"Pixelify Sans";font-size:13px}
  .rc-target.gang{outline:4px solid #ff9d00;outline-offset:2px}
  .rc-teamshead{display:flex;align-items:center;justify-content:space-between;font-family:"Press Start 2P";font-size:12px;color:var(--gold);margin-bottom:8px}
  .rc-mini{background:rgba(0,0,0,0.53);border:2px solid var(--line);border-radius:8px;color:#fff;padding:8px 10px;font-family:"Pixelify Sans";font-size:15px;font-weight:700;cursor:pointer}
  .rc-mini.on{background:#7a5a00;border-color:var(--gold)}
  .rc-team{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 10px;align-items:center;background:rgba(0,0,0,0.47);border:3px solid rgba(255,255,255,0.1);border-radius:12px;padding:9px 10px;margin-bottom:8px}
  .rc-team.cur{border-color:var(--gold);box-shadow:0 0 14px rgba(255,212,0,0.4)} .rc-team.out{opacity:.45}
  .rc-team.target{border-color:#ff3b3b;cursor:pointer;animation:pulse 1.2s infinite} .rc-team.gang{border-color:#ff9d00}
  .rc-tn{font-family:"Press Start 2P";font-size:12px;padding:5px 8px;border-radius:7px;text-shadow:2px 2px 0 #000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .rc-hearts{font-family:"Press Start 2P";font-size:18px;color:#fff;text-align:right;white-space:nowrap} .rc-hearts img{width:18px;height:18px;vertical-align:-2px;margin-right:4px}
  .rc-tfx{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:13px}
  .rc-badge{padding:3px 7px;border-radius:6px;background:rgba(255,255,255,0.12);font-weight:700} .rc-badge.sd{background:#8d1717} .rc-badge.hit{background:#5a2a00}
  .rc-inv{display:flex;gap:6px;margin-left:auto}
  .rc-item{width:46px;height:46px;border-radius:10px;border:2px solid rgba(255,255,255,0.2);background:rgba(0,0,0,0.53);padding:4px;cursor:pointer}
  .rc-item img{width:100%;height:100%;object-fit:contain} .rc-item.ready{border-color:var(--gold);box-shadow:0 0 10px rgba(255,212,0,0.67)} .rc-item:not(.ready){opacity:.55}
  .rc-adj{display:flex;gap:6px} .rc-adj button{width:44px;height:40px;border-radius:9px;border:2px solid rgba(255,255,255,0.27);background:#2a1b33;color:#fff;font-size:22px;font-weight:700;cursor:pointer}
  .rc-bottom{display:flex;flex-wrap:wrap;gap:8px;padding:10px 14px 16px;border-top:2px solid var(--line);background:rgba(0,0,0,0.67);position:sticky;bottom:0;z-index:5}
  .rc-bottom .rc-mini{flex:1 1 auto;min-height:48px}
  .rc-panel{position:absolute;top:0;right:0;bottom:0;left:0;background:rgba(13,6,18,0.95);border-radius:12px;padding:16px;z-index:3;overflow-y:auto}
  .rc-keys{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:16px} .rc-keys kbd{font-family:"Press Start 2P";font-size:11px;background:#fff;color:#000;border-radius:5px;padding:4px 6px;text-align:center}
  .rc-toasts{position:fixed;right:12px;top:58px;display:flex;flex-direction:column;gap:6px;align-items:flex-end;z-index:20;pointer-events:none;max-width:min(70vw,420px)}
  .rc-toast{background:rgba(0,0,0,0.9);border:2px solid var(--gold);border-radius:10px;padding:6px 12px;font-weight:700;font-size:14px;text-align:right;animation:rcToast 2.2s forwards}
  .rc-toast.green{border-color:#3dff7a} .rc-toast.red{border-color:#ff3b3b} .rc-toast.cyan{border-color:#3ad7ff}
  @keyframes rcToast{0%{opacity:0;transform:translateY(10px)}8%{opacity:1;transform:none}85%{opacity:1}100%{opacity:0}}
  .rc-wait{text-align:center;padding:40px 10px;font-size:20px;line-height:1.5}
  .rc-help{color:var(--dim);font-size:14px;margin-top:10px}
  /* ---- 12/14/2026 redesign: big thumb buttons low on the screen, freshness, menu, theme, compact portrait ---- */
  .rc-main{display:flex;flex-direction:column;min-height:0}
  .rc-card{flex:1;display:flex;flex-direction:column}
  .rc-act{margin-top:auto;padding-top:14px}
  .rc-btns.big{grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px}
  .rc-btns.big .rc-b{min-height:clamp(96px,17vh,190px);font-size:clamp(17px,2.3vw,25px);border-width:4px;border-radius:18px}
  .rc-btns.big .rc-b .k{font-size:14px}
  .rc-targets.big{grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px}
  .rc-targets.big .rc-target{min-height:clamp(90px,15vh,170px);font-size:clamp(14px,1.9vw,19px);border-width:4px;border-radius:18px}
  .rc-targets.big .rc-target small{font-size:16px;margin-top:6px}
  .rc-boxes{grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:9px}
  .rc-box{font-size:15px}
  .rc-box.opened{opacity:.35}
  .rc-pickbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}
  .rc-left{font-family:"Press Start 2P";font-size:13px;color:var(--gold)}
  .rc-pickbar .rc-b{min-height:56px;margin-left:auto;font-size:13px;padding:8px 14px}
  .rc-tnum{font-size:32px;min-width:100px}
  .rc-tnum.warn{color:#ff9d00;border-color:#ff9d00}
  .rc-tnum.out{color:#fff;background:#b3121b;border-color:#ff3b3b;animation:pulse .6s infinite}
  .rc-tbar{height:16px;border-radius:8px}
  .rc-fresh{font-size:13px;color:#3dff7a;font-weight:700;white-space:nowrap}
  .rc-fresh.stale{color:#ff9d00} .rc-fresh.dead{color:#ff3b3b}
  .rc-stale{display:none;margin:10px 14px 0;padding:14px 16px;border-radius:12px;background:#7a1010;border:3px solid #ff3b3b;font-weight:700;font-size:18px;cursor:pointer;animation:pulse 1.4s infinite}
  .rc-stale.show{display:block}
  .rc-order{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0 8px;font-size:14px;color:var(--dim)}
  .rc-order .rc-chip.done{opacity:.35;text-decoration:line-through} .rc-order .rc-chip.now{outline:3px solid #fff;outline-offset:2px}
  .rc-menu{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-top:6px}
  .rc-menu .rc-b{min-height:70px;font-size:14px}
  .rc-bottom{flex-wrap:nowrap}
  .rc-bottom .rc-mini{flex:1 1 0;min-height:58px;font-size:18px}
  .rc-team.sdcard{border-color:#ff3b3b;background:rgba(120,10,16,0.45)}
  .rc-badge.next{background:rgba(255,255,255,0.22)} .rc-badge.shoot{background:#5a3b00}
  /* portrait iPad / phone: a compact strip of teams above the action card, so the big buttons stay on screen */
  @media (max-width:899px){
    .rc-side{order:-1}
    #rcTeams{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;-webkit-overflow-scrolling:touch}
    #rcTeams .rc-team{flex:0 0 auto;min-width:150px;max-width:240px;margin:0;padding:7px 8px}
    #rcTeams .rc-tfx{font-size:12px} #rcTeams .rc-hearts{font-size:15px} #rcTeams .rc-item{width:38px;height:38px}
    .rc-teamshead{margin-bottom:6px}
    .rc-card{min-height:58vh}
  }
  /* phones: the two big buttons side by side so neither hides under the bottom bar */
  @media (max-width:560px){
    .rc-card{min-height:0}
    .rc-btns.big{grid-template-columns:1fr 1fr;gap:10px}
    .rc-btns.big .rc-b{min-height:96px;font-size:16px;padding:6px}
    .rc-targets.big{grid-template-columns:1fr 1fr;gap:10px}
    .rc-targets.big .rc-target{min-height:86px;font-size:13px}
    .rc-bottom .rc-mini{font-size:15px;min-height:52px;padding:6px}
    .rc-fresh{font-size:12px}
  }
  /* winter theme (follows the board) */
  body.winter #remote{background:radial-gradient(ellipse at 50% 0%,#12345a,var(--bg) 60%)}
  body.winter .rc-card{background:rgba(11,24,48,0.85)}
  body.winter .rc-b:not(.good):not(.bad):not(.blue):not(.gold):not(.ghost){background:#13294b} body.winter .rc-b.gold{background:#1d5a8a}
  body.winter .rc-box{background:#1d5a8a;border-color:rgba(159,231,255,0.6)}
  body.winter .rc-title{text-shadow:2px 2px 0 #1f6fb8}
  body.winter .rc-mini.on{background:#1d5a8a}
  body.winter .rc-adj button{background:#13294b}
  body.winter .rc-panel{background:rgba(5,13,28,0.96)}
  body.winter .rc-q .tag{color:#1d5a8a}
  body.winter .rc-team.cur{box-shadow:0 0 14px rgba(159,231,255,0.45)}
  body.winter .rc-banner{background:#0e2f52}
  /* touch screens (iPad): no keyboard hints */
  @media (hover:none) and (pointer:coarse){ .rc-b .k, .kbdonly, .rc-bottom [data-ra="ui:keys"], .rc-menu [data-ra="ui:keys"]{display:none} }
  @media (max-width:520px){ .rc-title{font-size:11px} .rc-b{font-size:12px;min-height:58px} .rc-q{font-size:19px} .rc-ans{font-size:18px} }
  `;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
})();

/* ============================================================
   BOARD SIDE
============================================================ */
const RemoteHost = (function(){
  let peer = null, conns = [], status = "off", errMsg = "", queued = false, lastTick = 0, idRetries = 0, restartT = null, watchT = null, ver = 0;   // ver: counts state updates, so a remote can tell it missed one
  // Heartbeat (12/14/2026): a remote pings every few seconds; a connection that has pinged before and then goes
  // silent for DEAD_MS is treated as dead and dropped (WebRTC can die without a 'close' event).
  const DEAD_MS = 20000;
  let code = store.get("gb_remote_code", null), key = store.get("gb_remote_key", null);
  const newCode = () => Array.from({length:4}, ()=>REMOTE_ALPHA[Math.floor(Math.random()*REMOTE_ALPHA.length)]).join("");
  const KEY_ALPHA = REMOTE_ALPHA + "23456789";
  const newKey = () => {
    const b = new Uint8Array(10);
    try{ crypto.getRandomValues(b); }catch(e){ for(let i=0;i<b.length;i++) b[i] = Math.floor(Math.random()*256); }
    return Array.from(b, v=>KEY_ALPHA[v % KEY_ALPHA.length]).join("");
  };
  const url = () => location.origin + location.pathname + "?remote=" + code + "&key=" + key + remoteExtraParams();
  const onScreen = id => !$(id).classList.contains("hidden");

  function start(){
    if(typeof Peer==="undefined"){ status = "err"; errMsg = "The remote-control library didn't load."; update(); return; }
    if(peer && !peer.destroyed) return;
    if(!code){ code = newCode(); store.set("gb_remote_code", code); }
    if(!key){ key = newKey(); store.set("gb_remote_key", key); }   // boards set up before 12/13/2026 get one now
    store.set("gb_remote_on", true);
    status = "wait"; errMsg = ""; update();
    if(!watchT) watchT = setInterval(watch, 5000);
    let p;
    try{ p = peer = new Peer(REMOTE_PREFIX + code, remotePeerOpts()); }catch(e){ status = "err"; errMsg = "Couldn't start: " + e.message; update(); return; }
    p.on("open", ()=>{ if(p!==peer) return; status = "ready"; idRetries = 0; update(); });
    p.on("connection", c=>{
      // nothing is sent and no action is taken until the device proves it has the key (the hello)
      c.on("data", d=>{
        c.__seen = performance.now();
        if(conns.indexOf(c) < 0){
          if(d && d.type==="hello" && typeof d.key==="string" && d.key===key){
            conns.push(c); toast("📱 Remote connected", "cyan"); send(c, snapshot()); update();
          } else {
            send(c, {type:"denied", msg:"This remote link is out of date. On the board, tap 📱 and scan the code again."});
            setTimeout(()=>{ try{ c.close(); }catch(e){} }, 300);
          }
          return;
        }
        if(d && d.type==="ping"){ c.__pings = true; send(c, {type:"pong", v:ver}); return; }
        try{ handle(d); }catch(e){ console.error(e); }
      });
      c.on("close", ()=>{ conns = conns.filter(x=>x!==c); update(); });
      c.on("error", e=>{ console.warn("Remote connection error", e && (e.type || e.message || e)); });
    });
    p.on("disconnected", ()=>{ if(p!==peer) return; status = "wait"; update(); setTimeout(()=>{ try{ if(p===peer && !p.destroyed && p.disconnected) p.reconnect(); }catch(e){} }, 2000); });
    p.on("error", e=>{
      if(p!==peer) return;
      // The connection service is only needed to ADD a remote. If it drops while a remote is connected, leave that
      // connection alone (it talks straight to the board); watch() keeps redialing the service every 5 s.
      if(conns.some(c=>c.open) && ["unavailable-id","network","server-error","socket-error","socket-closed"].includes(e.type)){ status = "wait"; update(); return; }
      if(e.type==="unavailable-id"){
        // usually our own previous session still registered for a few seconds after a reload: retry, then pick a new code
        idRetries++;
        if(idRetries<=4){ status = "wait"; errMsg = ""; update(); restart(3000); }
        else { code = newCode(); key = newKey(); store.set("gb_remote_code", code); store.set("gb_remote_key", key); idRetries = 0; restart(200); }
        return;
      }
      if(["network","server-error","socket-error","socket-closed","browser-incompatible","ssl-unavailable"].includes(e.type)){
        status = "err"; errMsg = e.type==="browser-incompatible" ? "This browser can't do remote control." : "Can't reach the connection service — the network may be blocking it. Retrying…";
        update(); restart(6000); return;
      }
      // peer-level problems with one controller (e.g. it left) don't stop the board
    });
  }
  // every 5 s: drop remotes that went silent, and make sure the board is still reachable by new connections
  function watch(){
    if(!store.get("gb_remote_on", false)) return;
    const now = performance.now(), before = conns.length;
    conns = conns.filter(c=>{ const dead = c.__pings && now - (c.__seen||0) > DEAD_MS; if(dead){ try{ c.close(); }catch(e){} } return !dead; });
    if(conns.length !== before) update();
    if(!peer || peer.destroyed){ if(!restartT) restart(500); }
    else if(peer.disconnected){ try{ peer.reconnect(); }catch(e){ if(!restartT) restart(3000); } }
  }
  function restart(ms){
    if(restartT) clearTimeout(restartT);
    restartT = setTimeout(()=>{ restartT = null; if(!store.get("gb_remote_on", false)) return; teardown(); start(); }, ms);
  }
  function teardown(){ conns.forEach(c=>{ try{ c.close(); }catch(e){} }); conns = []; if(peer){ const p = peer; peer = null; try{ p.destroy(); }catch(e){} } }
  function stop(){ store.set("gb_remote_on", false); if(restartT){ clearTimeout(restartT); restartT = null; } if(watchT){ clearInterval(watchT); watchT = null; } teardown(); status = "off"; update(); }
  function changeCode(){ code = newCode(); key = newKey(); store.set("gb_remote_code", code); store.set("gb_remote_key", key); teardown(); start(); }

  /* ---- what the controllers get ---- */
  function timerInfo(){ return {left:timerState.left||0, total:timerState.total||0, running:!!timerState.running}; }
  function snapshot(){
    const scr = onScreen("#game") ? "game" : onScreen("#endscreen") ? "end" : "setup";
    const saved = store.get(gameKey(), null);
    const audioOK = !document.getElementById("splash") && !!(actx ? actx.state!=="suspended" : true);
    return { type:"state", screen:scr, S:slimState(), undo:UNDO.length, listening, sound:soundOn, audioOK,
      resume: scr==="setup" && !!(saved && saved.S && !saved.S.over), set:CFG.set, teamsCfg:CFG.teams,
      profiles:Object.keys(PROFILES.list), profile:PROFILES.active,
      endTitle: scr==="end" ? (($("#endscreen h1")||{}).innerHTML||"") : "", timer:timerInfo(),
      v: ver, theme: document.body.classList.contains("winter") ? "winter" : "classic" };
  }
  // The remote doesn't need the question log or the hidden questions in the other boxes. Sending the whole game
  // made the message grow every question until it passed PeerJS's 16,300-byte JSON limit (~30 min into a game),
  // after which every update was silently dropped and the remote froze (12/14/2026).
  const MAX_MSG = 15500;
  function slimState(){
    if(!S) return null;
    const cb = S.cur ? S.cur.box : null;
    const slim = Object.assign({}, S, {
      log: undefined,
      boxes: (S.boxes||[]).map((b,i)=> i===cb ? b : {kind:b.kind, opened:b.opened, item:b.item, media: b.media ? {type:b.media.type, staff: b.media.staff ? true : undefined} : null})
    });
    return slim;
  }
  function send(c, msg){
    try{
      if(!c.open) return;
      if(msg && msg.type==="state"){
        let n = new TextEncoder().encode(JSON.stringify(msg)).length;
        if(n >= MAX_MSG && msg.S && msg.S.boxes){   // last resort: drop the current box's music data (the answer text still goes)
          const cb = msg.S.cur ? msg.S.cur.box : null;
          msg = Object.assign({}, msg, {S: Object.assign({}, msg.S, {boxes: msg.S.boxes.map((b,i)=> i===cb && b.media ? Object.assign({}, b, {media:{type:b.media.type}}) : b)})});
          n = new TextEncoder().encode(JSON.stringify(msg)).length;
          console.warn("Remote: state message was large; sent without the current music example", n);
        }
      }
      c.send(msg);
    }catch(e){ console.warn("Remote send failed", e); }
  }
  function broadcast(msg){ conns.forEach(c=>send(c, msg)); }
  function sync(){ if(!conns.length || queued) return; queued = true; setTimeout(()=>{ queued = false; ver++; broadcast(snapshot()); }, 0); }
  function tick(){
    if(!conns.length) return;
    const now = performance.now(); if(now - lastTick < 240 && timerState.running) return; lastTick = now;
    broadcast({type:"tick", timer:timerInfo(), listening});
  }
  function toastFwd(msg, cls){ if(conns.length) broadcast({type:"toast", msg, cls}); }

  /* ---- actions from a controller: checked against the current phase, like a button tap ---- */
  function handle(d){
    if(!d || typeof d!=="object") return;
    if(d.type==="hello"){ sync(); return; }
    if(d.type!=="act") return;
    const a = d.a, x = d.x;
    const inGame = onScreen("#game") && S && !S.over;
    const P = inGame ? S.phase : null, cur = S ? S.cur : {};
    const click = id => { const b = $(id); if(b && !b.disabled) b.click(); };
    // a tap on the board's splash may still be needed for sound; everything else works without it
    switch(a){
      case "start":     if(onScreen("#setup")) click("#startBtn"); break;
      case "resume":    if(onScreen("#setup")) click("#resumeBtn"); break;
      case "endBack": case "endAgain": case "endSetup": if(onScreen("#endscreen")) click("#"+a); break;
      case "pick":      if(P==="pick" && S.boxes[x] && !S.boxes[x].opened) pickBox(x); break;
      case "correct":   if(P==="question") answerCorrect(); else if(P==="steal" && cur.stealing) stealCorrect(); break;
      case "wrong":     if(P==="question") answerWrong(); else if(P==="steal" && cur.stealing) stealWrong(); break;
      case "stealgo":   if(P==="steal" && !cur.stealing) stealGo(); break;
      case "stealpass": if(P==="steal" && !cur.stealing) stealPass(); break;
      case "next":      if(P==="reveal") revealDone(); else if(P==="item" && !cur.overflow) itemContinue(); break;
      case "discard":   if(P==="item" && cur.overflow && (x==="new" || T(S.turnTeam).inv[+x]!=null)) discardItem(String(x)); break;
      case "made":      if(P==="shoot" && !cur.pending) shotMade(); break;
      case "miss":      if(P==="shoot" && !cur.pending) shotMiss(); break;
      case "madeheal":  if(P==="shoot" && cur.pending) madeHeal(); break;
      case "target":
        if(P==="attack" && validTargets(cur.attacker).includes(x)) doAttackTarget(x);
        else if(P==="shoot" && cur.pending && !cur.heartsOnly && T(cur.shooter).status==="alive" && validTargets(cur.shooter).includes(x)) madeAttack(x);
        break;
      case "use": {
        if(!inGame || !Array.isArray(x)) break;
        const [ti, k, tg] = x;
        if(ti!==S.turnTeam || !canUseItems(ti) || !T(ti).inv.includes(k) || itemBlockReason(ti, k)) break;
        if(k==="fermata"){ if(tg!=null && tg!==ti && S.teams[tg] && T(tg).status!=="out") applyFermata(ti, tg); }
        else useItem(ti, k);
        break; }
      case "undo":      if(onScreen("#game") && S) undo(); break;
      case "adjust":    if(inGame && Array.isArray(x) && S.teams[x[0]] && (x[1]===1 || x[1]===-1)) adjust(x[0], x[1]); break;
      case "timer":     if(P==="question" || P==="steal") restartTimer(); break;
      case "play":      if(["question","steal","reveal"].includes(P)) playListen(); break;
      case "peek":      if((P==="question" || P==="steal") && !cur.answerShown) showAnswer(); break;
      case "reshuffle": if(P==="pick" && S.boxes.every(b=>b.opened)) reshuffle(); break;
      case "skip":      if(inGame){ stopListening(); skipTurn(); } break;
      case "final":     if(inGame && [-1,0,1].includes(x) && (x===-1) === !!S.final) setFinal(x); break;
      case "endgame":   if(inGame) finishGame(); break;
      case "profile":   if(onScreen("#setup") && typeof x==="string") switchProfile(x); break;
      case "sound":     soundOn = !!x; store.set("gb_sound", soundOn); if(onScreen("#game") && S) render(); break;
    }
    sync();
  }

  /* ---- the pairing panel on the board ---- */
  function statusText(){
    if(status==="off") return ["", "Remote is off."];
    if(status==="err") return ["err", "⚠ " + errMsg];
    if(status==="wait" && !conns.length) return ["wait", "Connecting to the connection service…"];
    return conns.length ? ["ok", `✅ ${conns.length} device${conns.length>1?"s":""} connected — you can close this.`] : ["wait", "Ready — waiting for your iPad or computer…"];
  }
  function qrSVG(text){
    try{ const q = qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({cellSize:4, margin:2, scalable:true}); }
    catch(e){ return ""; }
  }
  function openPanel(){ start(); renderPanel(); }
  function renderPanel(){
    const [cls, txt] = statusText();
    modal(`<div class="card remotecard"><h2>📱 REMOTE CONTROL</h2>
      <p style="margin-top:0">Run the game from an iPad or computer on the same Wi-Fi. You'll see the answers privately; the board still works by touch.</p>
      <div class="rp-grid"><div class="rp-qr">${qrSVG(url())}</div><div style="min-width:0">
        <div class="rp-step">📷 iPad: point the camera at the code and tap the link.</div>
        <div class="rp-step">💻 Computer: open this link</div><div class="rp-url">${esc(url())}</div>
        <div class="rp-step">Room code</div><div class="rp-code">${esc(code||"")}</div>
        <div class="rp-status ${cls}" id="rpStatus">${esc(txt)}</div></div></div>
      <div class="row"><button class="btn ghost" data-m="close">Close</button>
        <button class="btn" data-m="keep" id="rpNew">New code</button>
        <button class="btn bad" data-m="keep" id="rpStop">Turn off remote</button></div>
      <div class="rboard-note">The remote stays on (even after a refresh) until you turn it off. Only the QR code / link works (it has a secret key); the room code alone can't connect. Use "New code" if a student photographs the QR code.</div></div>`);
    $("#rpNew").onclick = ()=>{ changeCode(); renderPanel(); };
    $("#rpStop").onclick = ()=>{ stop(); $("#modalRoot").innerHTML = ""; toast("Remote control turned off"); };
  }
  function update(){
    const b = $("#remoteBtn");
    if(b){ b.classList.toggle("on", conns.length>0); b.textContent = conns.length ? `📱 ${conns.length}` : "📱"; }
    const sb = $("#setupRemoteBtn"); if(sb) sb.textContent = conns.length ? `📱 Remote: ${conns.length} connected` : (status==="off" ? "📱 Remote" : "📱 Remote: on");
    if(document.querySelector(".remotecard")){
      const el = $("#rpStatus"), [cls, txt] = statusText();
      if(el && $(".rp-code").textContent===code){ el.className = "rp-status " + cls; el.textContent = txt; }   // same code: just the status line
      else renderPanel();
    }
  }
  return { start, stop, sync, tick, toast:toastFwd, openPanel, get connected(){ return conns.length; }, _handle:handle };
})();

/* ============================================================
   CONTROLLER SIDE (?remote=CODE)
============================================================ */
const RemoteCtl = (function(){
  let peer = null, conn = null, connected = false, code = "", key = "", denied = false, st = null, tmr = {left:0,total:0,running:false,at:0};
  let ui = {adjust:false, panel:null, fermata:null}, retryT = null, openT = null, wake = null, lastErr = "";
  // Heartbeat (12/14/2026): ping the board every PING_MS; if nothing comes back for DEAD_MS the link is dead
  // even though no 'close' fired (that's how the MacBook remote froze ~30 min into a game) -> reconnect.
  const PING_MS = 4000, DEAD_MS = 12000;
  let lastHeard = 0, everConnected = false;
  // Freshness (12/14/2026): the board numbers its updates (v) and repeats the latest number in every pong.
  // If a pong says the board is ahead of the last update we got, updates are being lost even though the link is up.
  let stV = -1, staleSince = 0, resyncAt = 0, resyncs = 0;

  function init(c, k){
    code = (c||"").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 8);
    key = String(k||"").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
    document.title = "Grudge Ball Remote";
    document.body.insertAdjacentHTML("beforeend", `<section id="remote">
      <div class="rc-top"><div class="rc-conn wait" id="rcConn"><span class="dot"></span>Connecting…</div>
        <span class="rc-fresh" id="rcFresh"></span><div class="rc-title">GRUDGE BALL <span>REMOTE</span></div></div>
      <div class="rc-stale" id="rcStale" data-ra="ui:resync"></div>
      <div class="rc-banner" id="rcBanner"></div>
      <div class="rc-body"><div class="rc-main"><div class="rc-turn" id="rcTurn"></div><div id="rcTimer"></div><div class="rc-card" id="rcCard"></div></div>
        <div class="rc-side"><div class="rc-teamshead">TEAMS <button class="rc-mini" data-ra="ui:adjust" id="rcAdjBtn">± Hearts</button></div><div id="rcTeams"></div></div></div>
      <div class="rc-bottom" id="rcBottom"></div><div class="rc-toasts" id="rcToasts"></div></section>`);
    const root = $("#remote");
    root.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    root.addEventListener("pointerdown", keepAwake, {passive:true});
    document.addEventListener("visibilitychange", ()=>{ if(document.visibilityState==="visible"){ wake = null;
      if(!connected) connect(); else if(performance.now() - lastHeard > PING_MS*2) heartbeat(true); } });
    setInterval(()=>heartbeat(false), PING_MS);
    setInterval(drawTimer, 100);
    setInterval(drawFresh, 1000);
    if(!code){ renderAll(); setConn("err", "No room code in the link — open the link shown on the board."); return; }
    if(!key){ renderAll(); setConn("err", "This link is missing its key. On the board, tap 📱 and scan the code again."); return; }
    connect(); renderAll();
  }
  function heartbeat(now){
    if(!connected || !conn || denied) return;
    if(performance.now() - lastHeard > DEAD_MS){ connected = false; setConn("err", "Lost the board — reconnecting…"); connect(); return; }
    try{ conn.send({type:"ping"}); }catch(e){ connected = false; retry(); }
    if(now) setTimeout(()=>heartbeat(false), 3000);
  }
  // ask the board for a fresh copy of the game; if that doesn't fix it, reconnect from scratch
  function resync(manual){
    if(!conn || denied) return;
    const now = performance.now();
    if(!connected || resyncs >= 1 || (manual && now - lastHeard > 6000)){ resyncs = 0; staleSince = 0; connect(); return; }
    resyncs++; resyncAt = now;
    try{ conn.send({type:"hello", key}); }catch(e){ connect(); }
  }
  function drawFresh(){
    const el = $("#rcFresh"), bn = $("#rcStale"); if(!el || !bn) return;
    const now = performance.now();
    let cls = "", txt = "", warn = "";
    if(connected && st){
      const quiet = (now - lastHeard)/1000, stale = staleSince && now - staleSince > 3000;
      if(quiet > 6){ cls = "dead"; txt = `no reply ${Math.floor(quiet)}s`; warn = "⚠ Lost touch with the board — reconnecting… (tap to try now)"; }
      else if(stale){ cls = "stale"; txt = "out of date";
        warn = "⚠ This remote isn't getting updates from the board. Fixing it… (tap to try now)";
        if(now - resyncAt > 5000) resync(false); }
      else { txt = "● live"; resyncs = 0; }
    }
    el.className = "rc-fresh " + cls; el.textContent = txt;
    bn.textContent = warn; bn.classList.toggle("show", !!warn);
  }
  async function keepAwake(){ try{ if(!wake && navigator.wakeLock) wake = await navigator.wakeLock.request("screen"); }catch(e){} }

  /* ---- connection ---- */
  function setConn(cls, txt){ const el = $("#rcConn"); if(el){ el.className = "rc-conn " + cls; el.innerHTML = `<span class="dot"></span>${esc(txt)}`; } }
  function connect(){
    if(retryT){ clearTimeout(retryT); retryT = null; }
    if(denied) return;   // refused by the board: only a fresh link (a new page) can try again
    if(typeof Peer==="undefined"){ setConn("err", "Remote library didn't load"); return; }
    connected = false;
    try{ if(conn) conn.close(); }catch(e){} try{ if(peer) peer.destroy(); }catch(e){}
    setConn("wait", `Connecting to board ${code}…`);
    const p = peer = new Peer(remotePeerOpts());
    p.on("open", ()=>{
      if(p!==peer) return;
      const c = conn = p.connect(REMOTE_PREFIX + code, {reliable:true, serialization:"json"});
      clearTimeout(openT); openT = setTimeout(()=>{ if(c===conn && !connected) retry(); }, 12000);
      c.on("open", ()=>{ if(c!==conn) return; connected = true; lastHeard = performance.now(); lastErr = ""; clearTimeout(openT); setConn("ok", `Connected to board ${code}`); c.send({type:"hello", key});
        if(everConnected) toastLocal("Reconnected to the board", "green"); everConnected = true; });
      c.on("data", onData);
      c.on("close", ()=>{ if(c!==conn || denied) return; connected = false; setConn("err", "Lost the board — reconnecting…"); retry(); });
      c.on("error", ()=>{ if(c!==conn) return; connected = false; retry(); });
    });
    p.on("error", e=>{
      if(p!==peer || denied) return;
      if(connected && conn && conn.open) return;   // still talking to the board: the service isn't needed
      connected = false;
      lastErr = e.type==="peer-unavailable" ? `Board ${code} not found. On the board, tap 📱 and check the code. Retrying…`
        : ["network","server-error","socket-error","socket-closed"].includes(e.type) ? "Can't reach the connection service — the network may be blocking it. Retrying…"
        : e.type==="browser-incompatible" ? "This browser can't do remote control." : "Connection problem (" + e.type + "). Retrying…";
      setConn("err", lastErr); retry();
    });
    p.on("disconnected", ()=>{ if(p===peer && !connected) retry(); });
  }
  // (after the board said no, connect() itself refuses)
  function retry(){ if(retryT) return; retryT = setTimeout(()=>{ retryT = null; if(!connected) connect(); }, 2500); }
  function send(a, x){
    if(!connected || !conn){ toastLocal("Not connected to the board yet", "red"); return; }
    try{ conn.send({type:"act", a, x}); }catch(e){ toastLocal("Couldn't send — reconnecting", "red"); retry(); }
  }

  /* ---- incoming ---- */
  function onData(d){
    if(!d || typeof d!=="object") return;
    lastHeard = performance.now();
    if(d.type==="pong"){
      if(typeof d.v==="number" && d.v > stV){ if(!staleSince) staleSince = performance.now(); } else staleSince = 0;
      return;
    }
    if(d.type==="denied"){ denied = true; connected = false; setConn("err", d.msg || "The board refused this remote."); try{ conn && conn.close(); }catch(e){} try{ peer && peer.destroy(); }catch(e){} return; }
    if(d.type==="state"){
      st = d; S = d.S; if(typeof d.v==="number") stV = d.v; staleSince = 0;
      if(d.theme) document.body.classList.toggle("winter", d.theme==="winter");
      setTimer(d.timer); renderAll(); drawFresh();
    }
    else if(d.type==="tick"){ setTimer(d.timer); if(st && st.listening!==d.listening){ st.listening = d.listening; renderCard(); } }
    else if(d.type==="toast"){ toastLocal(d.msg, d.cls); }
  }
  function setTimer(t){ if(t) tmr = {left:t.left, total:t.total, running:t.running, at:performance.now()}; drawTimer(); }
  function timeLeft(){ return Math.max(0, tmr.running ? tmr.left - (performance.now()-tmr.at)/1000 : tmr.left); }
  function toastLocal(msg, cls=""){
    const box = $("#rcToasts"); if(!box) return;
    const d = document.createElement("div"); d.className = "rc-toast " + cls; d.innerHTML = msg; box.appendChild(d);
    while(box.children.length>2) box.firstChild.remove(); setTimeout(()=>d.remove(), 2200);
  }

  /* ---- drawing ---- */
  const chip = i => `<span class="rc-chip" style="background:${T(i).color}">${esc(T(i).name)}</span>`;
  const btn = (act, label, cls="", key="", x, dis=false) =>
    `<button class="rc-b ${cls}" data-ra="${act}"${x!==undefined?` data-rx='${esc(JSON.stringify(x))}'`:""}${dis?" disabled":""}>${label}${key?`<span class="k">${key}</span>`:""}</button>`;
  const inGame = () => st && st.screen==="game" && S && !S.over;

  function renderAll(){ renderBanner(); renderTurn(); renderCard(); renderTeams(); renderBottom(); drawTimer(); }
  function renderBanner(){
    const b = $("#rcBanner"); if(!b) return;
    const msg = !st ? "" : !st.audioOK ? "🔇 Tap the board once (the TAP TO START screen) so it can play sounds." : !st.sound ? "🔇 The board's sound is off — turn it on with the button below." : "";
    b.textContent = msg; b.classList.toggle("show", !!msg);
  }
  function renderTurn(){
    const el = $("#rcTurn"); if(!el) return;
    if(!inGame()){ el.innerHTML = ""; return; }
    const nx = nextUp();
    let fin = ""; if(S.final){ const left = finalTurnsLeft(); fin = `<span class="rc-pill final">🏁 ${nx==null ? "LAST TURN" : `FINAL · ${left} LEFT`}</span>`; }
    el.innerHTML = `${chip(S.turnTeam)} ${S.isBonus?'<span class="rc-pill">BONUS TURN</span>':""} ${fin}<span class="rc-next">${nx!=null?`next: <b style="color:${T(nx).color};filter:brightness(1.4)">${esc(T(nx).name)}</b>`:""}</span>`;
  }
  function drawTimer(){
    const el = $("#rcTimer"); if(!el) return;
    const show = inGame() && (S.phase==="question" || S.phase==="steal");
    if(!show){ if(el.innerHTML) el.innerHTML = ""; return; }
    const waiting = st.listening || (S.phase==="question" && isListen(curBox()) && !S.cur.heard && !tmr.running);
    const left = timeLeft(), s = Math.ceil(left), frac = tmr.total ? left/tmr.total : 0;
    const cls = waiting ? "wait" : (s===0 && tmr.total) ? "out" : (s<=5 && tmr.running) ? "warn" : "";
    const txt = waiting ? "🎧" : (s===0 && tmr.total) ? "TIME" : s;
    const col = s===0 ? "var(--red)" : s<=5 ? "#ff9d00" : "var(--gold)";
    el.innerHTML = `<div class="rc-timer"><div class="rc-tnum ${cls}">${txt}</div><div class="rc-tbar"><i style="width:${Math.round(frac*100)}%;background:${col}"></i></div></div>`;
  }
  function targetsNow(){
    if(!inGame()) return [];
    if(S.phase==="attack") return validTargets(S.cur.attacker);
    if(S.phase==="shoot" && S.cur.pending && !S.cur.heartsOnly && T(S.cur.shooter).status==="alive") return validTargets(S.cur.shooter);
    return [];
  }
  function targetButtons(list, big){
    return `<div class="rc-targets${big?" big":""}">${list.map(i=>`<button class="rc-target ${wouldGangUp(i)?"gang":""}" style="background:${T(i).color}" data-ra="target" data-rx="${i}">
      ${esc(T(i).name)}<small>${T(i).hearts} ♥<span class="kbdonly"> · key ${i+1}</span>${wouldGangUp(i)?" · ⚠ gives them a bonus turn":""}</small></button>`).join("")}</div>`;
  }
  function questionBlock(b){
    const md = b.media;
    const tag = !md ? "" : md.type==="listen" ? `<span class="tag">🎧 LISTENING</span>` : `<span class="tag">🎼 READ THE STAFF</span>`;
    return `<div class="rc-q">${tag}${esc(b.q||"")}${md && (md.type==="staff" || md.staff) ? `<div class="rc-staff"><div class="staffbox" id="rcStaffBox"></div></div>` : ""}</div>
      <div class="rc-ans"><small>ANSWER — ONLY YOU CAN SEE THIS</small>${esc(b.a || "(no answer entered)")}</div>`;
  }
  function renderCard(){
    const el = $("#rcCard"); if(!el) return;
    let h = "";
    if(!st){ h = `<div class="rc-wait">${connected ? "Waiting for the board…" : esc(lastErr || "Connecting to the board…")}<div class="rc-help">Room code <b>${esc(code)}</b></div></div>`; }
    else if(st.screen==="setup"){
      h = `<div class="rc-h">THE BOARD IS ON THE SETUP SCREEN</div>
        ${(st.profiles||[]).length>1 ? `<div class="rc-msg">Class:</div><div class="rc-btns">${st.profiles.map(p=>btn("profile", esc(p), p===st.profile?"gold":"", "", p)).join("")}</div>` : ""}
        <div class="rc-msg">Question set: <b>${esc(st.set||"")}</b> · ${st.teamsCfg} teams</div>
        <div class="rc-help">Team names, timers and items are set on the board.</div>
        <div class="rc-act"><div class="rc-btns big">${btn("start","▶ Start new game","good")}${st.resume?btn("resume","⏯ Resume game","gold"):""}</div></div>`;
    }
    else if(st.screen==="end" && S){
      const ranked = S.teams.map((t,i)=>({t,i})).sort((a,b)=>(b.t.status==="out"?-1:b.t.hearts)-(a.t.status==="out"?-1:a.t.hearts));
      h = `<div class="rc-h">🏆 ${st.endTitle||"GAME OVER"}</div>${ranked.map((r,k)=>`<div class="rc-msg">#${k+1} ${chip(r.i)} ${r.t.status==="out"?"OUT":r.t.hearts+" ♥"}</div>`).join("")}
        <div class="rc-btns">${btn("endBack","↶ Back to game")}${btn("endAgain","Play again","good")}${btn("endSetup","Setup")}${btn("ui:report","📋 Report","gold")}</div>`;
    }
    else if(inGame()){
      const p = S.phase, ti = S.turnTeam, c = S.cur;
      if(p==="pick"){
        const left = S.boxes.filter(b=>!b.opened).length;
        h = `<div class="rc-h">${esc(T(ti).name.toUpperCase())}: PICK A MYSTERY BOX</div>
          <div class="rc-pickbar"><span class="rc-left">${left} LEFT</span><span class="rc-help" style="margin:0">Tap the number they call out (or they tap the board).</span>${left?btn("ui:random","🎲 Random box","gold"):""}</div>
          <div class="rc-boxes">${S.boxes.map((b,i)=> b.opened
            ? `<div class="rc-box opened">${b.kind==="item" ? `<img src="${ITEMS[b.item].icon}" alt="">` : b.media ? (b.media.type==="listen"?"🎧":"🎼") : "?"}</div>`
            : `<button class="rc-box" data-ra="pick" data-rx="${i}">${i+1}</button>`).join("")}</div>
          ${left===0 ? `<div class="rc-act"><div class="rc-btns big">${btn("reshuffle","All opened — Reshuffle","gold")}</div></div>` : ""}`;
      }
      else if(p==="question" || p==="steal" || p==="reveal"){
        const b = curBox(), listen = isListen(b);
        h = questionBlock(b);
        const playBtn = listen ? btn("play", st.listening ? "♪ Playing on the board…" : (c.heard || p!=="question") ? "▶ Play again" : "▶ Play the sound", "blue", "L", undefined, st.listening) : "";
        if(p==="question"){
          h += `<div class="rc-msg">${chip(ti)} is answering.${T(ti).status==="sd"?' <b style="color:var(--red)">Sudden death: wrong = OUT.</b>':""}${listen && !c.heard?" The clock starts after the sound plays.":""}</div>
            <div class="rc-btns">${playBtn}${btn("timer","↻ Restart timer","ghost","T")}${btn("peek", c.answerShown?"Answer is on the board":"👁 Show answer on board","ghost","A",undefined,!!c.answerShown)}</div>
            <div class="rc-act"><div class="rc-btns big">${btn("correct","✓ Correct","good","C")}${btn("wrong","✗ Wrong","bad","W")}</div></div>`;
        }else if(p==="steal"){
          const si = c.stealList[c.si];
          h += `<div class="rc-order">Steal order: ${c.stealList.map((x,j)=>`<span class="rc-chip ${j<c.si?"done":j===c.si?"now":""}" style="background:${T(x).color}">${esc(T(x).name)}</span>`).join('<span class="arr">→</span>')}</div>`;
          h += !c.stealing
            ? `<div class="rc-msg">${chip(si)} — <b>steal or pass?</b> (no answer in time = pass)</div>
               ${playBtn?`<div class="rc-btns">${playBtn}</div>`:""}
               <div class="rc-act"><div class="rc-btns big">${btn("stealgo","🖐 Steal","gold","S")}${btn("stealpass","Pass →","","P")}</div></div>`
            : `<div class="rc-msg">${chip(si)} <b>is stealing!</b>${T(si).status==="sd"?" Sudden death: wrong = OUT.":""}</div>
               <div class="rc-btns">${playBtn}${btn("timer","↻ Restart timer","ghost","T")}${btn("peek", c.answerShown?"Answer is on the board":"👁 Show answer on board","ghost","A",undefined,!!c.answerShown)}</div>
               <div class="rc-act"><div class="rc-btns big">${btn("correct","✓ Correct","good","C")}${btn("wrong","✗ Wrong","bad","W")}</div></div>`;
        }else{
          h += `<div class="rc-msg">${c.revealMsg||""}</div>${playBtn?`<div class="rc-btns">${playBtn}</div>`:""}<div class="rc-act"><div class="rc-btns big">${btn("next","Next turn →","gold","Enter")}</div></div>`;
        }
      }
      else if(p==="item"){
        const k = c.item, it = ITEMS[k], t = T(ti), after = S.cfg.items[k]?.after;
        const notes = [];
        if(c.underdog) notes.push("Underdog bonus: last place gets +1 heart!");
        if(c.taxed) notes.push(`Leader tax: ${t.name} is at max hearts and can't collect items.`);
        h = `<div class="rc-h">${esc(t.name.toUpperCase())} FOUND ${esc(it.found)}!</div>
          <div style="display:flex;gap:12px;align-items:center"><img src="${it.icon}" alt="" style="width:64px;height:64px;object-fit:contain"><div class="rc-msg">${esc(it.desc)}</div></div>
          ${notes.map(n=>`<div class="rc-msg"><b>${esc(n)}</b></div>`).join("")}`;
        if(c.overflow){
          h += `<div class="rc-msg">${esc(t.name)} can only hold ${C("handLimit",2)} items. Throw one away:</div>
            <div class="rc-act"><div class="rc-btns big">${t.inv.map((x,j)=>btn("discard",`Drop ${esc(ITEMS[x].short)}`,"",'',String(j))).join("")}${btn("discard",`Leave new ${esc(it.short)}`,"gold","","new")}</div></div>`;
        }else{
          const label = c.taxed ? "Pick another box →" : k==="shots" ? "🏀 Start shooting" : (after==="again" ? "Pick another box →" : "End turn →");
          h += `<div class="rc-act"><div class="rc-btns big">${btn("next", label, "gold", "Enter")}</div></div>`;
        }
      }
      else if(p==="attack"){
        const a = c.attacker;
        h = `<div class="rc-h">${esc(T(a).name.toUpperCase())} ${c.noShots?"STOLE IT":"GOT IT RIGHT"} — ATTACK WHO?</div>
          ${S.lastAnswer?`<div class="rc-ans"><small>ANSWER</small>${esc(S.lastAnswer)}</div>`:""}
          <div class="rc-msg">Tap a team${c.noShots?" (no shots on a steal)":""}.<span class="kbdonly"> Keys 1–${S.teams.length} work too.</span></div><div class="rc-act">${targetButtons(targetsNow(), true)}</div>`;
      }
      else if(p==="shoot"){
        const sh = T(c.shooter);
        const head = c.mode==="free" ? `FREE SHOTS — ${Math.min(FREE_SHOTS, FREE_SHOTS-c.shotsLeft+1)} OF ${FREE_SHOTS}` : `${esc(sh.name.toUpperCase())} SHOOTS 'TIL THEY MISS`;
        h = `<div class="rc-h">${head}</div><div class="rc-msg" style="font-size:22px">${c.shooterNo?`Shooter: <b>Player ${c.shooterNo}</b> · `:""}Baskets made: <b>${c.made}</b></div>`;
        if(c.pending){
          const tg = targetsNow();
          h += `<div class="rc-msg"><b>Basket!</b> +1 heart for ${esc(sh.name)}${tg.length?", or tap a team to attack":""}.</div>
            <div class="rc-act">${tg.length?targetButtons(tg, true):""}<div class="rc-btns big" style="margin-top:14px">${btn("madeheal","❤ +1 heart","good","H")}</div></div>`;
        }else h += `<div class="rc-act"><div class="rc-btns big">${btn("made","🏀 MADE IT","good","M")}${btn("miss","✗ MISSED","bad","X")}</div></div>`;
      }
    }
    // overlays
    if(ui.panel==="final" && inGame()){
      if(S.final){
        const left = finalTurnsLeft();
        h += `<div class="rc-panel"><div class="rc-h">🏁 FINAL ROUND IS ON</div><div class="rc-msg">${left?`${left} more regular turn${left===1?"":"s"} after this one.`:"This is the last regular turn."} Bonus turns still play.</div>
          <div class="rc-btns">${btn("final","Cancel final round","bad","",-1)}${btn("ui:close","Keep going")}</div></div>`;
      }else{
        const act_ = activeTeams(), mx = Math.max(...act_.map(i=>T(i).turns||0)), behind = act_.filter(i=>(T(i).turns||0)<mx);
        h += `<div class="rc-panel"><div class="rc-h">🏁 FINAL ROUND</div><div class="rc-msg">Every team still in ends with the same number of turns, then the winner shows.</div>
          <div class="rc-btns">${btn("final","Finish this round","gold","",0)}${btn("final","One more full round","","",1)}</div>
          <div class="rc-help">${behind.length?`Still to go this round: ${behind.map(i=>esc(T(i).name)).join(", ")}.`:`Everyone has had the same number of turns — "Finish this round" ends the game after ${esc(T(S.turnTeam).name)}'s turn.`}</div>
          <div class="rc-btns">${btn("ui:close","Cancel","ghost")}</div></div>`;
      }
    }
    if(ui.panel==="end" && inGame()) h += `<div class="rc-panel"><div class="rc-h">END THE GAME NOW?</div><div class="rc-msg">The winner screen shows on the board.</div><div class="rc-btns">${btn("endgame","🏆 End game & show winner","gold")}${btn("ui:close","Cancel")}</div></div>`;
    if(ui.panel==="skip" && inGame()) h += `<div class="rc-panel"><div class="rc-h">SKIP ${esc(T(S.turnTeam).name.toUpperCase())}'S TURN?</div><div class="rc-btns">${btn("skip","Skip turn","bad")}${btn("ui:close","Cancel")}</div></div>`;
    if(ui.panel==="fermata" && inGame()){
      const ti = S.turnTeam, opts = S.teams.map((_,i)=>i).filter(i=>i!==ti && T(i).status!=="out");
      h += `<div class="rc-panel"><div class="rc-h">FERMATA — HOLD WHICH TEAM?</div><div class="rc-msg">They can't steal on the next wrong answer.</div>
        <div class="rc-targets">${opts.map(i=>`<button class="rc-target" style="background:${T(i).color}" data-ra="use" data-rx='${esc(JSON.stringify([ti,"fermata",i]))}'>${esc(T(i).name)}</button>`).join("")}</div>
        <div class="rc-btns">${btn("ui:close","Cancel","ghost")}</div></div>`;
    }
    if(ui.panel==="more"){
      const g = inGame();
      h += `<div class="rc-panel"><div class="rc-h">☰ MORE</div><div class="rc-menu">
        ${btn("ui:skip","⏭ Skip turn","","",undefined,!g)}${btn("ui:key","🔑 Answer key","","",undefined,!S)}${btn("ui:report","📋 Report","","",undefined,!S)}
        ${btn("sound", st && !st.sound ? "🔇 Board sound: OFF" : "🔊 Board sound: ON", "", "", st && st.sound ? false : true)}
        ${btn("ui:resync","↻ Refresh from board")}${btn("ui:keys","⌨ Keyboard keys")}
        ${btn("ui:end","🏆 End game…","bad","",undefined,!g)}</div>
        <div class="rc-btns">${btn("ui:close","Close","ghost")}</div></div>`;
    }
    if(ui.panel==="keys") h += `<div class="rc-panel"><div class="rc-h">⌨ KEYBOARD SHORTCUTS</div><div class="rc-keys">
      <kbd>C</kbd><span>Correct</span><kbd>W</kbd><span>Wrong</span><kbd>S</kbd><span>Steal</span><kbd>P</kbd><span>Pass</span>
      <kbd>Enter</kbd><span>Next turn / continue</span><kbd>M</kbd><span>Made it</span><kbd>X</kbd><span>Missed</span><kbd>H</kbd><span>+1 heart after a basket</span>
      <kbd>1–8</kbd><span>Attack team 1–8 (in team order)</span><kbd>L</kbd><span>Play the listening sound</span><kbd>T</kbd><span>Restart timer</span>
      <kbd>A</kbd><span>Show answer on the board</span><kbd>U</kbd><span>Undo (Ctrl+Z works too)</span><kbd>F</kbd><span>Final round</span><kbd>Esc</kbd><span>Close this panel</span></div>
      <div class="rc-btns">${btn("ui:close","Close","ghost")}</div></div>`;
    el.innerHTML = h;
    const sb = $("#rcStaffBox"); if(sb && typeof MUSIC!=="undefined"){ const cm = curBox().media; MUSIC.renderStaff(sb, cm.type==="staff" ? cm : cm.staff); }
  }
  function renderTeams(){
    const el = $("#rcTeams"); if(!el) return;
    $("#rcAdjBtn").classList.toggle("on", ui.adjust);
    if(!S || !st || st.screen==="setup"){ el.innerHTML = `<div class="rc-help">Teams show here once a game starts.</div>`; return; }
    const g = inGame(), nx = g ? nextUp() : null, players = C("players", 0);
    el.innerHTML = S.teams.map((t,i)=>{
      const fx = [];
      if(t.status==="sd") fx.push(`<span class="rc-badge sd">☠ SUDDEN DEATH</span>`);
      if(t.status==="out") fx.push(`<span class="rc-badge sd">OUT</span>`);
      if(g && i===nx && i!==S.turnTeam) fx.push(`<span class="rc-badge next">next up</span>`);
      if(g && players && t.status!=="out"){
        const now = S.phase==="shoot" && S.cur.shooter===i && S.cur.shooterNo;
        fx.push(`<span class="rc-badge shoot">🏀 ${now ? `shooting: P${S.cur.shooterNo}` : `next shooter: P${t.nextShooter||1}`}</span>`);
      }
      const hitBy = (S.prevAttacks && S.prevAttacks[i]) || [];
      if(hitBy.length && t.status!=="out") fx.push(`<span class="rc-badge hit">⚔ hit by ${esc(hitBy.map(a=>T(a).name).join(" & "))}</span>`);
      if(t.shield) fx.push(`<span class="rc-badge">🛡 shield</span>`);
      if(t.ring>0) fx.push(`<span class="rc-badge">💍 lifesteal</span>`);
      if(t.sword>0) fx.push(`<span class="rc-badge">⚔ 2× ×${t.sword}</span>`);
      if(t.metronome) fx.push(`<span class="rc-badge">⏱ +10s</span>`);
      if(S.repeatTeam===i) fx.push(`<span class="rc-badge">𝄇 repeat</span>`);
      if(t.fermata) fx.push(`<span class="rc-badge">held</span>`);
      const can = g && canUseItems(i);
      const inv = t.inv.map(k=>`<button class="rc-item ${can && !itemBlockReason(i,k)?"ready":""}" data-ra="item" data-rx='${esc(JSON.stringify([i,k]))}' title="${esc(ITEMS[k].name)}"><img src="${ITEMS[k].icon}" alt="${esc(ITEMS[k].short)}"></button>`).join("");
      const cls = ["rc-team", i===S.turnTeam?"cur":"", t.status==="out"?"out":"", t.status==="sd"?"sdcard":""].join(" ");
      return `<div class="${cls}">
        <div class="rc-tn" style="background:${t.color}">${i+1}. ${esc(t.name)}</div>
        <div class="rc-hearts"><img src="${A.heart}" alt="">${t.hearts}</div>
        <div class="rc-tfx">${fx.join("")}<div class="rc-inv">${inv}</div>${ui.adjust?`<div class="rc-adj"><button data-ra="adjust" data-rx="[${i},-1]">−</button><button data-ra="adjust" data-rx="[${i},1]">+</button></div>`:""}</div></div>`;
    }).join("");
  }
  // bottom bar: only what you use every few minutes; everything else is in ☰ More
  function renderBottom(){
    const el = $("#rcBottom"); if(!el) return;
    const g = inGame();
    el.innerHTML = `<button class="rc-mini" data-ra="undo" ${st && st.screen==="game" && st.undo ? "" : "disabled"}>↶ Undo</button>
      <button class="rc-mini ${S&&S.final?"on":""}" data-ra="ui:final" ${g?"":"disabled"}>🏁 Final round</button>
      <button class="rc-mini ${ui.panel==="more"?"on":""}" data-ra="ui:more">☰ More</button>`;
  }

  /* ---- input ---- */
  function onClick(e){
    const b = e.target.closest("[data-ra]"); if(!b || b.disabled) return;
    const a = b.dataset.ra; let x = b.dataset.rx; if(x!==undefined){ try{ x = JSON.parse(x); }catch(err){} }
    doAct(a, x);
  }
  function doAct(a, x){
    if(a.startsWith("ui:")){
      const w = a.slice(3);
      if(w==="close"){ ui.panel = null; }
      else if(w==="adjust"){ ui.adjust = !ui.adjust; renderTeams(); return; }
      else if(w==="key"){ ui.panel = null; renderCard(); renderBottom(); showKey(); return; }
      else if(w==="report"){ ui.panel = null; renderCard(); renderBottom(); showReport(); return; }
      else if(w==="random"){
        if(!inGame() || S.phase!=="pick") return;
        const open = S.boxes.map((b,i)=>i).filter(i=>!S.boxes[i].opened); if(!open.length) return;
        send("pick", open[Math.floor(Math.random()*open.length)]); return;
      }
      else if(w==="resync"){ ui.panel = null; renderCard(); renderBottom(); resync(true); toastLocal("Refreshing from the board…", "cyan"); return; }
      else ui.panel = ui.panel===w ? null : w;
      renderCard(); renderBottom(); return;
    }
    if(a==="item"){
      const [i, k] = x;
      if(!inGame() || i!==S.turnTeam){ toastLocal(`Items can only be used on ${T(i).name}'s own turn.`); return; }
      if(!canUseItems(i)){ toastLocal(S.itemUsedTurn===S.turnNo ? "One item per turn!" : "Not right now — finish this step first."); return; }
      const why = itemBlockReason(i, k); if(why){ toastLocal(esc(why)); return; }
      if(k==="fermata"){ ui.panel = "fermata"; renderCard(); return; }
      send("use", [i, k]); return;
    }
    if(["final","endgame","skip","use","sound"].includes(a)) ui.panel = null;
    if(a==="sound") x = !!x;
    send(a, x);
    if(ui.panel===null){ renderCard(); renderBottom(); }
  }
  function onKey(e){
    if(e.target.matches && e.target.matches("input,textarea,select")) return;
    if($("#modalRoot").innerHTML && e.key==="Escape"){ $("#modalRoot").innerHTML = ""; return; }
    const k = e.key.toLowerCase();
    if((e.ctrlKey||e.metaKey) && k==="z"){ e.preventDefault(); send("undo"); return; }
    if(e.ctrlKey || e.metaKey || e.altKey) return;
    if(k==="escape"){ ui.panel = null; renderCard(); renderBottom(); return; }
    if(!inGame()){ if(k==="enter" && st && st.screen==="setup") return; return; }
    const p = S.phase, c = S.cur;
    const map = { c:"correct", w:"wrong", s:"stealgo", p:"stealpass", m:"made", x:"miss", h:"madeheal", l:"play", t:"timer", a:"peek", u:"undo" };
    if(k==="enter" || k==="n"){ e.preventDefault(); send("next"); return; }
    if(k==="f"){ doAct("ui:final"); return; }
    if(/^[1-8]$/.test(k)){ const i = +k - 1; if(targetsNow().includes(i)) send("target", i); return; }
    if(map[k]){ e.preventDefault(); send(map[k]); }
  }
  return { init, get connected(){ return connected; } };
})();

/* ---- start-up ---- */
if(REMOTE_MODE){ const q = new URLSearchParams(location.search); RemoteCtl.init(q.get("remote"), q.get("key")); }
else{
  $("#remoteBtn").onclick = ()=>{ uiSel(); RemoteHost.openPanel(); };
  $("#setupRemoteBtn").onclick = e=>{ e.stopPropagation(); uiSel(); RemoteHost.openPanel(); };
  if(store.get("gb_remote_on", false)) RemoteHost.start();   // stay on after a refresh so the iPad reconnects by itself
}
