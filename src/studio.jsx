import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, CircleCheck, Copy, FileText, History, Network, Plus, Save, Send, Table2 } from 'lucide-react';
import { Button, Disclosure, Empty, Modal, Pager, TitleBar } from './ui.jsx';
import { date, send, titles, writeClipboard } from './data.js';
import { Changes } from './changes.jsx';
import { Board } from './board.jsx';
import { Sheet } from './sheet.jsx';
import { CopyText, withQuick } from './quick.jsx';
import { ViewTabs } from './view-tabs.jsx';
import { outline } from './tree.js';


const templates = [
  ['功能规划','先阅读项目目标和现有架构，列出这次改动涉及的模块、前置依赖和验收条件。把功能挂在对应任务分支下，再开始实现。'],
  ['审查本次变更','读取最新人工变更及关联原文，逐项核对预期和实际行为。按影响列出问题，附上复现方法和需要补充的测试。'],
  ['修复缺陷','先复现问题，定位最小触发条件。说明根因，完成修复并运行有针对性的回归测试，把证据写回工作记录。'],
  ['交接与复验','核对当前工作树、版本和测试结果。列出已完成的功能、未验证的边界与下一步操作。同步维护关联节点和验收表。'],
  ['整理旧项目','读取项目的任务路线、架构与决策、资源库和美术资源。按原条目的内容梳理模块和上下级关系，保留 ref 和全部人工批注，无法确认的归入待核对。'],
  ['从白板写 Prompt','逐层阅读架构白板，保留明确的依赖、约束和验收条件，整理成可直接执行的 Prompt。把不确定的部分单独列为待确认项。'],
];

function PromptBox({text, onChange, quick, title='Prompt 正文'}) {
  const enabled=quick.filter(i=>i.enabled);
  return <div className="prompt-box">
    <div className="studio-line"><strong>{title}</strong><CopyText text={withQuick(text,quick)} /></div>
    {onChange ? <textarea placeholder="写下目标、约束与验收条件…" aria-label={title} value={text} onChange={e=>onChange(e.target.value)}/>
      : <p>{text}</p>}
    {!!enabled.length && <details><Disclosure>复制时追加 {enabled.length} 条快捷要求</Disclosure>
      {enabled.map((item,i)=><p key={item.id}>{i+1}. {item.text}</p>)}</details>}
  </div>;
}

function NewDocument({ type, page, write, go, close, seed }) {
  const [title,set]=useState(seed?.[0] ?? '');
  const [busy,wait]=useState(false);
  const label=type==='map'?'架构 Prompt':type==='sheet'?'图文表格':'文本 Prompt';
  return <Modal title={'新建'+label} onClose={close}>
    <form className="new-studio" onSubmit={async e=>{
      e.preventDefault();
      if (busy || !title.trim()) return;
      const id=crypto.randomUUID();
      const doc={id,type,title:title.trim(),text:seed?.[1] || ''};
      if (type==='map') doc.nodes=[{id:'root',title:doc.title,note:'',parent:''}];
      if (type==='sheet') {
        doc.scope=page;
        doc.columns=['对象','目标与说明','参考图','状态','修改意见'];
        doc.nodes=Array.from({length:6},()=>({id:crypto.randomUUID(),cells:[]}));
      }
      wait(true);
      const result=await write({action:'studio-save',version:0,document:doc});
      wait(false);
      if (result) {close();go(type==='sheet'?page:'prompt',type==='sheet'?'@sheet-'+id:id);}
    }}>
      <input data-autofocus aria-label="名称" placeholder="输入名称" value={title} maxLength={180} onChange={e=>set(e.target.value)}/>
      <Button tone="primary" type="submit" disabled={busy || !title.trim()}>创建</Button>
    </form>
  </Modal>;
}

function SavedPrompt({doc,go,data}) {
  const [status,show]=useState('');
  useEffect(()=>{
    if (!status) return;
    const timer=setTimeout(()=>show(''),2200);
    return ()=>clearTimeout(timer);
  },[status]);
  async function copy() {
    try {
      const {document}=await send({action:'studio',project:data.project.id,id:doc.id});
      if (!document.text?.trim()) return show('正文为空');
      await writeClipboard(withQuick(document.text,data.studio.quick));
      show('已复制');
    } catch { show('请重试'); }
  }
  return <div className="saved-prompt">
    <button onClick={()=>go('prompt',doc.id)}>
      {doc.type==='map'?<Network size={19}/>:<FileText size={19}/>}<strong>{doc.title}</strong>
      <small>{doc.pending?'等待 AI 生成':doc.type==='map'?'架构':'文本'} · v{doc.version}　{date(doc.createdAt)}</small>
    </button>
    <Button icon={Copy} aria-label={'复制 '+doc.title} onClick={copy}>{status || '复制'}</Button>
  </div>;
}

export function PromptLibrary(props) {
  const {data,route,go}=props;
  const [creating,create]=useState(null);
  const [query,filter]=useState('');
  const [page,turn]=useState(0);
  const docs=data.studio.docs.filter(d=>['map','prompt'].includes(d.type) && d.title.toLowerCase().includes(query.toLowerCase()));
  if (route.id) return <Editor {...props} key={route.id} id={route.id} mode="prompt"/>;
  return <>
    <TitleBar title="Prompt">
      <div className="studio-actions">
        <Button icon={Network} onClick={()=>create({type:'map'})}>架构 Prompt</Button>
        <Button icon={Plus} tone="primary" onClick={()=>create({type:'prompt'})}>文本 Prompt</Button>
      </div>
    </TitleBar>
    <div className="studio-line prompt-heading"><h2>我的 Prompt</h2>
      <input type="search" placeholder="搜索名称…" aria-label="搜索 Prompt" value={query} onChange={e=>{filter(e.target.value);turn(0);}}/></div>
    <section className="panel prompt-list">
      {docs.slice(page*30,page*30+30).map(doc=><SavedPrompt key={doc.id} doc={doc} go={go} data={data}/>)}
      {!docs.length && <Empty icon={BookOpen}>{query?'没有匹配的 Prompt':'新建文本或架构 Prompt，也可以从下方预设开始。'}</Empty>}
      <Pager total={docs.length} size={30} index={page} change={turn}/>
    </section>
    <h2 className="presets-title">预设模板</h2>
    <div className="template-grid">{templates.map(seed=><section key={seed[0]} className="panel">
      <PromptBox title={seed[0]} text={seed[1]} quick={data.studio.quick}/>
      <button className="text-action" onClick={()=>create({type:'prompt',seed})}>使用并编辑 →</button>
    </section>)}</div>
    {creating && <NewDocument {...props} {...creating} close={()=>create(null)}/>}
  </>;
}

export function ProjectView(props) {
  const { route }=props;
  const id=route.id.startsWith('@sheet-') ? route.id.slice(7):route.page;
  return <Editor key={id} {...props} id={id} mode={route.id.startsWith('@map')?'map':'grid'} />;
}

function Editor({id,data,mode,route,go,write,reload,beforeNavigate}) {
  const project=data.project.id;
  const page=route.page;
  const [model,set]=useState(null);
  const [saving,wait]=useState(false);
  const [error,fail]=useState('');
  const [history,viewHistory]=useState(false);
  const [creating,create]=useState(false);
  const [renaming, rename]=useState(false);
  const [refresh,readAgain]=useState(0);
  const latest=data.studio.docs.find(d=>d.id===id)?.version ?? 0;
  const sheets=data.studio.docs.filter(d=>d.type==='sheet' && d.scope===page);
  const sourceStamp=useMemo(()=>mode==='prompt'||id!==page?'':(page==='batches'?data.batches:data.records)
    .map(n=>n.id+'.'+n.version).join('|'),[data,page,id,mode]);
  const dirty=!!model?.dirty;
  const doc=model?.document;
  const savingRef=useRef(null);
  const current=useRef(null);
  useEffect(()=>{
    if(dirty || saving)return;
    const controller=new AbortController();
    send({action:'studio',project,id},controller.signal).then(result=>{
      if (!controller.signal.aborted) {set(result);fail('');}
    }).catch(e=>{if(e.name!=='AbortError')fail(e.message);});
    return ()=>controller.abort();
  },[project,id,latest,sourceStamp,refresh,dirty,saving]);
  useEffect(()=>{
    if (!dirty) return;
    const stop=e=>{ e.preventDefault();e.returnValue=''; };
    window.addEventListener('beforeunload',stop);
    return ()=>window.removeEventListener('beforeunload',stop);
  },[dirty]);
  useLayoutEffect(()=>{
    current.current=doc;
    beforeNavigate.current=async ()=>{
      if (savingRef.current) return savingRef.current;
      if (!dirty) return true;
      if (error) return window.confirm('草稿尚未保存，确定放弃并离开？');
      return save();
    };
    return ()=>{beforeNavigate.current=null;};
  });
  function save(document=doc) {
    if (savingRef.current) return savingRef.current;
    savingRef.current=persist(document).finally(()=>{savingRef.current=null;});
    return savingRef.current;
  }
  async function persist(document) {
    wait(true);fail('');
    try {
      const r=await send({ action:'studio-save', project, requestId:crypto.randomUUID(), document, version:model.version });
      set(prev=>({...prev,version:r.version,document:prev.document===doc?document:prev.document,dirty:prev.document!==doc}));
      await reload();
      return current.current===doc || current.current===document;
    } catch(e) {
      fail(e.message);
      return false;
    } finally {wait(false);}
  }
  useEffect(()=>{
    if(!dirty || saving || error || !doc.title.trim()) return;
    const timer=setTimeout(()=>save(doc),1600);
    return ()=>clearTimeout(timer);
  },[model,saving,error]);
  function update(fields) {
    set(prev=>({...prev,dirty:true,document:{...prev.document,...fields}}));
  }
  function openRef(ref) {go(page,ref);}
  if(!doc) return error?<div className="inline-error">{error}</div>:<Empty>正在打开…</Empty>;
  const prompt=mode==='prompt';
  const quick=data.studio.quick;
  const map=doc.type==='map';
  const editable=doc.type!=='view';
  const notice=doc.pending?'已提交给下一次读取任务单的 Agent。生成结果会自动显示。':'';
  const editor=<PromptBox text={doc.text || ''} quick={quick} title={map?'对应的 Prompt':'Prompt 正文'} onChange={text=>update({text})}/>;
  return <div className="studio-editor" data-studio-dirty={dirty?'yes':'no'}>
    <TitleBar title={titles[page]}>
      {prompt ? <Button icon={ArrowLeft} onClick={()=>go('prompt')}>返回</Button>:<ViewTabs mode={mode} go={go} page={page}/>}
    <div className="studio-meta">
      {mode==='grid' && <>
        <select title={doc.title} aria-label="选择表格" value={id} onChange={e=>go(page,e.target.value===page?'@grid':'@sheet-'+e.target.value)}>
          <option value={page}>项目节点表</option>{sheets.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}
        </select>
        <Button icon={Table2} title="新建表格" aria-label="新建表格" onClick={()=>create(true)}>新建表格</Button>
      </>}
      {doc.type==='sheet' && !renaming ? <button className="text-action sheet-rename" onClick={()=>rename(true)}>改名</button> :
        editable ? <input className="doc-name" autoFocus={renaming} onBlur={()=>{if(doc.title.trim())rename(false);}} aria-label="文档名称" value={doc.title} maxLength={180} onChange={e=>update({title:e.target.value})}/>:
        <span className="studio-hint" title="视图改名和批注保留原文">{doc.nodes.filter(n=>n.ref).length} 条关联</span>}
      <small className="doc-state" role="status">{dirty?'草稿待保存':model.version?<><CircleCheck size={15}/> 已保存 · v{model.version}</>:'来自当前项目'}</small>
    </div>
      <div className="studio-actions">
        <Button title="历史" aria-label="历史" icon={History} disabled={!model.version || saving || dirty} onClick={()=>viewHistory(true)}>历史</Button>
        <Button icon={Save} title="保存" aria-label="保存" tone="primary" disabled={saving || !doc.title.trim()} onClick={()=>save()}>{saving?'保存中…':'保存'}</Button>
      </div>
    </TitleBar>
    {error && <div className="inline-error studio-line">{error}
      <Button onClick={()=>{set(null);readAgain(n=>n+1);fail('');}}>放弃草稿并重读</Button>
      <CopyText text={JSON.stringify(doc)} label="复制草稿"/></div>}
    {doc.type==='prompt' && <section className="panel direct-prompt">{editor}</section>}
    {mode==='grid' && <Sheet project={project} doc={doc} update={update} openRef={openRef}/>}
    {(map || mode==='map') && <Board target={route.id?.startsWith('@map-') ? route.id.slice(5) : null} data={data} doc={doc} update={update} openRef={openRef}>
      {map && <div className="generation">
        {editor}
        <Button icon={Send} disabled={saving} tone="primary" onClick={()=>save({...doc,pending:!doc.pending})}>{doc.pending?'取消生成请求':'交给 AI 生成'}</Button>
        {notice && <small role="status">{notice}</small>}
        <CopyText label="复制层级与生成要求" text={withQuick('请根据以下架构写一份可执行的 Prompt。\n'+outline(doc.nodes),quick)}/>
      </div>}
    </Board>}
    {creating && <NewDocument page={page} type="sheet" go={go} write={write} close={()=>create(false)}/>}
    {history && <Modal title="版本历史" onClose={()=>viewHistory(false)} className="studio-history">
      <Changes data={data} id={id} close={()=>viewHistory(false)} restore={old=>save(old)}/>
    </Modal>}
  </div>;
}
