import express from 'express';
import {Store,Engine,summarize,type User} from './core.ts';
import {resolve} from 'node:path';
import {createServer} from 'node:http';
try {process.loadEnvFile('.env')} catch {}
const store=new Store(process.env.DATA_DIR||'proxy-data');
const engine=new Engine(store);engine.recover();
const app=express();app.use(express.json({limit:'64kb'}));
app.use('/api',(req,res,next)=>{
 const user=store.authenticate((req.headers.authorization||'').replace(/^Bearer /,''));
 if(!user){res.status(401).json({error:'Enter your participant access code.'});return}
 res.locals.user=user;res.setHeader('Cache-Control','no-store');next();
});
const validText=(v:unknown,max=8000)=>{if(typeof v!=='string'||!v.trim()||v.length>max) throw Error('Enter valid text.');return v.trim()};
app.get('/api/state',(_req,res)=>{
 const u=res.locals.user as User,s=store.read();
 res.json({user:u,serverNow:Date.now(),messages:s.messages,config:s.configs[u],pending:s.pending.filter(p=>p.user===u && ['generating','pending','steering','running','error'].includes(p.status)),feedback:s.feedback[u]});
});
app.get('/api/events',(req,res)=>{
 res.setHeader('Content-Type','text/event-stream');
 res.setHeader('Connection','keep-alive');
 res.setHeader('X-Accel-Buffering','no');
 res.flushHeaders();
 res.write('event: ready\ndata: {}\n\n');
 const update=()=>res.write('event: change\ndata: {}\n\n');
 store.events.on('change',update);
 const heartbeat=setInterval(()=>res.write(': heartbeat\n\n'),15000);
 req.on('close',()=>{clearInterval(heartbeat);store.events.off('change',update)});
});
app.post('/api/send-now',(req,res)=>{engine.sendNow(res.locals.user,req.body.id);res.json({ok:true})});
app.post('/api/settings',(req,res)=>{
 const u=res.locals.user as User,{enabled,delay,instructions,context,learned}=req.body;
 if(typeof enabled!=='boolean'||!Number.isInteger(delay)||delay<0||delay>86400||typeof instructions!=='string'||typeof context!=='string'||instructions.length>12000||context.length>12000||(learned!==undefined&&(typeof learned!=='string'||learned.length>12000))) throw Error('Invalid settings.');
 store.change(s=>{Object.assign(s.configs[u],{enabled,delay,instructions,context,learned});if(!enabled)engine.cancel(s,u)});res.json({ok:true});
});
app.post('/api/send',(req,res)=>{engine.send(res.locals.user,validText(req.body.text));res.json({ok:true})});
app.post('/api/steer',(req,res)=>{engine.steer(res.locals.user,req.body.id,validText(req.body.text));res.json({ok:true})});
app.post('/api/cancel',(req,res)=>{store.change(s=>{const p=s.pending.find(p=>p.id===req.body.id&&p.user===res.locals.user);if(p&&['pending','generating','steering','running','error'].includes(p.status)){p.status='cancelled';p.revision++}});res.json({ok:true})});
app.post('/api/feedback',(req,res)=>{
 const u=res.locals.user as User;
 store.change(s=>{
  const i=s.messages.findIndex(m=>m.id===req.body.id&&m.user===u&&m.kind!=='Direct');
  if(i<0)throw Error('Proxy message not found.');
  const m=s.messages[i],rating=req.body.rating;
  if(rating!==undefined && rating!==1 && rating!==-1)throw Error('Invalid rating.');
  const text=typeof req.body.text==='string'?req.body.text.slice(0,8000):'';
  if(!rating&&!text.trim())throw Error('Add a rating or comment.');
  s.feedback[u].push({at:Date.now(),messageId:m.id,conversationId:'shared',original:m.text,kind:m.kind,rating,text,preceding:s.messages.slice(Math.max(0,i-12),i)});
 });res.json({ok:true});
});
app.post('/api/catchup',async(_req,res)=>{
 const u=res.locals.user as User,s=store.read();
 const messages=s.messages.slice(s.configs[u].reviewed).filter(m=>!(m.user===u && m.kind==='Direct'));
 const attention=messages.filter(m=>m.user===u && m.kind!=='Direct' && /\b(will|can|could|by|promise|commit|ready|agree|tomorrow|friday)\b/i.test(m.text)).map(m=>({id:m.id,text:m.text,kind:m.kind}));
 res.json({messages,attention,proxyReplies:messages.filter(m=>m.kind!=='Direct'&&m.user===u).length,through:s.messages.length,summary:await summarize(messages)});
});
app.post('/api/review',(req,res)=>{
 store.change(s=>{
  const n=req.body.through;
  if(!Number.isInteger(n)||n<0||n>s.messages.length) throw Error('Invalid review position.');
  const cfg=s.configs[res.locals.user as User];cfg.reviewed=Math.max(cfg.reviewed,n);
 });res.json({ok:true});
});
app.use((err:Error,_req:express.Request,res:express.Response,_next:express.NextFunction)=>res.status(400).json({error:err.message}));
const server=createServer(app);
if(process.env.NODE_ENV==='production')app.use(express.static(resolve('dist')));
else {const {createServer:createVite}=await import('vite');const vite=await createVite({server:{middlewareMode:true,hmr:{server}},appType:'spa'});app.use(vite.middlewares)}
setInterval(()=>{try{engine.tick()}catch(e){console.error(e)}},200);
const port=Number(process.env.PORT||3000);
server.listen(port,process.env.HOST||'127.0.0.1',()=>{
 console.log(`Proxy at http://localhost:${port}\nParticipant access codes (share privately):`);
 console.log('A: '+store.read().codes.a+'\nB: '+store.read().codes.b);
});
