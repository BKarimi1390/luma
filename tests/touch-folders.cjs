const { chromium,devices }=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const url=process.env.URL||'http://127.0.0.1:5798/'
const dir=fs.mkdtempSync(path.resolve(process.env.TMPDIR||require('os').tmpdir(),'LumaTest-'))
const labels=['Tehran','Shiraz']
for (const [i,label] of labels.entries()){
 const album=path.join(dir,label)
 fs.mkdirSync(album)
 fs.copyFileSync('public/sessions/'+(i+1)+'.mp3',path.join(album,'Song.mp3'))
 fs.writeFileSync(path.join(album,'Song.lrc'),'[00:00.00]'+label)
}
;(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
 try{
 for (const [device,native] of [['iPhone 13',false],['Pixel 5',true]]){
 const ctx=await b.newContext({...devices[device]})
 const p=await ctx.newPage(),errs=[]
 p.setDefaultTimeout(12500)
 p.on('pageerror',e=>errs.push(e.message))
 if(native){
   await p.addInitScript(()=>window.LumaFolders={
     choose(){window.dispatchEvent(new CustomEvent('luma-tree',{detail:'ready'}))},
     release(){window.released=true}
   })
   const paths=labels.flatMap(x=>[x+'/Song.mp3',x+'/Song.lrc'])
   await p.route('**/_folder/*',r=>{
     const id=r.request().url().split('/').pop()
     return id==='list'?r.fulfill({json:paths.map(x=>'Mobile/'+x)}):r.fulfill({path:path.join(dir,paths[Number(id)])})
   })
 }
 await p.goto(url)
 await p.waitForSelector('nav.dock')
 await p.evaluate(()=>document.fonts.ready)
 const touch=await ctx.newCDPSession(p)
 const frame=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(0)))))
 const nav=p.locator('nav.dock')
 const button=name=>p.getByRole('button',{name,exact:true}).first()
 const click=async n=>nav.locator('button').nth(n).tap()
 const start=await nav.boundingBox()
 const shape=()=>p.evaluate(()=>['nav','.logo','main'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x,r.y,r.width]}))
 const layout=await shape()
 await button('Play').tap()
 await p.waitForFunction(()=>window.__lumaEngine.currentTime>.25)
 if(process.env.PICS&&!native){
   await button('Full screen').tap()
   const d=p.locator('dialog')
   await d.getByRole('button',{name:'Waves',exact:true}).click()
   for (const mode of ['Flow','Scope','Mirror','Stars','Spectrum']){
     await d.getByRole('button',{name:mode,exact:true}).click()
     await p.waitForTimeout(420)
     await d.locator('.wave').screenshot({path:process.env.PICS+'/'+mode+'.png'})
   }
   await d.getByRole('button',{name:'Close',exact:true}).click()
 }
 for (const lang of ['en','fa']){
   await p.evaluate(lang=>window.__lumaStore.getState().setPrefs({language:{lang}}),lang)
   await frame()
   const initial=await shape()
   for(const i of [1,2,3,2,0,3,1,0]){
     await click(i);await frame()
     assert.equal(await nav.locator('button').nth(i).getAttribute('aria-current'),'page')
     assert.deepEqual(await shape(),initial)
   }
   const event=(type,x)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x,y:start.y+30}]})
   const move=async (v)=>event('touchMove',start.x+6+(start.width-12)*v)
   await event('touchStart',start.x+start.width*.5)
   await move(.83);await event('touchCancel')
   await frame();assert.equal(await nav.locator('button').first().getAttribute('aria-current'),'page')
   assert.equal(await nav.evaluate(n=>n.classList.contains('held')),false)
   const rtl=lang==='fa'
   const from=rtl?.875:.125
   await event('touchStart',start.x+6+(start.width-12)*from)
   for(let j=1;j<=9;j++){
     const v=from+(rtl?-1:1)*j/12
     await move(v);await frame()
     const lens=await nav.locator('.lens').boundingBox()
     const error=Math.abs(lens.x+lens.width/2-(start.x+6+(start.width-12)*v))
     assert(error<1.6,'lens deviation: '+error)
     assert.equal(await nav.locator('button').first().getAttribute('aria-current'),'page')
   }
   await event('touchEnd',0);await frame()
   assert.equal(await nav.locator('button').last().getAttribute('aria-current'),'page')
   await click(0)
   console.log(device,lang,'stable geometry, drag, cancel + release OK')
 }
 await p.evaluate(()=>window.__lumaStore.getState().setPrefs({language:{lang:'en'}}))
 await button('Add music').tap()
 const pick=p.getByText('Import a folder',{exact:true})
 if(native)await pick.tap()
 else{
   const [chooser]=await Promise.all([p.waitForEvent('filechooser'),pick.tap()])
   assert(await chooser.element().evaluate(e=>e.webkitdirectory))
   await chooser.setFiles(dir)
 }
 await p.waitForFunction(()=>window.__lumaStore.getState().tracks.length===12&&!window.__lumaStore.getState().scan)
 if(native)await p.waitForFunction(()=>window.released)
 await p.waitForFunction(()=>navigator.serviceWorker.controller!==null)
 await ctx.setOffline(true)
 await p.reload({waitUntil:'domcontentloaded'})
 await p.waitForSelector('nav')
 const saved=await p.evaluate(async()=>{
  const tracks=window.__lumaStore.getState().tracks.filter(t=>t.path?.endsWith('Song.mp3'))
  const db=await new Promise(r=>{const q=indexedDB.open('luma-audio');q.onsuccess=()=>r(q.result)})
  const get=(s,k)=>new Promise(r=>{const q=db.transaction(s).objectStore(s).get(k);q.onsuccess=()=>r(q.result)})
  const out=[]
  for(const t of tracks)out.push([t.path,await get('misc',t.lrcKey),(await get('files',t.storage.fileKey)).size])
  db.close()
  return out
 })
 assert.equal(saved.length,2)
 for(const label of labels){const [,words,size]=saved.find(([p])=>p.includes(label));assert.equal(words,'[00:00.00]'+label);assert(size>1000)}
 await click(1)
 await p.locator('.trackmain').first().click()
 await p.waitForFunction(()=>window.__lumaEngine.currentTime>.18&&!window.__lumaEngine.el.paused)
 assert.deepEqual(errs,[])
 console.log(device,native?'simulated native tree':'browser directory','two nested MP3s + LRC, offline persistence and playback OK')
 await ctx.close()
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
