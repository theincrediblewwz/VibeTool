import { createPortal } from 'react-dom';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { pageOf, textPages } from './paging.js';
import { ArrowRight, Check, ChevronRight, Copy, FolderOpen, Plus, X } from 'lucide-react';
import { batchStatus, writeClipboard } from './data.js';

export function Button({ children, icon: Icon, tone = 'secondary', className = '', ...props }) {
  return <button className={`button button--${tone} ${className}`} type="button" {...props}>{Icon && <Icon size={18} strokeWidth={1.9} />}{children}</button>;
}

export function TextAction({ children, arrow = false, icon: Icon, ...props }) {
  return <button className="text-action" type="button" {...props}>{Icon && <Icon size={18} />}{children}{arrow && <ArrowRight size={18} />}</button>;
}

export const Toolbar = createContext(null);

export function TitleBar({ title, description, action, actionLabel, actionIcon = Plus, children }) {
  const mount = useContext(Toolbar);
  const bar = <div className="title-bar"><h1 title={description}>{title}</h1>
    {children}
    {action && <Button tone="primary" icon={actionIcon} onClick={action}>{actionLabel}</Button>}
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

export function Command({ command, className = '' }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timeout = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timeout);
  }, [copied]);
  return <div className={`command ${className}`}><code>{command}</code><button type="button" className="icon-button"
    aria-label={copied ? '已复制' : copyError ? '复制失败，重试' : '复制命令'}
    title={copied ? '已复制' : copyError ? '复制失败，重试' : '复制命令'}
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

export function DetailText({ children, label, className = '' }) {
  const pages = useMemo(() => textPages(children), [children]);
  return <DetailPages items={pages} size={1} label={label} text>
    {([body]) => <p className={'paragraph ' + className}>{body}</p>}
  </DetailPages>;
}

export function Pager({ total, size, index, change, label = "翻页", showCount = true }) {
  const pages = Math.ceil(total / size);
  if (pages < 2) return null;
  return <nav aria-label={label} className="history-pager">
    <Button disabled={!index} onClick={() => change(index - 1)}>上一页</Button>
    <select aria-label="页码" value={index} onChange={e => change(Number(e.target.value))}>
      {Array.from({ length: pages }, (_, i) => <option key={i} value={i}>{i + 1} / {pages}</option>)}
    </select>
    <Button disabled={index + 1 >= pages} onClick={() => change(index + 1)}>下一页</Button>
    {showCount && <small aria-live="polite">第 {index * size + 1}–{Math.min(total, (index + 1) * size)} 条，共 {total} 条</small>}
  </nav>;
}
