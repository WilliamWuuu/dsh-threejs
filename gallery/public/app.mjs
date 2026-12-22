import { worlds } from './worlds.mjs'
import briefs from './briefs.mjs'

const $ = s => document.querySelector(s)
const index = id => Math.max(0, worlds.findIndex(w=>w.id===id))
const viewer = !!document.body.dataset.id
let selected = index(viewer ? document.body.dataset.id : location.hash.slice(1))
let en = false
try { en = localStorage.getItem('dsh-lang')==='en' } catch {}
const t = (zh, english) => en ? english : zh
const paths = {
  arrow:'M3 12h18m-7-7 7 7-7 7',back:'M21 12H3m7-7-7 7 7 7',out:'M6 18 18 6M6 6h12v12',
  code:'m7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16',
  expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  download:'M12 3v13m-5-5 5 5 5-5M3 15v6h18v-6',
  close:'M5 5l14 14M19 5 5 19', quality:'M20 3C18 6 4 3 4 14a7 7 0 0 0 7 7C21 21 20 8 20 3ZM3 22l12-12',
  git:'M9 22v-3c-3.8 1.2-4-2-5-2.5M15 22v-3.6c0-1-.3-1.5-.7-2 3-.3 6.2-1.5 6.2-6.3 0-1.4-.5-2.5-1.4-3.5.2-.7.5-2-.2-3.6-1.3-.2-3.6 1.1-4 1.4a12 12 0 0 0-5.8 0C8.7 4.1 6.4 2.8 5.1 3c-.7 1.6-.4 2.9-.2 3.6a5 5 0 0 0-1.4 3.5c0 4.8 3.2 6 6.2 6.3-.4.5-.7 1-.7 2V22'
}
const dialog = document.createElement('dialog')
dialog.setAttribute('aria-labelledby','briefTitle')
dialog.innerHTML = `<button id="close" data-zh="关闭" data-en="Close"><i data-icon="close"></i></button>
<small id="spec"></small><h2 id="briefTitle"></h2><p id="tip"></p>
<h3 data-zh="提示词摘要 · 来自工程简报" data-en="Prompt summary · Original project brief (Chinese)"></h3>
<textarea readonly aria-labelledby="briefTitle"></textarea>
<div class="actions"><button class="primary" id="copy"></button>
<a id="source" download><i data-icon="download"></i><span data-zh="下载工程" data-en="Source ZIP"></span></a></div>`
document.body.append(dialog)
for (const icon of document.querySelectorAll('i[data-icon]')) {
  icon.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[icon.dataset.icon]}"/></svg>`
}
function translate(){
  document.documentElement.lang=t('zh-CN','en')
  for (const el of document.querySelectorAll('[data-zh]')) {
    const label=t(el.dataset.zh,el.dataset.en)
    if (el.children.length) {
      el.setAttribute('aria-label',label)
      el.title=label
    } else {
      el.textContent=label
      if(el.parentElement.matches('a,button')){
        el.parentElement.title=label
        el.parentElement.setAttribute('aria-label',label)
      }
    }
  }
}
translate()
$('.brief').onclick = () => {
  const w = worlds[selected], b = briefs[w.id]
  $('#spec').textContent = 'DSH THREE.JS  '+b.version+'   /   '+b.views+t(' 个机位',' VIEWS')
  $('#briefTitle').textContent=w.title
  $('#tip').textContent=t(...w.tip)
  $('textarea').value=b.text
  $('#copy').textContent=t('复制摘要','Copy summary')
  $('#source').href=(viewer?'../':'./')+'downloads/'+w.id+'.zip'
  dialog.showModal()
}
$('#close').onclick=()=>dialog.close()
dialog.onclick=e=>{if(e.target===dialog && !dialog.matches(':hover')) dialog.close()}
$('#copy').onclick=async()=>{
  try {
    await navigator.clipboard.writeText($('textarea').value)
    $('#copy').textContent=t('已复制','Copied')
  } catch {
    $('textarea').select()
    $('#copy').textContent=t('已选中，请手动复制','Selected · copy manually')
  }
}

function gallery(){
  const strip=$('#strip'), backdrops=$('#backdrops')
  for(const [n,w] of worlds.entries()){
    const img=new Image()
    img.src='./images/'+w.id+'.webp'
    img.alt=''
    backdrops.append(img)
    const button=document.createElement('button')
    button.innerHTML='<b>0'+(n+1)+'</b><span></span>'
    button.prepend(img.cloneNode())
    button.onclick=()=>select(n)
    strip.append(button)
  }
  function select(n){
    selected=(n+worlds.length)%worlds.length
    const w=worlds[selected]
    document.body.style.setProperty('--accent',w.color)
    $('#lang').textContent=t('EN','中文')
    $('#lang').setAttribute('aria-label',t('Switch to English','切换到中文'))
    $('#enter').href='./'+w.id+'/'
    $('#current').textContent='0'+(selected+1)
    $('#meta').textContent=t(...w.category)+'  /  '+t(...w.name)
    $('h1').innerHTML=w.lines[0]+'<br><em>'+w.lines[1]+'</em>'
    $('#desc').textContent=t(...w.desc)
    document.title=w.title+' · DSH Three.js '+t('作品馆','Gallery')
    worlds.forEach((item,i)=>{
      const button=strip.children[i]
      button.setAttribute('aria-pressed',String(selected===i))
      button.querySelector('span').textContent=t(...item.name)
      backdrops.children[i].classList.toggle('active',selected===i)
    })
    if(location.hash || selected) history.replaceState(null,'','#'+w.id)
  }
  select(selected)
  $('#prev').onclick=()=>select(selected-1)
  $('#next').onclick=()=>select(selected+1)
  $('#lang').onclick=()=>{
    en=!en
    try { localStorage.setItem('dsh-lang',en?'en':'zh') } catch {}
    translate()
    select(selected)
  }
  window.addEventListener('keydown',e=>{
    if(dialog.open || e.altKey || e.ctrlKey || e.metaKey) return
    if(e.key==='ArrowLeft') select(selected-1)
    if(e.key==='ArrowRight') select(selected+1)
  })
  let touch
  document.addEventListener('touchstart',e=>{touch=e.touches[0]}, {passive:true})
  document.addEventListener('touchend',e=>{
    if(dialog.open || !touch) return
    const dx=e.changedTouches[0].clientX-touch.clientX, dy=e.changedTouches[0].clientY-touch.clientY
    if(Math.abs(dx)>55 && Math.abs(dx)>Math.abs(dy)*2) select(selected-Math.sign(dx))
    touch=null
  })
  if(!matchMedia('(prefers-reduced-motion:reduce)').matches) atmosphere()
}

// The landing page uses the original screenshots, with lightweight rain and drifting motes.
function atmosphere(){
  const canvas=$('#weather'), ctx=canvas.getContext('2d')
  const particles=Array.from({length:145},()=>[Math.random(),Math.random(),Math.random()])
  function resize(){canvas.width=innerWidth; canvas.height=innerHeight}
  resize()
  window.addEventListener('resize',resize)
  let last=0
  function tick(time){
    requestAnimationFrame(tick)
    if(time-last<33 || document.hidden || dialog.open) return
    last=time
    const w=canvas.width,h=canvas.height
    ctx.clearRect(0,0,w,h)
    for(const [a,b,r] of particles){
      const rain=selected===0
      const v=(b+time*(.5+r)*(rain ? .0009 : -.000036))%1
      const y=((v+1)%1)*(h+40)-20
      const x=rain ? a*(w+100)-.11*y : a*w+15*Math.sin(time*.001+b*320)
      if(rain){
        ctx.strokeStyle='rgba(191,227,255,'+(.04+.22*r)+')'
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-1.6*r,y+15*r);ctx.stroke()
      }else{
        ctx.fillStyle=selected===1?'#fffce58c':'#ffd08cb5'
        ctx.beginPath();ctx.arc(x,y,1.6*r,0,Math.PI*2);ctx.fill()
      }
    }
  }
  requestAnimationFrame(tick)
}

function launch(){
  const frame=$('iframe'), w=worlds[selected], fallback=$('#fallback')
  document.body.style.setProperty('--accent', w.color)
  fallback.style.backgroundImage='linear-gradient(#05081188,#050811f0),url(../images/'+w.id+'.webp)'
  const power=$('#savePower')
  let eco=false
  power.setAttribute('aria-pressed','false')
  power.disabled=true
  power.onclick=()=>{
    eco=!eco
    frame.contentWindow.studio.setGalleryEco(eco)
    power.setAttribute('aria-pressed',String(eco))
  }
  const screen=$('#screen')
  if(!document.fullscreenEnabled) screen.hidden=true
  screen.onclick=async()=>{
    if(document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }
  document.onfullscreenchange=()=>{
    const label=document.fullscreenElement?t('退出全屏','Exit fullscreen'):t('全屏','Fullscreen')
    screen.title=label
    screen.setAttribute('aria-label',label)
  }
  $('#retry').onclick=()=>location.reload()
  const fail=()=>{fallback.hidden=false;power.disabled=true}
  frame.onload=()=>{
    const deadline=Date.now()+150000
    const wait=setInterval(()=>{
      const win=frame.contentWindow
      if(win.studio?.setGalleryEco){
        clearInterval(wait)
        power.disabled=false
        win.document.querySelector('canvas').addEventListener('webglcontextlost',fail)
      } else if(win.document.querySelector('#err')?.textContent.trim() || Date.now()>deadline){
        clearInterval(wait)
        fail()
      }
    },300)
  }
  frame.src='./scene/?hud=1'
}
if(viewer) launch()
else gallery()
