// Node 24. Run only against your own deployment.
import assert from 'node:assert/strict'
const base = new URL(process.argv[2] || 'http://localhost:3000')
const endpoint = '/api/matches/demo/balls?since='
async function history(since) {
  const r = await fetch(new URL(endpoint + since, base), {signal: AbortSignal.timeout(10000)})
  assert.equal(r.status,200)
  const {balls} = await r.json()
  assert(Array.isArray(balls))
  let seq = since
  for (const b of balls) assert.equal(b.seq, ++seq, 'REST gap or duplicate')
  return balls
}
const health = await fetch(new URL('/api/health',base),{signal:AbortSignal.timeout(8000)})
assert.equal(health.status,200)
assert.deepEqual(await health.json(),{status:'ok'})
const start = (await history(0)).at(-1)?.seq ?? 0
const clients = [], times = new Map(), ages = []
let done = false
function fail(e) {
  if (done) return
  done = true
  console.error('FAIL', e.message || e)
  process.exit(1)
}
function connect(since,measure) {
  const u = new URL('/ws?matchId=demo&since='+since,base)
  u.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
  const ws = new WebSocket(u)
  const c = {ws,seq:since,closed:false}
  ws.onerror = () => fail('socket error')
  ws.onclose = () => { if (!c.closed) fail('unexpected disconnect') }
  ws.onmessage = ({data}) => {
    if (c.closed) return
    try {
      const now = Date.now()
      const b = JSON.parse(data)
      if (b.type !== 'ball') return
      assert.equal(b.seq,c.seq+1,'WS gap, duplicate or out of order')
      c.seq = b.seq
      if (measure) {
        if (!times.has(b.seq)) times.set(b.seq,[])
        times.get(b.seq).push(now)
        if (Number.isFinite(b.emittedAtMs)) ages.push(now-b.emittedAtMs)
      }
    } catch(e) {fail(e)}
  }
  return c
}
async function until(check,ms,label) {
  const limit = Date.now()+ms
  while (!check()) {
    if(Date.now()>limit) fail('timeout '+label)
    await new Promise(resolve=>setTimeout(resolve,20))
  }
}
function close(c){ c.closed=true; c.ws.close() }
for(let i=0;i<50;i++) clients.push(connect(start,true))
await until(()=>clients.every(c=>c.ws.readyState===1),12000,'opening 50 sockets')
const first = Math.max(...clients.map(c=>c.seq), (await history(start)).at(-1)?.seq??start)+1
ages.length=0
const last=first+5
await until(()=>clients.every(c=>c.seq>=last),21000,'six live deliveries')
let skew=0
for(let seq=first;seq<=last;seq++) {
  const row=times.get(seq)
  assert.equal(row.length,50)
  skew=Math.max(skew,Math.max(...row)-Math.min(...row))
}
console.log('50 clients x 6 balls. Max arrival spread (ms)',skew)
console.log('Server-to-client age estimate (ms), requires synced clocks',ages.length ? [Math.min(...ages),Math.max(...ages)] : 'unavailable')
if (skew>1000 || ages.some(a=>a>1000 || a<0)) fail('check latency and clock sync')
const offline=clients.pop()
close(offline)
await until(()=>clients[0].seq>=offline.seq+3,12000,'waiting for missed balls')
const caughtUpTo=clients[0].seq
const back=connect(offline.seq,false)
await until(()=>back.seq>=caughtUpTo+2,10000,'replay then live')
assert((await history(offline.seq)).at(-1)?.seq>=caughtUpTo+2,'missing persisted delivery')
done=true
clients.forEach(close)
close(back)
console.log('PASS ordered stream, REST and reconnect. Timing is a sample only.')
