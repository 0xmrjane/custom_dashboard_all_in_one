import { open } from 'node:fs/promises'

const file = 'E:/CodexData/ShadowTrade/XAUUSDm/live/ticks.jsonl'
const frames = new Map([['1m',60],['5m',300],['15m',900],['30m',1800]])
const cap = 32 * 1024 ** 2
let offset = 0, identity, latest, pending
const bars = new Map()

async function refresh() {
  const handle = await open(file,'r')
  try {
    const {size,ino} = await handle.stat()
    if (identity !== ino || size < offset || size-offset > cap) {
      offset = Math.max(0,size-cap)
      identity = ino
      bars.clear()
      latest = 0
    }
    if (size === offset) return
    const {buffer,bytesRead} = await handle.read(Buffer.alloc(size-offset),0,size-offset,offset)
    const end = buffer.lastIndexOf(10,bytesRead-1)
    if (end < 0) return
    const lines = buffer.toString('utf8',0,end).split('\n')
    if (!bars.size && offset) lines.shift()
    offset += end+1
    for (const line of lines) {
      let tick
      try { tick = JSON.parse(line) } catch { continue }
      const {symbol,time_msc:ms,bid:p} = tick
      if(symbol!=='XAUUSDm'||!Number.isFinite(ms)||ms<latest||!Number.isFinite(p)||p<=0) continue
      latest=ms
      for(const [frame,step] of frames) {
        const time=Math.floor(ms/1000/step)*step
        if(!bars.has(frame)) bars.set(frame,{first:time,list:[]})
        const {first,list}=bars.get(frame)
        if(time===first) continue
        const last=list.at(-1)
        if(last?.time===time) {
          last.high=Math.max(last.high,p)
          last.low=Math.min(last.low,p)
          last.close=p
        } else {
          list.push({time,open:p,high:p,low:p,close:p})
          if(list.length>240) list.shift()
        }
      }
    }
  } finally { await handle.close() }
}

function install(server) {
  server.middlewares.use('/mt5-bars',async(req,res)=>{
    const frame=new URL(req.url,'http://localhost').searchParams.get('interval')
    if(req.method!=='GET'||!frames.has(frame)){res.writeHead(400).end();return}
    try {
      pending ??= refresh().finally(()=>{pending=null})
      await pending
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
      res.end(JSON.stringify({latest,candles:bars.get(frame)?.list??[]}))
    } catch { res.writeHead(503).end() }
  })
}
export default {name:'mt5-bars',configureServer:install,configurePreviewServer:install}
