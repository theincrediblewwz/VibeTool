import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bold, ImagePlus, Italic, Plus, Trash2, X } from 'lucide-react';
import { Button, Modal, Pager } from './ui.jsx';
import { nameOf } from './tree.js';

const fonts = ['Microsoft YaHei', 'SimSun', 'KaiTi', 'SimHei', 'PingFang SC', 'Arial', 'Georgia', 'Consolas'];
const labels = ['微软雅黑', '宋体', '楷体', '黑体', '苹方'];
function columnWidth(name) {
  if (/^(图标|标记|信物|序号|品质|评级|卢恩|权重|状态|图稿|编号|类别|来源|进度|处理进度)$/.test(name)) return 100;
  return /效果|意见|说明|想法|选择|调整|详细|数值|备注/.test(name) ? 218 : 150;
}
function cellStyle(c) {
  return { backgroundColor:c.fill, color:c.color, fontFamily:c.font, fontSize:c.size,
    fontWeight:c.bold ? 700:400, fontStyle:c.italic?'italic':undefined, textAlign:c.align };
}

export function Sheet({ doc, update, openRef, project }) {
  const [active, select] = useState({row:doc.nodes[0]?.id, col:0});
  const [page, turn] = useState(0);
  const [query, search] = useState('');
  const [error, warn] = useState('');
  const [preview, show] = useState('');
  const file = useRef(null);
  const scroll = useRef(null);
  const added = useRef(null);
  const linked = doc.type === 'view';
  const pinPair = linked || (doc.columns.length > 1 && /^(图标|标记|序号|编号)$/.test(doc.columns[0]) && columnWidth(doc.columns[1]) === 150);
  const firstWidth = linked ? 150 : columnWidth(doc.columns[0]);
  const index = useMemo(()=>new Map(doc.nodes.map(n => [n.id,n])),[doc.nodes]);
  const filtered = query ? doc.nodes.filter(n => [n.title,n.alias,n.note,n.ref,...(n.cells ?? []).map(c=>c.text)]
    .join(' ').toLowerCase().includes(query.toLowerCase())) : doc.nodes;
  const current = Math.min(page, Math.max(0, Math.ceil(filtered.length/30)-1));
  const rows = filtered.slice(current*30,current*30+30);
  useLayoutEffect(() => {
    scroll.current.scrollTop = 0;
  }, [current, query]);
  useLayoutEffect(() => {
    if (!added.current || added.current !== active.row) return;
    added.current = null;
    scroll.current.scrollTop = scroll.current.scrollHeight;
    scroll.current.scrollLeft = 0;
    scroll.current.querySelector('tbody tr:last-child textarea')?.focus({ preventScroll: true });
  }, [active.row]);
  const row = rows.find(n=>n.id===active.row) ?? rows[0];
  const col = Math.min(active.col,doc.columns.length-1);
  const cell = row?.cells?.[col] ?? {};
  const patch = (id, delta) => update({nodes:doc.nodes.map(r=>r.id===id ? {...r,...delta}:r)});
  function change(delta,r=row,i=col) {
    if (!r || i<0) return;
    const cells=[...(r.cells ?? [])];
    while(cells.length<=i) cells.push({text:''});
    cells[i]={...cells[i],...delta};
    patch(r.id,{cells});
  }
  function image(input) {
    if (!input) return;
    if (input.size>8*1024*1024 || !/^image\/(png|jpeg|webp|gif)$/.test(input.type)) {
      warn('请选择 8 MB 内的 PNG、JPEG、GIF 或 WebP。');return;
    }
    warn('');
    const reader=new FileReader();
    const target={id:row.id,col};
    reader.onload=()=>actions.current?.setImage(target,reader.result);
    reader.onerror=()=>warn('无法读取图片。');
    reader.readAsDataURL(input);
  }
  function addRow() {
    const id=crypto.randomUUID();
    added.current = id;
    update({nodes:[...doc.nodes,{id,title:linked?'新节点':'',parent:'',note:'',cells:[]}]});
    turn(Math.floor(doc.nodes.length/30)); search('');select({row:id,col:0});
  }
  const actions=useRef(null);
  useLayoutEffect(()=>{
    actions.current={change,image,setImage(target,src) {
      const r=index.get(target.id);
      if (r && target.col<doc.columns.length) change({image:src,imageId:undefined}, r, target.col);
    }};
    return ()=>{actions.current=null;};
  });
  return <section className="panel grid-panel">
    <div className="sheet-bar">
      <input type="search" aria-label="搜索表格" placeholder="筛选行…" value={query} onChange={e=>{search(e.target.value);turn(0);}}/>
      <fieldset disabled={!row || col<0} className="format-bar">
        <select value={cell.font || fonts[0]} aria-label="字体" onChange={e=>change({font:e.target.value})}>
          {fonts.map((f,i)=><option key={f} value={f}>{labels[i] || f}</option>)}
        </select>
        <select aria-label="字号" value={cell.size ?? 15} onChange={e=>change({size:Number(e.target.value)})}>
          {Array.from({length:65},(_,i)=><option key={i}>{8+i}</option>)}
        </select>
        <button title="粗体" aria-pressed={!!cell.bold} onClick={()=>change({bold:!cell.bold})}><Bold size={16}/></button>
        <button title="斜体" aria-pressed={!!cell.italic} onClick={()=>change({italic:!cell.italic})}><Italic size={16}/></button>
        <label title="文字颜色">A<input type="color" aria-label="文字颜色" value={cell.color || '#11141e'} onChange={e=>change({color:e.target.value})}/></label>
        <label title="填充颜色">填充<input type="color" aria-label="填充颜色" value={cell.fill || '#ffffff'} onChange={e=>change({fill:e.target.value})}/></label>
        <select value={cell.align || 'left'} aria-label="对齐" onChange={e=>change({align:e.target.value})}>
          <option value="left">左对齐</option><option value="center">居中</option><option value="right">右对齐</option>
        </select>
        <button title="插入图片" onClick={()=>file.current.click()}><ImagePlus size={17}/>图片</button>
        <input ref={file} hidden type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={e=>{image(e.target.files[0]);e.target.value='';}}/>
        {(cell.image || cell.imageId) && <button title="移除图片" onClick={()=>change({image:undefined,imageId:undefined})}><X size={17}/></button>}
      </fieldset>
      <Button icon={Plus} onClick={addRow}>行</Button>
      <Button icon={Plus} disabled={doc.columns.length>=60} onClick={()=>update({columns:[...doc.columns,'新列']})}>列</Button>
      {!linked && row && <button className="icon-button" title="删除选中行" onClick={()=>update({nodes:doc.nodes.filter(n=>n.id!==row.id)})}><Trash2 size={17}/></button>}
    </div>
    {error && <div className="inline-error">{error}</div>}
    <div ref={scroll} className={'sheet-scroll'+(pinPair?' pin-pair':'')} style={{'--first-width': firstWidth+'px'}}>
      <table className="studio-grid">
        <colgroup><col style={{width:44}}/>{linked && <><col style={{width:150}}/><col style={{width:150}}/><col style={{width:218}}/></>}
          {doc.columns.map((h,i)=><col key={i} style={{width:columnWidth(h)}}/>)}
        </colgroup>
        <thead><tr><th>#</th>{linked && <><th>上级</th><th>节点名称</th><th>修改意见</th></>}
          {doc.columns.map((h,i)=><th key={i}><input value={h} aria-label={'列名 '+(i+1)} onChange={e=>update({columns:doc.columns.map((c,j)=>i===j?e.target.value:c)})}/>
            {doc.columns.length>1 && <button className="del-col" title="移除此列" onClick={()=>{
              if (!window.confirm('移除这一列及列内内容？可从保存的历史版本恢复。')) return;
              update({columns:doc.columns.filter((_,j)=>i!==j),nodes:doc.nodes.map(n=>({...n,cells:n.cells?.filter((_,j)=>i!==j)}))});
            }}><X size={14}/></button>}</th>)}
        </tr></thead>
        <tbody>{rows.map((n,k)=><tr key={n.id}>
          <th>{current*30+k+1}</th>
          {linked && <><td>{n.parent ? nameOf(index.get(n.parent)):'顶层'}</td>
            <td><textarea aria-label="节点名称" value={n.alias ?? n.title} onChange={e=>patch(n.id,{[n.ref?'alias':'title']:e.target.value})}/>
              {n.ref && <button className="text-action" onClick={()=>openRef(n.ref)}>原条目 ↗</button>}</td>
            <td><textarea aria-label="修改意见" value={n.note ?? ''} onChange={e=>patch(n.id,{note:e.target.value})}/></td></>}
          <EditableCells actions={actions} columns={doc.columns} n={n} activeCol={row?.id===n.id ? col:-1}
            project={project} position={current*30+k+1} select={select} show={show}/>
        </tr>)}</tbody>
      </table>
    </div>
    {!rows.length && <div className="empty">当前没有匹配的行</div>}
    <Pager total={filtered.length} size={30} index={current} change={turn} label="表格翻页"/>
    {preview && <Modal title="单元格图片" onClose={()=>show('')} className="cell-preview"><img src={preview} alt="原图"/></Modal>}
  </section>;
}


// Keep the other 29 rows and their images mounted while typing in one cell.
const EditableCells = memo(function EditableCells({actions, columns, n, activeCol, project, position, select, show}) {
  return <>
          {columns.map((h,i)=>{
            const c=n.cells?.[i] ?? {};
            const src=c.image || (c.imageId && '/api/studio-image/'+project+'/'+c.imageId);
            return <td key={i} title={c.text} style={cellStyle(c)} className={activeCol===i?'picked-cell':''}
              onPointerDown={()=>select({row:n.id,col:i})}>
              {src && <button className="cell-pic" title="查看大图" onClick={()=>show(src)}><img src={src} alt={c.text || h} loading="lazy"/></button>}
              <textarea className={src && !c.text?'cell-caption':''} aria-label={'第 '+(position)+' 行 '+h} value={c.text ?? ''} rows={2}
                onFocus={()=>select({row:n.id,col:i})} onChange={e=>actions.current.change({text:e.target.value},n,i)}
                onPaste={e=>{if(e.clipboardData.files[0]){e.preventDefault();actions.current.image(e.clipboardData.files[0]);}}}/>
            </td>;
          })}
  </>;
});
