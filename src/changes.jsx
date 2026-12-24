import { useEffect, useState } from 'react';
import { ArrowLeft, History, Undo2 } from 'lucide-react';
import { date, send } from './data.js';
import { Button, Disclosure, Empty, Pager, TitleBar } from './ui.jsx';
import { nameOf } from './tree.js';

const format = value => {
  if (value?.imageId) return (value.text || '') + ' · 图片 ' + value.imageId.slice(0,8);
  if (value == null || value === '') return '空';
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value[0]?.enabled != null) return value.map(i=>(i.enabled?'✓ ':'○ ')+i.text).join('\n');
  return JSON.stringify(value);
};
export function Changes({ data, go, id, restore, close }) {
  const [page, setPage] = useState(1);
  const [result,set] = useState(null);
  const [selected,pick] = useState(null);
  const [record,show] = useState(null);
  const [deltaPage,deltas]=useState(0);
  const [snapshotPage,turn]=useState(0);
  const [error,fail] = useState('');
  const project=data.project.id;
  const stamp=data.studio.docs[0];
  useEffect(()=>{
    const controller=new AbortController();
    send({project,action:'studio-history',id,page},controller.signal).then(r=>{
      set(r);pick(prev=>r.items.find(x=>x.id===prev?.id && x.version===prev.version) ?? r.items[0]);
    }).catch(e=>{if(e.name!=='AbortError')fail(e.message);});
    return ()=>controller.abort();
  },[page,id,project,stamp?.id,stamp?.version]);
  useEffect(()=>{
    show(null);deltas(0);turn(0);
    if(!selected)return;
    const controller=new AbortController();
    send({project,action:'studio',id:selected.id,version:selected.version},controller.signal).then(show)
      .catch(e=>{if(e.name!=='AbortError')fail(e.message);});
    return ()=>controller.abort();
  },[selected]);
  function open(doc) {
    if (doc.type==='view') go(doc.id,'@map');
    else if (doc.type==='sheet') go(doc.scope,'@sheet-'+doc.id);
    else if (doc.type==='quick') go('home');
    else go('prompt',doc.id);
  }
  const doc=record?.document;
  const names=new Map(doc?.nodes?.map(n=>[n.id,nameOf(n)]));
  const description=(key,v)=>key==='上级' ? names.get(v) || v || '顶层' : format(v);
  return <>
    {!id && <TitleBar title="变更记录"><Button icon={ArrowLeft} onClick={()=>go('records')}>执行历史与反馈</Button></TitleBar>}
    {error && <p className="inline-error">{error}</p>}
    <div className="change-grid">
      <div className="panel change-list">
        {result?.items.map(r=><button key={r.id+'-'+r.version} aria-pressed={selected===r} onClick={()=>pick(r)}>
          <strong>{r.title} · v{r.version}</strong>
          <span>{r.actor==='user'?'人工':'AI'} · {r.summary}</span><small>{date(r.createdAt,true)}</small>
        </button>)}
        {result && !result.items.length && <Empty icon={History}>暂无白板、表格或 Prompt 变更。</Empty>}
        {(page>1 || result?.more) && <div className="studio-line"><Button disabled={page===1} onClick={()=>setPage(page-1)}>上一页</Button>{page}<Button disabled={!result?.more} onClick={()=>setPage(page+1)}>下一页</Button></div>}
      </div>
      <div className="panel change-detail">
        {record && <>
          <div className="studio-line"><h2>{doc.title} · v{record.version}</h2>
            {restore ? <Button icon={Undo2} disabled={record.version===data.studio.docs.find(d=>d.id===id)?.version}
              onClick={()=>{restore(doc);close();}}>恢复为新版本</Button> : <Button onClick={()=>open(doc)}>打开最新版</Button>}
          </div>
          <code>vibetool studio {record.id} {record.version}</code>
          <Pager total={record.changes.length} size={30} index={deltaPage} change={deltas} label="差异翻页"/>
          {record.changes.slice(deltaPage*30,deltaPage*30+30).map((c,i)=><article key={i}>
            <strong>{c.title && c.title+' · '}{c.field}</strong>
            {c.before!=null && <p className="change-before">修改前　{description(c.field,c.before)}</p>}
            {c.after!=null && <p className="change-after">修改后　{description(c.field,c.after)}</p>}
          </article>)}
          <details key={record.id+':'+record.version} open={record.version===1 && record.changes.length<2}><Disclosure>此版本内容</Disclosure>
            {doc.text && <p className="paragraph">{doc.text}</p>}
            {doc.items && <p className="paragraph">{format(doc.items)}</p>}
            <Pager total={doc.nodes?.length || 0} size={30} index={snapshotPage} change={turn} label="快照翻页"/>
            {doc.nodes?.slice(snapshotPage*30,snapshotPage*30+30).map(n=><div key={n.id} className="version-line">
              <strong>{n.title || n.alias ? nameOf(n):''}</strong> {n.note}
              {n.parent && <small> · 上级 {names.get(n.parent)}</small>}
              {n.cells?.map((c,i)=><span key={i}>{doc.columns[i]} · {c.text} {c.imageId && <img loading="lazy" src={'/api/studio-image/'+project+'/'+c.imageId} alt="单元格图片"/>}</span>)}
            </div>)}
          </details>
        </>}
      </div>
    </div>
  </>;
}
