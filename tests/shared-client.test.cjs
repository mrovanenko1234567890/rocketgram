const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
let source=fs.readFileSync(require('path').join(__dirname,'..','index.html'),'utf8').split('<script>').at(-1).split('</script>')[0];
source=source.replace(/\ninitTelegramWebApp\(\);\s*$/,'\n');
function createClient(startTime){
 let now=startTime,next=0;
 const frames=new Map(),intervals=new Map(),timeouts=new Map();
 function el(){
  const o={style:{setProperty(){}},children:[],classList:{add(){},remove(){},toggle(){}},hidden:false,disabled:false,
    focus(){},value:'100',offsetWidth:92,offsetHeight:54,clientWidth:320,clientHeight:250,width:0,height:0,
    append(...items){this.children.push(...items);for(const x of items)x.parent=this;},
    prepend(item){this.children.unshift(item);item.parent=this;},
    remove(){this.parent?.children.splice(this.parent.children.indexOf(this),1);},
    querySelectorAll(){return this.children;},getContext(){return new Proxy({}, {get:()=>()=>{}});}};
  Object.defineProperty(o,'lastElementChild',{get(){return o.children.at(-1)}});
  let text='';Object.defineProperty(o,'textContent',{get(){return text},set(v){text=String(v);o.children=[];}});
  return o;
 }
 const els=new Map();const get=id=>{if(!els.has(id))els.set(id,el());return els.get(id);};
 for(const n of [50,100,250,500]){const e=el();e.textContent=n;get('quick-bets').append(e);}
 const document={hidden:false,body:{style:{overflow:''}},getElementById:get,querySelector:get,createElement:el,addEventListener(){}};
 const environment={document,window:{addEventListener(){},devicePixelRatio:1},performance:{now:()=>now},console,
   requestAnimationFrame:cb=>{frames.set(++next,cb);return next;},cancelAnimationFrame:id=>frames.delete(id),
   setInterval:(cb,ms)=>{intervals.set(++next,{cb,ms});return next;},clearInterval:id=>intervals.delete(id),
   setTimeout:(cb,ms)=>{timeouts.set(++next,{cb,ms});return next;},clearTimeout:id=>timeouts.delete(id),
   AbortController,fetch:()=>{throw Error('Network calls must be mocked in this test')},Math,Date};
 const context=vm.createContext(environment);
 vm.runInContext(source,context);vm.runInContext('sharedMode=true;walletReady=true;authToken="test";soundEnabled=false;',context);
 const run=expr=>vm.runInContext(expr,context);
 const setTime=t=>{now=t;};
 const frame=t=>{now=t;const jobs=[...frames.values()];frames.clear();for(const f of jobs)f(t);};
 const snap=(state,sent=now-80,received=now)=>{context.__snapshot=state;return run('applySharedState(__snapshot,'+sent+','+received+')');};
 return {run,setTime,frame,snap,get,context,frames,intervals,timeouts};
}
function state(overrides={}){
 return {ok:true,protocol:'shared-v1',round_id:1,phase:'betting',server_time:1000,started_at:1003,multiplier:1,balance:1000,
  bet:0,bet_status:'none',payout:0,cashout_multiplier:null,crash_multiplier:null,history:[],...overrides};
}
const a=createClient(300),b=createClient(700000);
a.snap(state());b.snap(state());assert.equal(a.get('countdown-number').textContent,'3');assert.equal(b.get('countdown-number').textContent,'3');assert.equal(a.get('start').disabled,false);
const req={phase:'betting',bet:100,bet_status:'active',balance:900,server_time:1000.5};
a.setTime(800);a.snap(state(req));assert.equal(a.get('balance').textContent,'900.00');assert.equal(a.get('start').disabled,true);
b.setTime(700500);b.snap(state({server_time:1000.5,bet:200,bet_status:'active',balance:800}));assert.equal(b.get('balance').textContent,'800.00');
// A delayed response cannot overwrite a confirmed bet, even if it arrives later.
assert.equal(a.snap(state({server_time:1000.2})),false);assert.equal(a.run('balance'),900);
// Both clients share the same server time despite very different local clocks.
const f={phase:'flight',server_time:1004,multiplier:1.2337};
a.setTime(4300);a.snap(state({...req,...f}));b.setTime(704000);b.snap(state({...f,bet:200,bet_status:'active',balance:800}));
a.frame(4400);b.frame(704100);assert.ok(Math.abs(a.run('mult')-b.run('mult'))<1e-8);assert.equal(a.get('cash').disabled,false);
a.setTime(4500);a.snap(state({...f,server_time:1004.2,bet:100,bet_status:'cashed_out',payout:125,balance:1025}));
assert.equal(a.get('cash').disabled,true);assert.equal(a.get('balance').textContent,'1025.00');
// Crash arrives for both clients. Old state after crash must not revive the flight.
const crash={phase:'crashed',server_time:1010,crash_multiplier:3.25,multiplier:3.25,history:[{round_id:1,multiplier:3.25}]};
a.setTime(10300);a.snap(state({...crash,bet:100,bet_status:'cashed_out',payout:125,balance:1025}));
b.setTime(710000);b.snap(state({...crash,bet:200,bet_status:'lost',balance:800}));
assert.equal(a.run('playing'),false);assert.equal(b.run('playing'),false);
assert.equal(a.get('mult').textContent,'3.25x');assert.equal(b.get('mult').textContent,'3.25x');
assert.equal(a.get('history').children.length,1);a.snap(state({...crash,server_time:1010.1,bet:100,bet_status:'cashed_out',payout:125,balance:1025}));assert.equal(a.get('history').children.length,1);
assert.equal(a.snap(state({...f,server_time:1010.2,bet:100,bet_status:'active',balance:900})),false);
a.frame(11500);b.frame(711200);assert.equal(a.run('bettingOpen'),false);assert.equal(a.run('playing'),false);
const second=state({round_id:2,server_time:1012,started_at:1015,balance:1025,history:crash.history});
a.setTime(12300);a.snap(second);assert.equal(a.get('countdown-number').textContent,'3');assert.equal(a.get('start').disabled,false);
assert.equal(a.snap(state({...crash,server_time:1012.1})),false);assert.equal(a.run('sharedRoundId'),2);
// Deadline passes with no state response: local countdown must not reopen.
a.setTime(15500);a.run('sharedCountdownTick()');assert.equal(a.get('start').disabled,true);
a.snap(state({...second,server_time:1014.95}));assert.equal(a.get('start').disabled,true);
a.run('sharedFailure(new Error("network"))');assert.equal(a.get('start').disabled,true);
a.snap(state({...second,round_id:3,server_time:1018,started_at:1021}));assert.equal(a.get('start').disabled,false);
// Regression: a delayed crash response cannot let the HUD or rocket
// exceed the last server-confirmed live coefficient (e.g. 6.50x, not 7x).
const delayed=createClient(1000);
delayed.snap(state({phase:'flight',server_time:1008,started_at:1003,multiplier:3.0}));
delayed.frame(1100);
assert.ok(delayed.run('mult')<3.0&&delayed.run('mult')>2.8);
delayed.setTime(1450);
delayed.snap(state({phase:'flight',server_time:1008.45,started_at:1003,multiplier:3.4}));
delayed.frame(1600);
assert.ok(delayed.run('mult')>=2.8&&delayed.run('mult')<=3.4);
delayed.frame(1900);
assert.ok(delayed.run('mult')>3.1&&delayed.run('mult')<=3.4);
delayed.setTime(2000);
delayed.snap(state({phase:'flight',server_time:1014,started_at:1003,multiplier:6.50}));
let prior=delayed.run('mult');
for(let t=2050;t<=10000;t+=50){
 delayed.frame(t);
 const value=delayed.run('mult');
 assert.ok(value>=prior-1e-10&&value<=6.50+1e-10);
 assert.ok(delayed.run('flightElapsed')<=delayed.run('elapsedForMultiplier(6.50)')+1e-8);
 prior=value;
}
assert.equal(delayed.get('mult').textContent,'6.50x');
delayed.snap(state({phase:'crashed',server_time:1014.3,started_at:1003,multiplier:6.54,crash_multiplier:6.54,
 history:[{round_id:1,multiplier:6.54}]}));
delayed.frame(10800);
assert.equal(delayed.get('mult').textContent,'6.54x');
assert.equal(delayed.get('history').children[0].textContent,'6.54x');
assert.ok(Math.abs(delayed.run('flightElapsed')-delayed.run('elapsedForMultiplier(6.54)'))<1e-8);
delayed.frame(11000);assert.equal(delayed.get('mult').textContent,'6.54x');
// Repeat for early, low crashes, the maximum, and direct joins.
for(const [live,stop] of [[1.00,1.01],[1.23,1.24],[2.99,3.00],[7.98,7.99]]){
 const x=createClient(1000);
 x.snap(state({phase:'flight',server_time:1004,multiplier:live}));
 x.frame(10000);assert.equal(x.get('mult').textContent,live.toFixed(2)+'x');
 x.snap(state({phase:'crashed',server_time:1005,multiplier:stop,crash_multiplier:stop,history:[{round_id:1,multiplier:stop}]}));
 x.frame(10800);
 assert.equal(x.get('mult').textContent,stop.toFixed(2)+'x');
 assert.equal(x.get('history').children[0].textContent,stop.toFixed(2)+'x');
}
// Jittered delivery: maintain positive movement on all animation frames
// during typical 450–650ms snapshot gaps, with no overshoot or backtracking.
const smooth=createClient(1000);
const mAt=t=>1.8333333333333333*Math.exp(t*.00012)-.8333333333333333;
let actualElapsed=1000,arrival=1000;
smooth.snap(state({phase:'flight',server_time:1004,multiplier:mAt(actualElapsed)}));
let previousElapsed=smooth.run('flightElapsed');
let previousSpeed=0;
for(const gap of [520,590,480,630,550,600,490,580]){
 for(let dt=16;dt<gap;dt+=16){
  smooth.frame(arrival+dt);
  const x=smooth.run('flightElapsed');
  assert.ok(x>previousElapsed,'animation paused during normal packet gap');
  assert.ok(x<=smooth.run('confirmedFlightElapsed')+1e-8,'visual went past confirmation');
  assert.ok(x-previousElapsed<60,'large per-frame jump');
  previousElapsed=x;
 }
 arrival+=gap;actualElapsed+=gap;
 smooth.setTime(arrival);
 smooth.snap(state({phase:'flight',server_time:1003+actualElapsed/1000,multiplier:mAt(actualElapsed)}));
}
smooth.frame(arrival+5000);
assert.ok(smooth.run('mult')<=mAt(actualElapsed)+1e-10);
const exact=mAt(actualElapsed+80);
smooth.snap(state({phase:'crashed',server_time:1003+(actualElapsed+80)/1000,multiplier:exact,crash_multiplier:exact,history:[{round_id:1,multiplier:exact}]}));
smooth.frame(arrival+5800);
assert.equal(smooth.get('mult').textContent,exact.toFixed(2)+'x');
assert.equal(smooth.get('history').children[0].textContent,exact.toFixed(2)+'x');
console.log('PASS client: common countdown/flight on different clocks, authoritative balances, separate wagers, stale packet rejection, crash/departure, history dedup, deadline and recovery, delayed crash snapshots and exact confirmed coefficients, smooth jittered flight');

for(const [live,stop] of [[1.05,1.12],[1.76,1.90],[2.65,2.95],[5.77,6.27],[7.20,7.99]]){
 const x=createClient(1000);
 x.snap(state({phase:'flight',server_time:1004,multiplier:live,bet:100,bet_status:'active',balance:900}));
 x.frame(1500);x.frame(1600);
 const old=x.run('mult'),oldText=x.get('mult').textContent;
 const result=state({phase:'crashed',server_time:1005,multiplier:stop,crash_multiplier:stop,bet:100,bet_status:'lost',balance:900,history:[{round_id:1,multiplier:stop}]});
 x.snap(result);
 assert.equal(x.get('cash').disabled,true);
 assert.equal(x.get('start').disabled,true);
 assert.equal(x.get('balance').textContent,'900.00');
 assert.ok(x.run('sharedFinish')!==null);
 assert.equal(x.get('mult').textContent,oldText);
 assert.equal(x.get('history').children.length,0);
 let last=old, steps=0;
 for(let time=1616;time<=2320;time+=16){
  if(time===1744){x.setTime(time);x.snap({...result,server_time:1005.1});}
  x.frame(time);
  const current=x.run('mult');
  assert.ok(current>=last-1e-10&&current<=stop+1e-10);
  if(current>last+1e-10)steps++;
  if(x.run('sharedFinish'))assert.equal(x.get('history').children.length,0);
  last=current;
 }
 assert.ok(steps>=5,'terminal multiplier still jumped');
 assert.equal(x.get('mult').textContent,stop.toFixed(2)+'x');
 assert.equal(x.get('history').children[0].textContent,stop.toFixed(2)+'x');
 assert.equal(x.run('playing'),false);
 assert.equal(x.run('sharedFinish'),null);
}
const interrupted=createClient(1000);
interrupted.snap(state({phase:'flight',server_time:1004,multiplier:5.77}));
interrupted.frame(1600);
interrupted.snap(state({phase:'crashed',server_time:1005,multiplier:6.27,crash_multiplier:6.27,history:[{round_id:1,multiplier:6.27}]}));
assert.ok(interrupted.run('sharedFinish'));
interrupted.snap(state({round_id:2,server_time:1006,started_at:1009,history:[{round_id:1,multiplier:6.27}]}));
interrupted.frame(2400);
assert.equal(interrupted.get('mult').textContent,'1.00x');
assert.equal(interrupted.get('history').children[0].textContent,'6.27x');
const joined=createClient(1000);
joined.snap(state({phase:'crashed',server_time:1005,multiplier:6.27,crash_multiplier:6.27,history:[{round_id:1,multiplier:6.27}]}));
assert.equal(joined.get('mult').textContent,'6.27x');
assert.equal(joined.get('history').children[0].textContent,'6.27x');
console.log('PASS video regression: smooth confirmed terminal flight, no early history, no cashout after server crash, exact final values, repeated snapshots and round change');

(async()=>{
 const x=createClient(1000);
 x.context.fetch=async (url,options)=>{
  assert.ok(url.endsWith('/api/shared/history'));
  assert.equal(options.headers.Authorization,'Bearer test');
  return {ok:true,json:async()=>({ok:true,items:[
   {round_id:5,started_at:1798880000,bet:100,status:'cashed_out',multiplier:2.15,net:115},
   {round_id:4,started_at:1798879990,bet:50,status:'lost',multiplier:1.38,net:-50}
  ],next_before:null})};
 };
 x.run('openMyGames()');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(x.get('my-games-overlay').hidden,false);
 assert.equal(x.get('my-games-rows').children.length,2);
 const [win,loss]=x.get('my-games-rows').children;
 assert.equal(win.children[1].textContent,'2.15x');
 assert.equal(win.children[2].textContent,'+115.00');
 assert.equal(loss.children[2].textContent,'-50.00');
 assert.ok(loss.children[2].className.includes('loss'));
 assert.equal(x.get('my-games-more').hidden,true);
 x.run('closeMyGames()');
 assert.equal(x.get('my-games-overlay').hidden,true);
 assert.equal(x.get('.panel').inert,false);
 assert.equal(x.run('sharedMode'),true);
 console.log('PASS personal history sheet, authenticated request, real row values, close without touching rounds');
})().catch(err=>{console.error(err);process.exitCode=1;});
