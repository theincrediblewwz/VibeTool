import { createPortal } from 'react-dom';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { pageOf, textPages } from './paging.js';
import { readingPages, spans } from './reading.js';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Copy, FolderOpen, Plus, X } from 'lucide-react';
import { batchStatus, writeClipboard } from './data.js';

export function Button({ children, icon: Icon, tone = 'secondary', className = '', ...props }) {
  return <button className={`button button--${tone} ${className}`} type="button" {...props}>{Icon && <Icon size={18} strokeWidth={1.9} />}{children}</button>;
}

export function TextAction({ children, arrow = false, icon: Icon, ...props }) {
  return <button className="text-action" type="button" {...props}>{Icon && <Icon size={18} />}{children}{arrow && <ArrowRight size={18} />}</button>;
}

export const Toolbar = createContext(null);

// Native details keeps screen reader, Enter and Space behavior. Arrow keys
// mirror the folder controls even when a disclosure is used outside a tree.
export function Disclosure({ children, title }) {
  return <summary className="disclosure" title={title} onKeyDown={event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.currentTarget.parentElement.open = event.key === 'ArrowRight';
  }}>
    <ChevronRight className="folder-chevron" size={24} strokeWidth={2.35} aria-hidden="true" />
    {children}
  </summary>;
}

export function TitleBar({ title, description, action, actionLabel, actionIcon = Plus, children }) {
  const mount = useContext(Toolbar);
  const bar = <div className="title-bar"><h1 title={description}>{title}</h1>
    {children}
    {action && <Button tone="primary" icon={actionIcon} title={actionLabel} aria-label={actionLabel} onClick={action}>{actionLabel}</Button>}
  </div>;
  return mount ? createPortal(bar, mount) : bar;
}

export function Status({ tone = 'neutral', children }) {
  return <span className={`status status--${tone}`}>{children}</span>;
}

export function BatchStatus({ batch }) {
  const [label, tone] = batchStatus(batch);
  return <Status tone={tone}>{label}</Status>;
}

export function Empty({ children, icon: Icon = FolderOpen, action }) {
  return <div className="empty"><Icon size={26} strokeWidth={1.5} /><p>{children}</p>{action}</div>;
}

export function Command({ command, className = '', copyLabel = '复制命令' }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timeout = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timeout);
  }, [copied]);
  return <div className={`command ${className}`}><code>{command}</code><button type="button" className="icon-button"
    aria-label={copied ? '已复制' : copyError ? '复制失败，重试' : copyLabel}
    title={copied ? '已复制' : copyError ? '复制失败，重试' : copyLabel}
    onClick={async () => {
      try { await writeClipboard(command); setCopied(true); setCopyError(false); }
      catch { setCopyError(true); }
    }}>{copied ? <Check size={18} /> : <Copy size={18} />}</button></div>;
}

export function Row({ children, className = '', arrow = false, ...props }) {
  return <button className={`item-row ${className}`} type="button" {...props}>{children}{arrow && <ChevronRight size={19} className="row-arrow" />}</button>;
}

export function Modal({ title, children, onClose, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    dialog.querySelector('[data-autofocus]')?.focus({ preventScroll: true });
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} className={`modal ${className}`} aria-label={title}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === ref.current) onClose(); }}>
    <div className="modal-content">
      <header className="modal-header"><h2>{title}</h2><button type="button" className="icon-button" aria-label="关闭" onClick={onClose}><X size={21} /></button></header>
      {children}
    </div>
  </dialog>;
}

export function LabeledText({ label, children }) {
  return <section className="labeled-text"><h3>{label}</h3><div>{children}</div></section>;
}

export function Tokens({ values, empty }) {
  if (!values?.length) return empty ? <span className="muted">{empty}</span> : null;
  return <ul className="tokens">{values.map((value) => <li key={value}><code>{value}</code></li>)}</ul>;
}

export function PageRows({ children, index, selectedId }) {
  const list = useRef(null);
  useEffect(() => {
    const box = list.current;
    const row = box.querySelector('[aria-current="true"]');
    if (!row) { box.scrollTop = 0; return; }
    const bounds = box.getBoundingClientRect();
    const position = row.getBoundingClientRect();
    if (position.top < bounds.top) box.scrollTop += position.top - bounds.top;
    else if (position.bottom > bounds.bottom) box.scrollTop += position.bottom - bounds.bottom;
  }, [index, selectedId]);
  return <div ref={list} className="paged-rows" key={index}>{children}</div>;
}

export function DetailPages({ items, label, size = 10, children, text = false }) {
  const [index, setIndex] = useState(0);
  const { rows, pager } = pageOf(items, null, size, index);
  return <>
    <Pager {...pager} label={label + '分页'} change={setIndex} showCount={!text} />
    {children(rows, pager.index * size)}
  </>;
}

function Inline({ text }) {
  return spans(text).map(({ type, text }, i) => type === 'code' ? <code key={i}>{text}</code> :
    type === 'bold' ? <strong key={i}>{text}</strong> : text);
}

function Reading({ blocks }) {
  return <div className="reading">{blocks.map((block, i) => {
    if (block.type === 'code') return <pre key={i}><code>{block.lines.join('\n')}</code></pre>;
    if (block.type === 'heading') return <h4 key={i} data-level={block.level}><Inline text={block.text} /></h4>;
    if (block.type === 'list') return <ul key={i}>{block.items.map(({ indent, check, text }, j) =>
      <li key={j} style={{ marginLeft: indent + 'ch' }}>{check != null && (check === ' ' ? '☐ ' : '☑ ')}<Inline text={text} /></li>)}</ul>;
    return <p key={i}><Inline text={block.lines.join('\n')} /></p>;
  })}</div>;
}

export function DetailText({ children, label, className = '', readable = false }) {
  const pages = useMemo(() => textPages(children), [children]);
  const views = useMemo(() => readable && readingPages(pages), [pages, readable]);
  const [raw, setRaw] = useState(false);
  const [index, setIndex] = useState(0);
  const { rows, pager } = pageOf(pages, null, 1, index);
  return <>
    {(views || pages.length > 1) && <div className="reading-tools">
      <Pager {...pager} change={setIndex} label={label + '分页'} showCount={false} />
      {views && <button type="button" className="source-toggle" aria-pressed={raw}
        aria-label={label + '原文'} onClick={() => setRaw(!raw)}>{raw ? '返回排版' : '查看原文'}</button>}
    </div>}
    {views && !raw ? <Reading blocks={views[pager.index]} /> : <p className={'paragraph ' + className}>{rows[0]}</p>}
  </>;
}

export function Pager({ total, size, index, change, label = "翻页", showCount = true }) {
  const pages = Math.ceil(total / size);
  if (pages < 2) return null;
  return <nav aria-label={label} className="history-pager">
    <Button aria-label="上一页" title="上一页" icon={ChevronLeft} disabled={!index} onClick={() => change(index - 1)}>上一页</Button>
    <select aria-label="页码" value={index} onChange={e => change(Number(e.target.value))}>
      {Array.from({ length: pages }, (_, i) => <option key={i} value={i}>{i + 1} / {pages}</option>)}
    </select>
    <Button aria-label="下一页" title="下一页" icon={ChevronRight} disabled={index + 1 >= pages} onClick={() => change(index + 1)}>下一页</Button>
    {showCount && <small aria-live="polite">第 {index * size + 1}–{Math.min(total, (index + 1) * size)} 条，共 {total} 条</small>}
  </nav>;
}
