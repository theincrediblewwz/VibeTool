import { useState, useEffect } from 'react';
import { send } from './data.js';
import { List, Network, Table2 } from 'lucide-react';

export function ViewTabs({ page, go, mode='list' }) {
  return <div className="view-tabs" aria-label="切换视图">
    {[[List,'列表','list'],[Network,'思维导图','map'],[Table2,'表格','grid']].map(([Icon,name,key])=>
      <button key={key} aria-pressed={mode===key} onClick={()=>go(page,key==='list'?null:'@'+key)}>
        <Icon size={16}/>{name}</button>)}
  </div>;
}
export function BranchLink({page, data, go, item}) {
  const [state, set]=useState(null);
  const version=data.studio.docs.find(d=>d.id===page)?.version;
  const project=data.project.id;
  useEffect(()=>{
    const controller=new AbortController();
    send({action:'studio-path',project,id:page,ref:item.id},controller.signal)
      .then(r=>set(r.position)).catch(e=>{if(e.name!=='AbortError')set(null);});
    return ()=>controller.abort();
  },[project,page,version,item.id,item.version]);
  if (!state || state.ref!==item.id) return null;
  return <div className="branch-link">
    <button onClick={()=>go(page,'@map-'+state.id)}><Network size={15}/>{[...state.path,state.alias].filter(Boolean).join(' / ') || '在图中定位'} ↗</button>
    {state.note && <p className="paragraph">{state.note}</p>}
  </div>;
}
