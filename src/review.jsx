import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Eraser, Hand, Highlighter, PenLine, Redo2, Square, Undo2, Type } from 'lucide-react';
import { Button, Modal } from './ui.jsx';
import { send } from './data.js';

const tools = [
  ['move', '移动', Hand], ['pen', '画笔', PenLine], ['highlight', '荧光笔', Highlighter],
  ['erase', '橡皮', Eraser], ['arrow', '箭头', ArrowUpRight], ['rect', '矩形框', Square], ['text', '文字', Type],
];

function paint(ctx, stroke) {
  const { tool, points, size, color } = stroke;
  const [x, y] = points[0];
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = size;
  ctx.strokeStyle = ctx.fillStyle = color;
  if (tool === 'erase') ctx.globalCompositeOperation = 'destination-out';
  if (tool === 'highlight') ctx.globalAlpha = 0.36;
  if (tool === 'text') {
    ctx.font = 'bold ' + Math.max(14, size * 4) + 'px sans-serif';
    ctx.fillText(stroke.text, x, y);
  } else {
    ctx.beginPath();
    ctx.moveTo(x, y);
    if (tool === 'rect') {
      const [a, b] = points.at(-1);
      ctx.rect(x, y, a - x, b - y);
    } else if (tool === 'arrow') {
      const [a, b] = points.at(-1);
      const angle = Math.atan2(b - y, a - x);
      const length = Math.max(14, size * 3);
      ctx.lineTo(a, b);
      for (const offset of [-0.55, 0.55]) {
        ctx.moveTo(a, b);
        ctx.lineTo(a - length * Math.cos(angle + offset), b - length * Math.sin(angle + offset));
      }
    } else {
      ctx.lineTo(x + 0.01, y);
      for (const point of points) ctx.lineTo(...point);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function encode(canvas, name) {
  let url = canvas.toDataURL('image/png');
  if (url.length > 11000000) url = canvas.toDataURL('image/jpeg', 0.92);
  if (url.length > 11184812) throw new Error('画面大于 8 MB，请缩小原图后再试。');
  const [meta, base64] = url.split(',');
  const jpeg = meta.includes('jpeg');
  return { name: name + (jpeg ? '.jpg' : '.png'), mime: jpeg ? 'image/jpeg' : 'image/png', base64 };
}

export function Review({ record, review, source, frame, batches, close, saved }) {
  const stage = useRef(null);
  const base = useRef(null);
  const ink = useRef(null);
  const active = useRef(null);
  const [tool, setTool] = useState('pen');
  const [size, setSize] = useState(5);
  const [color, setColor] = useState('#ed3b36');
  const [text, setText] = useState('');
  const [note, setNote] = useState(review?.note ?? '');
  const [batch, setBatch] = useState(review?.batchId ?? '');
  const [history, setHistory] = useState({ strokes: [], cursor: 0 });
  const [zoom, setZoom] = useState(1);
  const [ready, setReady] = useState(false);
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const media = '/api/media/' + record.projectId + '/' + record.id + '/' + review?.id + '/';
  const { strokes, cursor } = history;

  function fit() {
    setZoom(Math.min((stage.current.clientWidth - 32) / base.current.width,
      (stage.current.clientHeight - 32) / base.current.height, 1));
  }
  useEffect(() => {
    let cancelled = false;
    async function init() {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = review ? media + 'base' : source;
      await image.decode();
      const data = review ? await fetch(media + 'strokes').then(r => r.json()) : [];
      if (cancelled) return;
      if (!Array.isArray(data)) throw new Error('无法读取笔迹。');
      const scale = Math.min(1, 4096 / Math.max(image.naturalWidth, image.naturalHeight));
      for (const canvas of [base.current, ink.current]) {
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      }
      base.current.getContext('2d').drawImage(image, 0, 0, base.current.width, base.current.height);
      setHistory({ strokes: data, cursor: data.length });
      setReady(true);
      fit();
    }
    init().catch(() => { if (!cancelled) setError('无法载入画面或笔迹。外链图片请先保存为本地附件。'); });
    return () => { cancelled = true; };
  }, [source, media, review]);

  function redraw() {
    const canvas = ink.current;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < cursor; i++) paint(ctx, strokes[i]);
  }
  useEffect(redraw, [history]);
  useEffect(() => {
    if (!dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function point(e) {
    const bounds = ink.current.getBoundingClientRect();
    return [Math.round((e.clientX - bounds.left) * ink.current.width / bounds.width),
      Math.round((e.clientY - bounds.top) * ink.current.height / bounds.height)];
  }
  function begin(e) {
    if (!ready || busy || active.current || e.button !== 0 || (compare && tool !== 'move')) return;
    if (tool === 'text' && !text.trim()) { setError('请先输入文字，再点选位置。'); return; }
    setError('');
    ink.current.setPointerCapture(e.pointerId);
    const stroke = { tool, size, color, points: [point(e)] };
    if (tool === 'text') stroke.text = text.trim();
    active.current = { id: e.pointerId, stroke, x: e.clientX, y: e.clientY };
    if (tool !== 'move') paint(ink.current.getContext('2d'), stroke);
  }
  function move(e) {
    const drag = active.current;
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.stroke.tool === 'move') {
      stage.current.scrollBy(drag.x - e.clientX, drag.y - e.clientY);
      drag.x = e.clientX;
      drag.y = e.clientY;
      return;
    }
    if (drag.stroke.tool === 'text') return;
    const points = drag.stroke.points;
    const next = point(e);
    if (['arrow','rect'].includes(drag.stroke.tool)) points[1] = next;
    else points.push(next);
    if (['highlight', 'arrow', 'rect'].includes(drag.stroke.tool)) {
      redraw();
      paint(ink.current.getContext('2d'), drag.stroke);
    } else paint(ink.current.getContext('2d'), { ...drag.stroke, points: points.slice(-2) });
  }
  function end(e) {
    if (active.current?.id !== e.pointerId) return;
    const { stroke } = active.current;
    active.current = null;
    if (stroke.tool === 'move') return;
    if (e.type === 'pointercancel') { redraw(); return; }
    setHistory({ strokes: [...strokes.slice(0, cursor), stroke], cursor: cursor + 1 });
    setDirty(true);
  }
  function step(delta) {
    if (active.current || busy || cursor + delta < 0 || cursor + delta > strokes.length) return;
    setCompare(false);
    setHistory({ strokes, cursor: cursor + delta });
    setDirty(true);
  }
  async function save() {
    setBusy(true);
    setError('');
    try {
      const canvas = document.createElement('canvas');
      canvas.width = base.current.width;
      canvas.height = base.current.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(base.current, 0, 0);
      ctx.drawImage(ink.current, 0, 0);
      const result = await send({ action: 'save-review', project: record.projectId, id: record.id,
        version: record.version, batchId: batch || undefined, requestId: crypto.randomUUID(),
        data: { note, frameIndex: review?.frameIndex ?? frame?.frameIndex, timeMs: review?.timeMs ?? frame?.timeMs, width: canvas.width, height: canvas.height, strokes: strokes.slice(0, cursor),
          base: encode(base.current, 'base'), composite: encode(canvas, 'composite') } });
      saved(result.review);
    } catch (err) { setBusy(false); setError(err.message); }
  }
  return <Modal title={record.clipId ? record.title + ' · 第 ' + ((review ?? frame).frameIndex + 1) + ' 帧' : record.title} className="art-review"
    onClose={() => { if (!busy && (!dirty || window.confirm('放弃尚未保存的改稿？'))) close(); }}>
    <div className="review-tools">
      {tools.map(([key, label, Icon]) => <button key={key} title={label} aria-label={label}
        aria-pressed={tool === key} onClick={() => { setTool(key); setCompare(false); }}><Icon size={18} /></button>)}
      <input type="color" aria-label="画笔颜色" value={color} onChange={e => setColor(e.target.value)} />
      <input type="range" aria-label="粗细" min="1" max="72" value={size} onChange={e => setSize(+e.target.value)} />
      {tool === 'text' && <input placeholder="输入后点击画面" maxLength={200} value={text} onChange={e => setText(e.target.value)} />}
      <button aria-label="撤销" title="撤销" disabled={!cursor} onClick={() => step(-1)}><Undo2 size={18} /></button>
      <button aria-label="重做" title="重做" disabled={cursor === strokes.length} onClick={() => step(1)}><Redo2 size={18} /></button>
      <button aria-pressed={compare} disabled={!ready} onClick={() => setCompare(!compare)}>对照原稿</button>
    </div>
    <div className="review-body">
      <div className="review-stage" ref={stage}>
        <div style={{ width: ready ? base.current.width * zoom : 1, height: ready ? base.current.height * zoom : 1 }}>
          <canvas ref={base} />
          <canvas ref={ink} style={{ opacity: compare ? 0 : 1, cursor: tool === 'move' ? 'grab' : 'crosshair' }}
            onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} />
        </div>
      </div>
      <aside>
        <label className="field">修改说明<textarea rows={5} maxLength={3000} placeholder="告诉 AI 哪些地方需要调整…" value={note}
          onChange={e => { setNote(e.target.value); setDirty(true); }} /></label>
        <label className="field">关联批次<select value={batch} onChange={e => { setBatch(e.target.value); setDirty(true); }}>
          <option value="">仅关联素材</option>
          {batches.map(b => <option key={b.id} value={b.id}>{b.id} {b.title}</option>)}
        </select></label>
        <div className="review-tools">
          <button onClick={() => setZoom(Math.max(0.02, zoom / 1.25))}>−</button>
          <button onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
          <button onClick={() => setZoom(Math.min(8, zoom * 1.25))}>＋</button>
          <button disabled={!ready} onClick={fit}>适应</button>
        </div>
        {error && <div role="alert" className="inline-error">{error}</div>}
        <Button tone="primary" disabled={!ready || busy} onClick={save}>{busy ? '正在保存…' : '保存新版本'}</Button>
      </aside>
    </div>
  </Modal>;
}
