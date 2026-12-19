import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {runnerImport} from 'vite'

const {module:{default:app}}=await runnerImport('./server/worker.ts',{configFile:false,envDir:false})
const {module:{sourceId}}=await runnerImport('./server/torznab.ts',{configFile:false,envDir:false})
const {module:{protocols}}=await runnerImport('./server/auth.ts',{configFile:false,envDir:false})
const string={type:'string'}
const param=(name,schema=string,required=false,location='query')=>({name,in:location,schema,required})
const header={schema:string}
const reply=(description,content,headers={})=>({description,headers:{'Request-Id':header,...headers},content})
const problem={type:'object',required:['type','title','status','detail','instance'],properties:{type:string,title:string,status:{type:'integer'},detail:string,instance:string}}
const errors=(...statuses)=>Object.fromEntries(statuses.map(status=>[status,reply('Request failed',{'application/problem+json':{schema:problem}},status===401?{'WWW-Authenticate':header}:{})]))
const audio={'audio/*':{},'application/octet-stream':{}}
const downloadHeaders={'Content-Disposition':header,'Content-Length':{schema:{type:'integer'}},'Accept-Ranges':header}
const paths={
  '/api':{get:{
    operationId:'getFeed',summary:'Discover capabilities or search for music, torrents and cloud shares',tags:['Torznab'],
    description:'t=caps advertises enabled capabilities by instance. t=movie and t=tvsearch filter titles with q within the requested categories. Only tvsearch accepts season and ep. Use t=music or t=search with q or a combination of artist, album and track (1–160 characters). source filters by platform or UUID. indexer selects an exact saved ID. t=search includes public, semi-private and private trackers. Authenticated tracker results omit upstream URLs and magnets. Sign in again on the indexer if its session expires. cat accepts comma-separated Torznab category IDs. Torrent items carry available details, date, byte size, categories, seeders, leechers and magneturl. Optional downloadvolumefactor and uploadvolumefactor attributes give traffic multipliers. A download factor of 0 means freeleech and an upload factor of 2 means double upload credit. t=music with album and no track requests whole releases from music trackers, otherwise it requests recordings. Use t=book for ebooks and t=search with cat=3030 for audiobooks. Routing v1 lists enabled release kinds in kinds, recording availability in direct, and the served protocols in protocols. A protocol query parameter returns only items of that protocol. Start at batch=0 for up to three peers per group. Track searches can continue from direct recordings to music trackers. Specialist private trackers precede general private and public sources. Follow X-Next-Batch until absent. Omit batch for a fresh search with recording-only track results. Cooling sources are skipped. Client keys select torrent, http and cloudshare delivery. Public Telegram channels support search, movie and tvsearch. For protocol=cloudshare, link is a share page with provider and optional passcode attributes and no enclosure. The provider must confirm a nonempty public listing at search time. Unverified shares are omitted. Treat the passcode as confidential. Deduplicate by guid across batches. For magnets use magneturl. For files follow enclosure.url. A requiresaction attribute (thanks, comment, login) indicates interactive administrator confirmation. A partial response names failed catalogues in X-Failed-Sources.',
    security:[{clientKey:[]},{queryKey:[]}],
    parameters:[
      param('t',{type:'string',enum:['caps','music','search','movie','tvsearch','book']},true),
      ...['q','artist','album','track'].map(k=>param(k)),
      param('source',{oneOf:[{type:'string',enum:sourceId.options},{type:'string',format:'uuid'}]}),
      ...['season','ep'].map(k=>param(k,{type:'string',pattern:'^[0-9]{1,4}$'})),
      param('indexer',{oneOf:[{type:'string',enum:sourceId.options},{type:'string',format:'uuid'}]}),param('cat',{type:'string',pattern:'^[0-9]{4}(,[0-9]{4}){0,30}$'}),
      param('quality',{type:'string',enum:['standard','exhigh','lossless']}),
      param('protocol',{type:'string',enum:[...protocols]}),
      param('batch',{type:'integer',minimum:0,maximum:10000}),param('offset',{type:'integer',minimum:0,default:0}),param('limit',{type:'integer',minimum:1,maximum:300,default:100})
    ],
    responses:{200:reply('Capabilities or releases',{'application/xml':{schema:string},'application/rss+xml':{schema:string}},{'X-Next-Batch':header,'X-Failed-Sources':header}),...errors(400,401,409,502,503)}
  }},
  '/dl/{token}':{get:{
    security:[],operationId:'getAudio',summary:'Fetch an authorized recording, torrent or magnet redirect',tags:['Delivery'],
    description:'Treat the entire signed URL as a secret. Refresh by searching again after 15 minutes or a provider account change. Tagged files are served in full.',
    parameters:[param('token',string,true,'path'),param('Range',string,false,'header')],
    responses:{200:reply('Recording, torrent or approval page',{'text/html':{schema:string},...audio,'application/x-bittorrent':{}},downloadHeaders),302:reply('Magnet URI',undefined,{Location:header}),206:reply('Byte range',audio,{...downloadHeaders,'Content-Range':header}),...errors(401,404,409,410,416,502,503)}
  },post:{
    operationId:'createTorrentApproval',summary:'Confirm a single tracker action and fetch its torrent',tags:['Delivery'],
    security:[{adminSession:[]}],parameters:[param('token',string,true,'path'),param('Origin',string,true,'header')],
    requestBody:{required:true,content:{'application/x-www-form-urlencoded':{schema:{oneOf:['thanks','comment','login'].map(action=>{
      const keys=action==='login'?['username','password']:action==='comment'?['comment']:[]
      return {type:'object',additionalProperties:false,required:['action',...keys],properties:{action:{const:action},...Object.fromEntries(keys.map(k=>[k,string]))}}
    })}}}},
    responses:{200:reply('Torrent',{'application/x-bittorrent':{}}),...errors(400,401,403,409,410,502,503)}
  }}
}
const actual=app.routes.filter(r=>r.method!=='ALL'&&!['/admin/','/auth/','/health','/cookiecloud/'].some(prefix=>r.path.startsWith(prefix))).map(r=>r.method+' '+r.path.replace(/:(\w+)/g,'{$1}'))
assert.deepEqual(actual.sort(),Object.entries(paths).flatMap(([path,ops])=>Object.keys(ops).map(op=>op.toUpperCase()+' '+path)).sort())
const contract={openapi:'3.1.0',info:{title:'Resource index',version:'2.0.0'},paths,components:{securitySchemes:{
adminSession:{type:'apiKey',in:'cookie',name:'__Host-index'},clientKey:{type:'http',scheme:'bearer'},queryKey:{type:'apiKey',in:'query',name:'apikey'}
}}}
writeFileSync(process.argv[2]??'docs/index-protocol.json',JSON.stringify(contract,null,2)+'\n')
