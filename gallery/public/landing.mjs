import { makeKnot } from './knot.mjs'

const $ = selector => document.querySelector(selector)
const turn = makeKnot($('#knot'))
const ribbon = $('.ribbon div')
const star = '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="4"><path d="M12 0v24M0 12h24M3.5 3.5l17 17m0-17-17 17"/></svg>'
ribbon.innerHTML = ['THREE.JS','DEEPSEEK HARNESS','LIVE PREVIEW','CAMERA CONTROLS','SCENE EDITING','PNG EXPORT']
  .map(word=>star+'<span>'+word+'</span>').join('').repeat(4)

const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const hero = $('.hero'), orbit = $('.orbit'), guide = $('.guide')
const lines = document.querySelectorAll('h1 span')
const clamp = x => Math.min(1,Math.max(0,x))
let frame
function animate() {
  frame=0
  const height = innerHeight
  const heroRect = hero.getBoundingClientRect()
  const guideRect = guide.getBoundingClientRect()
  const progress = reduced.matches ? 0 : clamp(scrollY/(heroRect.bottom+scrollY))
  const reveal = reduced.matches ? 0 : clamp((guideRect.top-height*.65)/(height*.35))
  turn(progress)
  lines[0].style.transform = 'translateX('+(-10*progress)+'%)'
  lines[1].style.transform = 'translateX('+(9*progress)+'%)'
  orbit.style.transform = 'rotate('+(-70*progress)+'deg) scale('+(1-.28*progress)+')'
  ribbon.style.transform = 'translateX('+(-40-550*progress)+'px)'
  for (const [i,article] of Array.from(guide.children).entries()) {
    article.style.transform = 'translateY('+(reveal*(i?70:36))+'px) rotate('+((i?2:-2)*reveal)+'deg)'
    article.style.opacity = 1-.65*reveal
  }
}
function schedule() {
  if(!frame) frame=requestAnimationFrame(animate)
}
window.addEventListener('scroll',schedule,{passive:true})
reduced.addEventListener('change',schedule)
new ResizeObserver(schedule).observe(document.body)
schedule()

const notice = $('#notice')
let clear
for(const button of document.querySelectorAll('.copy')) {
  const original = button.innerHTML
  let reset
  button.onclick=async()=>{
    const sample=button.previousElementSibling
    const en=document.documentElement.lang==='en'
    try {
      await navigator.clipboard.writeText(sample.textContent)
      button.classList.add('done')
      button.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m4 12 5 5L20 6"/></svg>'
      notice.textContent=en?'Copied':'已复制'
      clearTimeout(reset)
      reset=setTimeout(()=>{button.innerHTML=original;button.classList.remove('done')},1800)
    } catch {
      const range=document.createRange()
      range.selectNodeContents(sample)
      const selection=window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      notice.textContent=en?'Text selected. Copy it manually.':'已选中文本，请手动复制。'
    }
    clearTimeout(clear)
    clear=setTimeout(()=>{notice.textContent=''},2600)
  }
}
