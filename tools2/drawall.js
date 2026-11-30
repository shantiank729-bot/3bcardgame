// すべての マップを ひると よるで いちど えがいて、 エラーが でないか しらべる
const {chromium}=require('playwright');
(async()=>{
  const b=await chromium.launch(); const p=await b.newPage();
  p.on('pageerror',e=>console.log('PAGEERR',e.message));
  await p.goto('file://'+require('path').resolve(__dirname,'../rpg2.html')); await p.waitForTimeout(800);
  const bad=await p.evaluate(()=>{handlers.length=0; newGame('ソラ'); S.party.push(mkMember('mio','ミオ',5,{}),mkMember('garm','ガルム',5,{})); S.guest={name:'ろうじん',pal:'sage'}; mode='field'; const out=[];
    for(const id of Object.keys(MAPS)) for(const t of [.3,.8]){ try{S.map=id; S.time=t; const e=MAPS[id].entry||[5,5]; P.x=e[0]; P.y=e[1]; trail=[{x:P.x,y:P.y+1},{x:P.x,y:P.y+2}]; loadNPCs(); drawField(performance.now());}catch(err){out.push(id+' t'+t+': '+err.message);} }
    return out;});
  console.log(bad.length+' errors'); console.log(bad.slice(0,30).join('\n')); await b.close();
})();
