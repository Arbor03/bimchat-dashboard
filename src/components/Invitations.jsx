import {useState,useEffect} from 'react'
import {API} from '../api'
export default function Invitations({token,refresh}){
 const [list,set]=useState([]),[error,fail]=useState(''),[busy,lock]=useState(false)
 useEffect(()=>{
  const ac=new AbortController()
  const check=async()=>{
   if(document.hidden)return
   try{
    const response=await fetch(API+'/invitations',{signal:ac.signal,headers:{Authorization:'Bearer '+token},cache:'no-store'})
    if(!response.ok)throw Error()
    const rows=await response.json()
    if(!ac.signal.aborted)set(rows)
   }catch{if(!ac.signal.aborted)fail('Could not check invitations. Refresh to try again.')}
  }
  check()
  const timer=setInterval(check,45000)
  window.addEventListener('focus',check)
  return ()=>{ac.abort();clearInterval(timer);window.removeEventListener('focus',check)}
 },[token])
 async function answer(i,action){
  lock(true);fail('')
  try{
   const response=await fetch(API+'/invitations/'+i.project+'/'+i.id,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action})})
   if(!response.ok)throw Error()
   set(old=>old.filter(x=>x.id!==i.id))
   if(action==='accept')await refresh()
  }catch{fail('Could not update this invitation. Refresh the list and check availability.')}
  finally{lock(false)}
 }
 if(!list.length&&!error)return null
 return <section className="ta"><article><h3>Project invitations</h3>{error&&<p role="alert">{error}</p>}
 {list.map(i=><div className="ta-row" key={i.id}><strong>{i.name}</strong><span>{i.role} · from {i.sender} · expires {new Date(i.expires).toLocaleString()}</span>
 <button className="primary" disabled={busy} onClick={()=>answer(i,'accept')}>Accept</button><button disabled={busy} onClick={()=>answer(i,'decline')}>Decline</button></div>)}</article></section>
}