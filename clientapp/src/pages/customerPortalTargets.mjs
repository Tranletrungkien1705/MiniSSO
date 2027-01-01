// Customer route only. Exact origins from the existing customer page + native
// Seeder/appEdgeRouter. These are source-known, NOT live health/ownership proof.
const renderOrigins = Object.freeze({
  ministamp:Object.freeze(['https://ministamp-adcz.onrender.com']),
  minitrace:Object.freeze(['https://minitrace-pfb4.onrender.com']),
  minitvan:Object.freeze(['https://minitvan.onrender.com','https://minitvan-tk.onrender.com']),
  qinvoicelite:Object.freeze(['https://qinvoicelite.onrender.com']),
  minicontract:Object.freeze(['https://minicontract-512u.onrender.com']),
  minimobile:Object.freeze(['https://minimobile-v2.onrender.com','https://minimobile-tk.onrender.com']),
  miniloyalty:Object.freeze(['https://miniloyalty-28im.onrender.com']),
  minicskh:Object.freeze(['https://minicskh-2afa.onrender.com']),
  macroflowatlas:Object.freeze(['https://macroflowatlas.onrender.com'])
})
const slugs=Object.freeze(Object.keys(renderOrigins))
const known=slug=>Object.hasOwn(renderOrigins,slug)
const vercel=slug=>'https://vinacore-'+slug+'.vercel.app'
const held=Object.freeze({kind:'held',origin:null})
const record=(kind,origin)=>Object.freeze({kind,origin})
const snapshot=(kind,targets={})=>Object.freeze({kind,targets:Object.freeze(targets)})

export function customerCatalogueLoading(){return snapshot('loading')}
function fallbackCatalogue(){
  return snapshot('network-error',Object.fromEntries(slugs.map(slug=>[slug,record('fallback',vercel(slug))])))
}
function rootOrigin(raw){
  if(typeof raw!=='string'||!/^https:\/\/[a-z0-9.-]+\/?$/.test(raw))return null
  try{
    const url=new URL(raw), exact=raw.endsWith('/')?raw.slice(0,-1):raw
    return url.origin===exact&&url.pathname==='/'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash?exact:null
  }catch{return null}
}
export function customerCatalogue(rows){
  if(!Array.isArray(rows))return snapshot('invalid')
  const matched=Object.fromEntries(slugs.map(slug=>[slug,[]]))
  for(const row of rows){
    if(!row||typeof row!=='object'||Array.isArray(row)||typeof row.slug!=='string'||!row.slug.trim())return snapshot('invalid')
    // Normalize only to detect malformed aliases/duplicates, never to route.
    const slug=row.slug.toLowerCase().replace(/[^a-z0-9]/g,'')
    if(known(slug))matched[slug].push(row)
  }
  const targets=Object.fromEntries(slugs.map(slug=>{
    const list=matched[slug]
    if(list.length!==1)return [slug,held]
    const row=list[0]
    if(row.slug!==slug||!['Customer','Both'].includes(row.portalScope)||!['vercel','render'].includes(row.preferredHost))return [slug,held]
    const selected=rootOrigin(row.url),edge=rootOrigin(row.vercelUrl),render=rootOrigin(row.renderUrl)
    if(!selected||edge!==vercel(slug)||!renderOrigins[slug].includes(render)||selected!==(row.preferredHost==='vercel'?edge:render))return [slug,held]
    return [slug,record('ready',selected)]
  }))
  return snapshot('ready',targets)
}
// Same-origin, read-only, one request. HTTP failure/invalid JSON HOLD; only a
// rejected transport may expose static root links, never code-forwarding.
export async function readCustomerCatalogue({signal,fetchImpl=globalThis.fetch}={}){
  let response
  try{
    response=await fetchImpl('/api/v1/portal/apps?scope=customer',{
      method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',_vcRefreshRetried:true,
      headers:{'Content-Type':'application/json'},signal
    })
  }catch{return signal?.aborted?snapshot('invalid'):fallbackCatalogue()}
  if(!response?.ok){
    // Release the rejected response stream without reading its body. This is best-effort:
    // cancellation failure or a pending cancellation must not delay or change HTTP HOLD.
    try{void Promise.resolve(response?.body?.cancel()).catch(()=>{})}catch{}
    return snapshot('http-error')
  }
  try{return customerCatalogue(await response.json())}catch{return snapshot('invalid')}
}
// Fixed existing routes only. No paths from untrusted catalogue or user input.
const actions=Object.freeze({
  stamp:Object.freeze(['ministamp','/#/Verify']),
  trace:Object.freeze(['minitrace','/Trace']),
  invoice:Object.freeze(['minitvan','/#/lookup']),
  invoiceBusiness:Object.freeze(['qinvoicelite','']),
  contract:Object.freeze(['minicontract','/#/esign-portal']),
  mobile:Object.freeze(['minimobile','']),
  loyalty:Object.freeze(['miniloyalty','']),
  support:Object.freeze(['minicskh','/#/portal']),
  video:Object.freeze(['minicskh','/#/meeting']),
  atlas:Object.freeze(['macroflowatlas',''])
})
export function customerDestination(catalogue,action){
  if(!Object.hasOwn(actions,action))return null
  const [slug,path]=actions[action],target=catalogue?.targets?.[slug]
  if(catalogue?.kind==='ready'&&target?.kind==='ready')return Object.freeze({kind:'ready',href:target.origin+path})
  if(catalogue?.kind==='network-error'&&target?.kind==='fallback')return Object.freeze({kind:'fallback',href:target.origin})
  return null
}
const modes=Object.freeze({
  warranty:Object.freeze(['stamp','code']),trace:Object.freeze(['trace','code']),
  invoice:Object.freeze(['invoice',null]),faq:Object.freeze(['support','q'])
})
export function customerLookup(catalogue,mode,rawCode){
  if(catalogue?.kind!=='ready'||!Object.hasOwn(modes,mode))return null
  const [action,param]=modes[mode],target=customerDestination(catalogue,action)
  if(target?.kind!=='ready')return null
  const code=String(rawCode||'').trim()
  try{
    const href=code&&param?target.href+'?'+param+'='+encodeURIComponent(code):target.href
    return Object.freeze({href,clipboardText:mode==='invoice'&&code?code:null})
  }catch{return null}
}
