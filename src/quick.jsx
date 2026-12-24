import { Check, Copy, MessageSquareText, GripVertical, Plus, X, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { writeClipboard } from './data.js';
import { Button } from './ui.jsx';

export function withQuick(value, items) {
  const lines=items.filter(i=>i.enabled).map((i,k)=>(k+1)+'. '+i.text);
  return lines.length ? [value, '本次快捷要求',...lines].join('\n') : value;
}

export function CopyText({ text, label = '复制', className = '' }) {
  const [message, set]=useState('');
  useEffect(()=>{
    if (!message) return;
    const timer=setTimeout(()=>set(''),1800);
    return ()=>clearTimeout(timer);
  },[message]);
  return <Button className={className} icon={message==='已复制'?Check:Copy} disabled={!text.trim()} onClick={async()=>{
    try {await writeClipboard(text); set('已复制');} catch {set('请手动复制');}
  }}>{message || label}</Button>;
}

export function QuickPanel({data, write, go}) {
  const [draft, preview]=useState(null);
  const items=draft ?? data.studio.quick;
  const [input, type]=useState('');
  const [busy, wait]=useState(false);
  const [editing, edit]=useState(null);
  const field=useRef(null);
  const from=useRef(null);
  const pending = busy || input !== (editing?.text ?? '');
  useEffect(() => {
    if (!pending) return;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);
  async function save(next) {
    if (busy) return;
    wait(true);preview(next);
    const result=await write({action:'studio-save', version:data.studio.docs.find(d=>d.id==='quick')?.version ?? 0,
      document:{type:'quick',id:'quick',title:'快捷要求',items:next}});
    wait(false);preview(null);
    return result;
  }
  function reorder(i,j) {
    if(i==null || i===j || j<0 || j>=items.length) return;
    const next=[...items];
    next.splice(j,0,...next.splice(i,1));
    save(next);
  }
  const used=items.filter(i=>i.enabled).length;
  return <section className="panel rail-panel quick-panel">
    <div className="studio-line"><h2><span className="terminal-tile"><Zap size={19}/></span>快捷要求</h2>
      <button className="icon-button" title="打开 Prompt" onClick={()=>go('prompt')}><MessageSquareText size={18}/></button></div>
    <div className="quick-items">{items.map((item,i)=><div className="quick-item" key={item.id}
      onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();reorder(from.current,i);from.current=null;}}>
      <button draggable={!busy} title="拖动排序，也可按上下方向键" aria-label={'调整顺序 '+item.text}
        onKeyDown={e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();reorder(i,i+(e.key==='ArrowDown'?1:-1));}}}
        onDragStart={e=>{from.current=i;e.dataTransfer.setData('text/plain',item.id);}} onDragEnd={()=>{from.current=null;}}><GripVertical size={16}/></button>
      <input type="checkbox" aria-label={item.text} checked={item.enabled} disabled={busy}
        onChange={()=>save(items.map(row=>row===item?{...item,enabled:!item.enabled}:row))}/>
      <button className="quick-text" title="编辑要求" onClick={()=>{edit(item);type(item.text);field.current.focus();}}>{item.text}</button>
      <button disabled={busy} title="移除要求" onClick={()=>{save(items.filter(row=>row!==item));if(editing?.id===item.id){edit(null);type('');}}}><X size={15}/></button>
    </div>)}</div>
    <form onSubmit={async e=>{
      e.preventDefault();if(!input.trim())return;
      const next=editing?items.map(i=>i.id===editing.id?{...i,text:input.trim()}:i):[...items,{id:crypto.randomUUID(),text:input.trim(),enabled:true}];
      if(await save(next)){edit(null);type(value=>value===input?'':value);}
    }}><input ref={field} disabled={busy} maxLength={1000} aria-label="快捷要求" placeholder="添加本次要求…" value={input} onChange={e=>type(e.target.value)}/>
      {editing && <button type="button" title="取消编辑" onClick={()=>{edit(null);type('');}}><X size={16}/></button>}
      <button type="submit" disabled={busy || !input.trim()} title={editing?'保存要求':'添加要求'}>{editing?<Check size={17}/>:<Plus size={17}/>}</button></form>
    <small>已选 {used} 项 · 按勾选项的顺序追加到任务单和 Prompt</small>
  </section>;
}
