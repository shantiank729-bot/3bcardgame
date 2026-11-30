const {chromium}=require('playwright');
(async()=>{
  const b=await chromium.launch(); const p=await b.newPage({viewport:{width:820,height:760}});
  p.on('pageerror',e=>console.log('PAGEERR',e.message));
  await p.goto('file://'+require('path').resolve(__dirname,'../rpg2.html')); await p.waitForTimeout(800);
  await p.evaluate(async()=>{__rpg.setFast(true); await __rpg.beginStory('ソラ'); document.querySelectorAll('.menu,.title').forEach(e=>e.remove()); __rpg.setFast(false);});
  for(const [t,n] of [[.8,'night'],[.3,'day']]){
    await p.evaluate(t=>{const R=__rpg; R.S.map='world'; R.S.veh='ship'; R.P.x=129; R.P.y=95; R.S.time=t; R.loadNPCs(); document.getElementById('msg').hidden=true;},t);
    await p.waitForTimeout(500); await p.locator('#screen').screenshot({path:`${process.argv[2]}/ghost_${n}.png`});
  }
  await b.close();
})();
