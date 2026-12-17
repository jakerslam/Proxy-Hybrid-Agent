import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
type User='a'|'b';
type Msg={id:string;user:User;text:string;kind:'Auto'|'Steered'|'Direct';at:number};
type Pending={id:string;status:string;draft:string;due:number;error?:string;instruction?:string};
type Config={enabled:boolean;delay:number;instructions:string;context:string;learned?:string;reviewed:number};
type View={serverNow:number;user:User;messages:Msg[];config:Config;pending:Pending[]};
const name=(u:User)=>u==='a'?'Alex':'Blair';
function App(){
 const [code,setCode]=useState(sessionStorage.getItem('proxy-code')||'');
 const [entry,setEntry]=useState('');
 const [view,setView]=useState<View>();
 const [error,setError]=useState('');
 const [panel,setPanel]=useState<'settings'|'catchup'|null>(null);
 const [settings,setSettings]=useState<Config>();
 const [draft,setDraft]=useState('');
 const [steering,setSteering]=useState<Record<string,string>>({});
 const offset=useRef(0);
 const [feedback,setFeedback]=useState<string|null>(null);
 const [comment,setComment]=useState('');
 const [catchup,setCatchup]=useState<{summary:string;messages:Msg[];through:number;attention:{id:string;text:string;kind:string}[];proxyReplies:number}>();
 const [now,setNow]=useState(Date.now());
 const bottom=useRef<HTMLDivElement>(null);
 const api=async(path:string,body?:unknown)=>{
  const r=await fetch('/api/'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+code,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await r.json();if(!r.ok)throw Error(data.error||'Request failed');return data;
 };
 useEffect(()=>{
  if(!code)return;
  let active=true;const controller=new AbortController();
  const refresh=async()=>{const start=Date.now();const data=await api('state');if(active){offset.current=data.serverNow-(start+Date.now())/2;setView(data);setError('')}};
  const stream=async()=>{
   while(active){
    try{
     await refresh();
     const response=await fetch('/api/events',{headers:{Authorization:'Bearer '+code},signal:controller.signal});
     if(!response.ok||!response.body)throw Error('Connection unavailable');
     const reader=response.body.getReader();const decoder=new TextDecoder();let buffer='';
     while(active){
      const {done,value}=await reader.read();if(done)break;
      buffer+=decoder.decode(value,{stream:true});
      let end:number;
      while((end=buffer.indexOf('\n\n'))>=0){
       const event=buffer.slice(0,end);buffer=buffer.slice(end+2);
       if(event.includes('event: change')||event.includes('event: ready'))await refresh();
      }
     }
    }catch(e){if(active)setError(String(e))}
    if(active)await new Promise(r=>setTimeout(r,1500));
   }
  };
  void stream();return()=>{active=false;controller.abort()};
 },[code]);
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),150);return()=>clearInterval(t)},[]);
 const last=view?.messages.at(-1)?.id;
 useEffect(()=>{bottom.current?.scrollIntoView({behavior:'smooth'})},[last,view?.pending[0]?.id,view?.pending[0]?.status]);
 const act=async(path:string,body:unknown,done?:()=>void)=>{try{await api(path,body);setError('');done?.()}catch(e){setError(String(e))}};
 const login=()=>{sessionStorage.setItem('proxy-code',entry.trim());setCode(entry.trim());setEntry('');setError('')};
 const logout=()=>{sessionStorage.removeItem('proxy-code');setCode('');setView(undefined);setPanel(null);setFeedback(null);setError('')};
 if(!view)return <main className="login"><div className="card"><div className="mark">P</div><h1>Proxy</h1><p>Enter your participant access code to open the conversation.</p><form onSubmit={e=>{e.preventDefault();login()}}><input type="password" value={entry} onChange={e=>setEntry(e.target.value)} placeholder="Access code" required/><button>Open conversation</button></form>{error&&<p className="error">{error} <button onClick={logout}>Reset login</button></p>}</div></main>;
 return <main className="app">
  <header><div className="mark">P</div><div className="heading"><h1>{name(view.user==='a'?'b':'a')}</h1><small>Shared conversation · You are {name(view.user)}</small></div><button className="secondary" onClick={async()=>{try{setCatchup(await api('catchup',{}));setPanel('catchup')}catch(e){setError(String(e))}}}>Catch up</button><button className="secondary" onClick={()=>{setSettings({...view.config});setPanel('settings')}}>Settings</button></header>
  <section className="thread">
   {!view.messages.length&&<div className="empty"><h2>Start the conversation</h2><p>Send a message or enable your Proxy in settings.</p></div>}
   {view.messages.map(m=><article id={'msg-'+m.id} key={m.id} className={'row '+(m.user===view.user?'mine':'theirs')}>
    <div className="bubble"><div className="meta">{name(m.user)} <span className={'tag '+m.kind}>{m.kind}</span></div><div className="message">{m.text}</div><div className="time">{new Date(m.at).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</div>
    {m.user===view.user&&m.kind!=='Direct'&&<button className="feedbackLink" onClick={()=>{setFeedback(m.id);setComment('')}}>Feedback</button>}
    {feedback===m.id&&<div className="feedback"><textarea value={comment} onChange={e=>setComment(e.target.value)} placeholder="Optional correction"/><div className="actions">{[1,-1,0].map(r=><button key={r} onClick={()=>act('feedback',{id:m.id,rating:r||undefined,text:comment},()=>setFeedback(null))}>{r===1?'Helpful':r===-1?'Unhelpful':'Save comment'}</button>)}<button className="secondary" onClick={()=>setFeedback(null)}>Close</button></div></div>}
    </div>
   </article>)}
   {view.pending.map(p=><article key={p.id} className="row mine"><div className="bubble pending">
    <div className="meta">Private · Not sent</div>
    {p.status==='pending'?<><div className="message">{p.draft}</div><div className="time">Auto-send in {Math.max(0,Math.ceil((p.due-now-offset.current)/1000))}s</div>
    <div className="track"><div style={{width:Math.min(100,Math.max(0,(p.due-now-offset.current)/Math.max(1,view.config.delay*1000)*100))+'%'}}/></div>
    <form onSubmit={e=>{e.preventDefault();void act('steer',{id:p.id,text:steering[p.id]},()=>setSteering({}))}}><input value={steering[p.id]||''} onChange={e=>setSteering({...steering,[p.id]:e.target.value})} placeholder="Steer this response…" required/><button className="steerButton" aria-label="Send revision" title="Send revision">↑</button></form></>:<div>{p.status==='error'?p.error:p.status==='steering'||(p.status==='running'&&p.instruction)?'Revising response…':'Generating response…'}</div>}
    <div className="pendingActions">{p.status==='pending'&&<button className="secondary" onClick={()=>act('send-now',{id:p.id})}>Send now</button>}<button className="secondary" onClick={()=>act('cancel',{id:p.id})}>Cancel</button></div>
   </div></article>)}
   <div ref={bottom}/>
  </section>
  <footer>{error&&<div className="error">{error}</div>}<form onSubmit={e=>{e.preventDefault();if(draft.trim())void act('send',{text:draft},()=>setDraft(''))}}><input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Write a direct message…" required/><button className="sendButton" aria-label="Send direct message">↑</button></form><small>{view.config.enabled?'Proxy enabled':'Proxy paused'} {view.config.enabled&&<span>{view.config.delay}s response delay</span>}</small></footer>
  {panel&&<div className="overlay" onMouseDown={()=>setPanel(null)}><section className="modal" onMouseDown={e=>e.stopPropagation()}>
   <div className="modalHead"><h2>{panel==='settings'?'Proxy settings':'Catch up'}</h2><button className="secondary" onClick={()=>setPanel(null)}>Close</button></div>
   {panel==='settings'&&settings&&<form className="settings" onSubmit={e=>{e.preventDefault();void act('settings',settings,()=>setPanel(null))}}>
    <label className="check"><input type="checkbox" checked={settings.enabled} onChange={e=>setSettings({...settings,enabled:e.target.checked})}/> Enable Proxy</label>
    <label>Response delay (seconds)<input type="number" min="0" max="86400" step="1" list="delays" value={settings.delay} onChange={e=>setSettings({...settings,delay:Number(e.target.value)})}/><datalist id="delays">{[0,5,10,15,30,60,120].map(n=><option key={n} value={n}/>)}</datalist></label>
    <label>Standing instructions<textarea value={settings.instructions} onChange={e=>setSettings({...settings,instructions:e.target.value})}/></label>
    <label>Personal context<textarea value={settings.context} onChange={e=>setSettings({...settings,context:e.target.value})}/></label>
    <label>Learned preferences<textarea value={settings.learned||''} placeholder="Add preferences learned from feedback" onChange={e=>setSettings({...settings,learned:e.target.value})}/></label>
    <button>Save settings</button><button type="button" className="secondary" onClick={logout}>Switch participant</button>
   </form>}
   {panel==='catchup'&&catchup&&<><div className="catchStats"><div>New messages<strong>{catchup.messages.length}</strong></div><div>Your Proxy replies<strong>{catchup.proxyReplies}</strong></div><div>Needs review<strong>{catchup.attention.length}</strong></div></div>
   <h3>Summary</h3><div className="message">{catchup.summary}</div>
   {!!catchup.attention.length&&<><h3>Worth reviewing</h3>{catchup.attention.map(a=><div className="reviewItem" key={a.id}><small>Possible commitment · {a.kind}</small><p>{a.text}</p><button className="secondary" onClick={()=>{setPanel(null);document.getElementById('msg-'+a.id)?.scrollIntoView({behavior:'smooth',block:'center'})}}>View original</button></div>)}</>}<details><summary>Original messages</summary>{catchup.messages.map(m=><p key={m.id}>{name(m.user)} · {m.kind}: {m.text}</p>)}</details><button onClick={()=>act('review',{through:catchup.through},()=>setPanel(null))}>Mark reviewed</button></>}
  </section></div>}
 </main>
}
createRoot(document.getElementById('root')!).render(<App/>);
