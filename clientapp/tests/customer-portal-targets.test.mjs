import test from 'node:test'
import assert from 'node:assert/strict'
import { customerCatalogue, customerCatalogueLoading, readCustomerCatalogue, customerDestination, customerLookup } from '../src/pages/customerPortalTargets.mjs'
const edge=slug=>'https://vinacore-'+slug+'.vercel.app'
const render={ministamp:'https://ministamp-adcz.onrender.com',minitrace:'https://minitrace-pfb4.onrender.com',
  minitvan:'https://minitvan.onrender.com',qinvoicelite:'https://qinvoicelite.onrender.com',
  minicontract:'https://minicontract-512u.onrender.com',minimobile:'https://minimobile-v2.onrender.com',
  miniloyalty:'https://miniloyalty-28im.onrender.com',minicskh:'https://minicskh-2afa.onrender.com',macroflowatlas:'https://macroflowatlas.onrender.com'}
const row=(slug,host='vercel',overrides={})=>({slug,portalScope:'Both',preferredHost:host,
  url:host==='render'?render[slug]:edge(slug),vercelUrl:edge(slug),renderUrl:render[slug],...overrides})
const target=(rows,action='stamp')=>customerDestination(customerCatalogue(rows),action)
const all=()=>Object.keys(render).map(slug=>row(slug))
const no=(rows,action='stamp')=>assert.equal(target(rows,action),null)

test('loading / malformed response / missing slug HOLD',()=>{
  assert.equal(customerDestination(customerCatalogueLoading(),'stamp'),null)
  assert.equal(customerLookup(customerCatalogueLoading(),'warranty','SYNTH'),null)
  for(const rows of [null,{},'bad',[null],[{}],[]])no(rows)
})
test('all known actions retain fixed old destination paths',()=>{
  const catalog=customerCatalogue(all())
  const paths={stamp:['ministamp','/#/Verify'],trace:['minitrace','/Trace'],invoice:['minitvan','/#/lookup'],
    invoiceBusiness:['qinvoicelite',''],contract:['minicontract','/#/esign-portal'],mobile:['minimobile',''],
    loyalty:['miniloyalty',''],support:['minicskh','/#/portal'],video:['minicskh','/#/meeting'],atlas:['macroflowatlas','']}
  for(const [action,[slug,path]] of Object.entries(paths))
    assert.deepEqual(customerDestination(catalog,action),{kind:'ready',href:edge(slug)+path})
  assert.equal(customerDestination(catalog,'constructor'),null)
})
test('explicit Render selection is immutable, never overwritten by health history',()=>{
  const source=row('ministamp','render',{lastHealthStatus:'anything'})
  const catalog=customerCatalogue([source]);source.url=edge('ministamp');source.preferredHost='vercel'
  assert.equal(customerDestination(catalog,'stamp').href,render.ministamp+'/#/Verify')
  assert.ok(Object.isFrozen(catalog)&&Object.isFrozen(catalog.targets)&&Object.isFrozen(catalog.targets.ministamp))
  assert.equal(customerLookup(catalog,'warranty','A+B /?#').href,render.ministamp+'/#/Verify?code=A%2BB%20%2F%3F%23')
})
test('source-known historical aliases only when server-selected',()=>{
  for(const [slug,action,old] of [['minitvan','invoice','https://minitvan-tk.onrender.com'],['minimobile','mobile','https://minimobile-tk.onrender.com']]){
    assert.ok(target([row(slug,'render',{url:old,renderUrl:old})],action).href.startsWith(old))
    assert.ok(target([row(slug,'vercel',{renderUrl:old,lastHealthStatus:'FallbackRender'})],action).href.startsWith(edge(slug)))
  }
})
test('scope, missing fields, mismatch, untrusted configured origin HOLD',()=>{
  for(const overrides of [{portalScope:'Internal'},{portalScope:null},{preferredHost:'auto'},{preferredHost:'render'},
    {preferredHost:undefined},{url:undefined},{renderUrl:undefined},{vercelUrl:undefined},{vercelUrl:edge('minitrace')},
    {renderUrl:render.minitrace},{url:render.ministamp},{renderUrl:'https://untrusted.invalid'},{url:'https://untrusted.invalid'}])
    no([row('ministamp','vercel',overrides)])
  assert.equal(target([row('ministamp','vercel',{portalScope:'Customer'})]).href,edge('ministamp')+'/#/Verify')
})
test('strict root-only HTTPS, reject credentials, paths, query, fragment, port, disguised hosts',()=>{
  const good=edge('ministamp')
  for(const url of [good+'/route',good+'?',good+'#',good+'?code=SYNTH',good+'#fragment',good+':443',good+'.bad.invalid',
      good+'@bad.invalid','https://bad.invalid@'+good.slice(8),good.replace('https:','http:'),' '+good,good+' ',
      'HTTPS://'+good.slice(8),good.replace('.vercel.app','%2evercel.app'),good+'//',good+'\n'])no([row('ministamp','vercel',{url})])
  assert.equal(target([row('ministamp','vercel',{url:good+'/'})]).href,good+'/#/Verify')
})
test('duplicate exact or normalized aliases HOLD affected slug only',()=>{
  for(const slug of ['ministamp','MINISTAMP','mini-stamp',' ministamp ']){
    const c=customerCatalogue([row('ministamp'),row('minitrace'),{...row('ministamp'),slug}])
    assert.equal(customerDestination(c,'stamp'),null)
    assert.equal(customerDestination(c,'trace').href,edge('minitrace')+'/Trace')
  }
  no([{...row('ministamp'),slug:'MINISTAMP'}]);no([{slug:'alien',url:'https://bad.invalid'}])
})
test('lookup encodes exactly one query; invoice code only clipboard',()=>{
  const c=customerCatalogue(all())
  assert.deepEqual(customerLookup(c,'warranty',' A&B /#?中文 '),{href:edge('ministamp')+'/#/Verify?code=A%26B%20%2F%23%3F%E4%B8%AD%E6%96%87',clipboardText:null})
  assert.deepEqual(customerLookup(c,'trace','a%20b'),{href:edge('minitrace')+'/Trace?code=a%2520b',clipboardText:null})
  assert.deepEqual(customerLookup(c,'faq','a=b&x=2'),{href:edge('minicskh')+'/#/portal?q=a%3Db%26x%3D2',clipboardText:null})
  assert.deepEqual(customerLookup(c,'invoice',' SYNTH / ? '),{href:edge('minitvan')+'/#/lookup',clipboardText:'SYNTH / ?'})
  assert.deepEqual(customerLookup(c,'invoice',''),{href:edge('minitvan')+'/#/lookup',clipboardText:null})
  // Actual MiniStamp and MiniCSKH HashRouters consume loc.search INSIDE the hash.
  // The HTTP document request must have no lookup query.
  const stampUrl=new URL(customerLookup(c,'warranty','SYNTH & code').href)
  const faqUrl=new URL(customerLookup(c,'faq','SYNTH / q').href)
  assert.equal(stampUrl.search,'');assert.equal(stampUrl.hash,'#/Verify?code=SYNTH%20%26%20code')
  assert.equal(faqUrl.search,'');assert.equal(faqUrl.hash,'#/portal?q=SYNTH%20%2F%20q')
  assert.equal(customerLookup(c,'unknown','SYNTH'),null);assert.equal(customerLookup(c,'warranty','\ud800'),null)
})
test('single same-origin request, exact method, no cache/replay/redirect',async()=>{
  const calls=[],signal=new AbortController().signal
  const c=await readCustomerCatalogue({signal,fetchImpl:async(...args)=>{calls.push(args);return {ok:true,json:async()=>all()}}})
  assert.equal(c.kind,'ready');assert.equal(calls.length,1)
  assert.equal(calls[0][0],'/api/v1/portal/apps?scope=customer')
  assert.deepEqual(calls[0][1],{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
    _vcRefreshRetried:true,headers:{'Content-Type':'application/json'},signal})
})
test('rejected transport offers root-only static link and no lookup/copy plan',async()=>{
  const c=await readCustomerCatalogue({fetchImpl:async()=>{throw Error('SYNTH network')}})
  assert.equal(c.kind,'network-error')
  for(const [action,slug] of [['stamp','ministamp'],['trace','minitrace'],['invoice','minitvan'],['video','minicskh'],['contract','minicontract']])
    assert.deepEqual(customerDestination(c,action),{kind:'fallback',href:edge(slug)})
  for(const mode of ['warranty','trace','invoice','faq'])assert.equal(customerLookup(c,mode,'SYNTH CODE'),null)
})
test('HTTP failure, invalid JSON/schema, abort never offer fallback',async()=>{
  const cases=[async()=>({ok:false,status:401,json:async()=>all()}),async()=>({ok:false,status:503,json:async()=>all()}),
    async()=>({ok:true,json:async()=>{throw Error('SYNTH invalid JSON')}}),async()=>({ok:true,json:async()=>({data:all()})})]
  for(const fetchImpl of cases){const c=await readCustomerCatalogue({fetchImpl});assert.equal(customerDestination(c,'stamp'),null);assert.equal(customerLookup(c,'invoice','SYNTH'),null)}
  const abort=new AbortController();abort.abort()
  const c=await readCustomerCatalogue({signal:abort.signal,fetchImpl:async()=>{throw Error('SYNTH aborted')}})
  assert.equal(customerDestination(c,'stamp'),null)
})

test('HTTP denial cancels error body once, never parses or retries, keeps all targets held',async()=>{
  for(const status of [401,503]){
    for(const mode of ['resolve','reject','throw','absent']){
      let reads=0,cancels=0,parses=0
      const response={ok:false,status,json:async()=>{parses++;throw Error('must not read denial body')}}
      if(mode!=='absent')response.body={cancel(){cancels++
        if(mode==='throw')throw Error('SYNTH synchronous cancel failure')
        if(mode==='reject')return Promise.reject(Error('SYNTH rejected cancellation'))
        return Promise.resolve()
      }}
      const c=await readCustomerCatalogue({fetchImpl:async()=>{reads++;return response}})
      assert.equal(c.kind,'http-error');assert.deepEqual(c.targets,{})
      assert.equal(reads,1);assert.equal(parses,0);assert.equal(cancels,mode==='absent'?0:1)
      for(const action of ['stamp','trace','invoice','invoiceBusiness','contract','mobile','loyalty','support','video','atlas'])assert.equal(customerDestination(c,action),null)
      for(const mode of ['warranty','trace','invoice','faq'])assert.equal(customerLookup(c,mode,'SYNTH CODE'),null)
      await new Promise(resolve=>setImmediate(resolve)) // reveal any unhandled rejection; never await cancellation to render HOLD
    }
  }
})
test('pending error-body cancellation never delays HTTP HOLD',async()=>{
  let reads=0,cancels=0,parses=0
  const c=await Promise.race([
    readCustomerCatalogue({fetchImpl:async()=>{reads++;return {ok:false,status:401,body:{cancel(){cancels++;return new Promise(()=>{})}},json:async()=>{parses++;return all()}}}}),
    new Promise(resolve=>setImmediate(()=>resolve('unexpected pending catalogue')))
  ])
  assert.equal(c.kind,'http-error');assert.equal(reads,1);assert.equal(cancels,1);assert.equal(parses,0)
  assert.equal(customerDestination(c,'stamp'),null);assert.equal(customerLookup(c,'invoice','SYNTH'),null)
})
test('native ReadableStream cancellation is initiated without consuming error data',async()=>{
  let canceled=0
  const body=new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('SYNTH denied'));},cancel(){canceled++}})
  const denied=new Response(body,{status:401})
  const c=await readCustomerCatalogue({fetchImpl:async()=>denied})
  assert.equal(c.kind,'http-error');assert.equal(canceled,1)
  assert.equal(customerDestination(c,'support'),null);assert.equal(customerLookup(c,'faq','SYNTH'),null)
})
