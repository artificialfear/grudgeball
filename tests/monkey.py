"""Plays random but legal moves (through the same gate the remote uses) and checks the rules never break.
Run: python3 tests/monkey.py [games] [seed]"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from helper import serve, no_fonts, no_sheet
games = int(sys.argv[1]) if len(sys.argv) > 1 else 24; seed = int(sys.argv[2]) if len(sys.argv) > 2 else 1
JS = r"""([teams,simple,seed,sets])=>{
  let s=seed*7919+teams; Math.random=()=>{ s=(s*1664525+1013904223)%4294967296; return s/4294967296; };
  const R=a=>a[Math.floor(Math.random()*a.length)], out={problems:[],moves:0,over:false,undos:0,phases:{}};
  const bad=m=>{ if(out.problems.length<6) out.problems.push(m+' | move '+out.moves+' phase '+(S&&S.phase)+' last '+JSON.stringify(last)); };
  let last=null; $('#modalRoot').innerHTML=''; showScreen('setup'); $(simple?'#presetSimple':'#presetFull').click();
  CFG.teams=teams; CFG.set=R(sets); saveCfg(); renderSetup(); $('#startBtn').click();
  const H=()=>S.teams.map(t=>t.hearts), go=(a,x)=>{ last=[a,x]; RemoteHost._handle({type:'act',a,x}); };
  let same=0, sig='';
  for(let n=0;n<700;n++){
    if(!S||S.over){ out.over=true; break; }
    const P=S.phase,c=S.cur,o=[]; out.phases[P]=(out.phases[P]||0)+1;
    if(P==='pick'){ S.boxes.forEach((b,i)=>{ if(!b.opened) o.push(['pick',i]); }); if(!o.length) o.push(['reshuffle']); const ti=S.turnTeam;
      if(Math.random()<.4) T(ti).inv.forEach(k=>o.push(['use',[ti,k,S.teams.findIndex((t,i)=>i!==ti&&t.status!=='out')]])); }
    else if(P==='question') o.push(['correct'],['wrong']);
    else if(P==='steal') o.push(...(c.stealing?[['correct'],['wrong']]:[['stealgo'],['stealpass']]));
    else if(P==='reveal') o.push(['next']);
    else if(P==='item') o.push(...(c.overflow?[['discard','new'],['discard','0']]:[['next']]));
    else if(P==='attack') validTargets(c.attacker).forEach(t=>o.push(['target',t]));
    else if(P==='shoot'){ if(c.pending){ o.push(['madeheal']); if(!c.heartsOnly) validTargets(c.shooter).forEach(t=>o.push(['target',t])); } else o.push(['made'],['miss']); }
    if(!o.length){ bad('no legal move'); break; }
    const before=JSON.stringify(H())+P; const m=R(o);
    try{ go(m[0],m[1]); }catch(e){ bad('error '+e.message); break; }
    out.moves++; stopTimer();
    if(!S||S.over) continue;
    if(S.teams.some(t=>!(t.hearts>=0&&t.hearts<=12)||t.hearts!==Math.floor(t.hearts))) bad('hearts out of range '+H());
    if(S.teams.some(t=>t.status==='alive'&&t.hearts===0)) bad('a team is alive with 0 hearts '+H());
    if(['pick','question'].includes(S.phase)&&T(S.turnTeam).status==='out') bad('it is an eliminated team\'s turn');
    if(S.teams.some(t=>t.inv.length>CFG.handLimit)&&S.phase!=='item') bad('too many items held');
    if(Math.random()<.04&&UNDO.length&&m[0]!=='use'){ const now=JSON.stringify(H()); undo(); out.undos++; if(S.teams.some(t=>t.hearts<0||t.hearts>12)) bad('undo broke hearts'); }
    const g=S.phase+JSON.stringify(S.cur)+H()+S.boxes.filter(b=>b.opened).length+S.turnTeam; same=g===sig?same+1:0; sig=g; if(same>25){ bad('stuck'); break; }
  }
  out.hearts=S?H():null; return out; }"""
web = serve(8783); problems = 0; moves = undos = over = 0; ph = {}
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel="chromium"); p = br.new_page(viewport={"width": 1870, "height": 841}); no_fonts(p); no_sheet(p); errs = []; p.on("pageerror", lambda e: errs.append(str(e)))
        p.goto("http://127.0.0.1:8783/index.html"); p.click("#splash", force=True); p.wait_for_timeout(500); sets = p.evaluate("Object.keys(BUILTIN_SETS)") if p.evaluate("typeof BUILTIN_SETS!=='undefined'") else p.evaluate("[...document.querySelectorAll('#setSelect option')].map(o=>o.value)")
        for g in range(games):
            r = p.evaluate(JS, [2 + g % 5, g % 2 == 1, seed * 100 + g, sets]); moves += r["moves"]; undos += r["undos"]; over += r["over"]
            for k, v in r["phases"].items(): ph[k] = ph.get(k, 0) + v
            for x in r["problems"]: problems += 1; print("FAIL game %d (%d teams): %s" % (g, 2 + g % 5, x))
        for e in errs[:5]: problems += 1; print("FAIL page error:", e)
        br.close()
finally: web.terminate()
print("%d games, %d moves, %d undos, %d games reached an end. Phases: %s\n%d problem(s)" % (games, moves, undos, over, ph, problems)); sys.exit(1 if problems else 0)
