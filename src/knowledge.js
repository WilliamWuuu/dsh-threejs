// Local vocabulary shared by the planning tool and the geometry inspector.
// Matching a word is evidence for review, never proof that a request was met.
const vocabulary = {
  nightstand:'床头柜|床边柜|nightstand|bedside table',
  mattress:'床垫|mattress', pillow:'枕头|枕芯|枕具|pillow|sleep pillow',
  blanket:'被子|盖毯|床被|毯子|blanket|duvet|throw|throw top',
  bed:'单人床|双人床|大床|床(?![头单罩架尾品垫])|bed|double bed|single bed',
  wardrobe:'衣柜|衣橱|wardrobe|closet', shelf:'书架|书柜|bookshelf|bookcase',
  table:'工作台|书桌|写字台|办公桌|木桌|餐桌|桌子|长桌|desk|table|workbench|work table|writing desk|dining table',
  chair:'椅子|座椅|单椅|餐椅|办公椅|凳子|椅|chair|stool|desk chair|armchair',
  lamp:'台灯|桌灯|阅读灯|desk lamp|table lamp|reading lamp',
  notebook:'笔记本(?!电脑)|记事本|journal|notebook',
  sofa:'沙发|sofa|couch', coffeeTable:'茶几|coffee table',
  window:'窗户|窗边|窗前|窗旁|窗子|落地窗|window',
  monitor:'显示器|电脑屏幕|monitor', tv:'电视(?!柜)|tv|television',
  fridge:'冰箱|fridge|refrigerator', sink:'水槽|洗手池|水池|洗手盆|sink',
  stove:'炉灶|灶台|燃气灶|stove|cooktop', toilet:'马桶|坐便器|toilet',
  tree:'树木|大树|松树|树(?![叶枝干])|tree|pine',
  rock:'岩石|石块|巨石|rock|boulder', river:'河流|小河|溪流|小溪|river|stream',
  bridge:'桥梁|木桥|石桥|小桥|桥|bridge'
}

const profiles = [
  ['bedroom',/卧室|卧房|\bbedroom\b/i,['bed','pillow'],'Leave a usable side of the bed open. Shape the pillow around mattress contact and finish exposed bedding edges.'],
  ['study',/书房|家庭办公室|\b(?:study room|home office|study)\b/i,['table','chair'],'Pair seat and work surface, leave pull-out room and place task lighting beside the writing area.'],
  ['living',/客厅|起居室|\bliving room\b/i,['sofa'],'Arrange seating around the focal point while keeping the approach open. Model cushions, seams and feet separately.'],
  ['dining',/餐厅|用餐区|\bdining (?:room|area)\b/i,['table','chair'],'Space chairs at usable edges of the dining table and leave room to pull them out.'],
  ['kitchen',/厨房|\bkitchen\b/i,['sink','stove'],'Plan separate washing, preparation and cooking areas. Leave clearance at appliance fronts.'],
  ['bathroom',/卫生间|洗手间|\bbathroom\b/i,['sink','toilet'],'Leave working space in front of fixtures and check door clearance.'],
  ['forest',/森林|树林|\bforest\b/i,['tree'],'Vary trunk diameter, branch silhouette, canopy height and spacing. Check ground contact.']
]

// Match longer phrases before their components ("bedside table", "desk lamp").
const terms = Object.entries(vocabulary).flatMap(([role,list])=>list.split('|').map(term=>({role,term})))
  .sort((a,b)=>b.term.split('(')[0].length-a.term.split('(')[0].length)
const matcher = new RegExp(terms.map(({term})=>/[a-z]/.test(term) ? '(\\b'+term+'(?:s|es)?\\b)' : '('+term+')').join('|'),'gi')
export const aliases = Object.fromEntries([
  ...terms.map(({role,term})=>[term.split('(')[0],role]),
  ...Object.keys(vocabulary).map(role=>[role.toLowerCase(),role]),
  ['desk light','lamp'],['office chair','chair'],['work desk','table']
])
const numbers={'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10,
  one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10}
const quantity=/(?:^|[^\d一二两三四五六七八九十.])(\d{1,3}|[一二两三四五六七八九十]|\b(?:one|two|three|four|five|six|seven|eight|nine|ten))\s*(?:张|把|个|盏|本|台|棵|座|块|条|扇|只)?\s*(?:(?:木质|红色|蓝色|白色|黑色|绿色|小型|大型|wooden|red|blue|green|white|black|small|large)\s*)?$/i

export function analyzeRequest(text) {
  const request=text.slice(0,8192).toLowerCase()
  const active=profiles.filter(([,pattern])=>pattern.test(request))
  const expected=new Map()
  let lastEnd=0, lastNegative=false
  for (const match of request.matchAll(matcher)) {
    const role=terms[match.slice(1).findIndex(Boolean)].role
    const before=request.slice(Math.max(0,match.index-40),match.index)
    const count=before.match(quantity)?.[1]
    const negative=/(?:不要|没有|不需要|不放|移除|去掉|不含|禁止|不摆|不设|无需|无|\b(?:no|without|exclude|remove|omit)\b)(?:放置|摆放|添加|任何|一张|一把|一个|\s+any|\s+a)?\s*$/i.test(before) ||
      (lastNegative && /^(?:和|或|以及|、|跟|and|or)$/.test(request.slice(lastEnd,match.index).trim()))
    lastNegative=negative
    lastEnd=match.index+match[0].length
    const exact=negative?0:count ? numbers[count] ?? Number(count) : undefined
    const prior=expected.get(role)
    if (prior && exact===undefined) continue
    expected.set(role,{role,source:'explicit',...(exact===undefined ? {min:1} : {exact})})
  }
  const bare=/空房|空的|空荡|空(?:卧室|书房|客厅|餐厅|厨房|卫生间)|毛坯|无家具|没有家具|不要家具|只要|只放|仅有|\b(?:empty|unfurnished|bare|only|without furniture)\b/i.test(request)
  if (!bare) for (const [, ,needs] of active) for (const role of needs) {
    if (expected.has(role) || (role==='pillow' && expected.get('bed')?.exact===0) ||
        (role==='chair' && /站立|站姿|standing desk/i.test(request))) continue
    expected.set(role,{role,source:'inferred',min:1})
  }
  return {profiles:active.map(([name])=>name),expected:[...expected.values()],guidance:bare?[]:active.filter(([, ,needs])=>needs.every(role=>{
    const rule=expected.get(role)
    return rule && rule.exact!==0
  })).map(row=>row[3])}
}
