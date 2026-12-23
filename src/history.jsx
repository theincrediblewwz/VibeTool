import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Folder } from 'lucide-react';
import { getHistory } from './data.js';
import { Button, Pager } from './ui.jsx';

export function useHistory({ project, query = '', batch = '', focus = '', page = 1,
  detail = false, timeline = false, enabled = true, revision }) {
  const collection = JSON.stringify([project, query, batch, detail, timeline]);
  const key = JSON.stringify([collection, focus, page]);
  const [response, setResponse] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const previousQuery = useRef('');
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    const load = async () => {
      previousQuery.current = query;
      try {
        const result = await getHistory({ project, query, batch, focus, page, detail: Number(detail), timeline: Number(timeline) }, controller.signal);
        if (!controller.signal.aborted) setResponse({ key, collection, result });
      } catch (error) {
        if (!controller.signal.aborted) setResponse({ key, error: error.message });
      }
    };
    let timer;
    if (query && query !== previousQuery.current) timer = setTimeout(load, 150);
    else void load();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [attempt, batch, collection, detail, enabled, focus, key, page, project, query, revision, timeline]);

  if (!enabled) return {};
  const current = response?.key === key ? response : null;
  return { result: current?.result, error: current?.error, loading: !current,
    lastResult: response?.collection === collection ? response.result : undefined, retry: () => {
    setResponse(null);
    setAttempt((count) => count + 1);
  } };
}

export function HistoryStatus({ request, empty }) {
  if (request.loading) return <p className="quiet-empty" role="status">正在读取记录…</p>;
  if (request.error) return <div className="inline-error history-error" role="alert">
    <span>{request.error}</span><Button onClick={request.retry}>重试</Button>
  </div>;
  return empty ? <p className="quiet-empty">{empty}</p> : null;
}

export function HistoryPager({ request, onPage, label = '工作记录分页' }) {
  const result = request.result ?? request.lastResult;
  if (!result) return null;
  const { page, pageSize, total } = result;
  return <Pager label={label} total={total} size={pageSize} index={page - 1} change={index => onPage(index + 1)} />;
}

export function HistoryFolder({ title, count, defaultOpen = false, open, onOpen, className = '', children }) {
  const [expanded, setExpanded] = useState(defaultOpen);
  const visible = open ?? expanded;
  return <details className={`history-folder ${className}`} open={visible} onToggle={(event) => {
    const next = event.currentTarget.open;
    if (next !== visible) (onOpen ?? setExpanded)(next);
  }}>
    <summary title={title}><ChevronRight className="folder-chevron" size={15} aria-hidden="true" />
      <Folder size={17} aria-hidden="true" /><span>{title}</span>
      {count != null && <small>{count.toLocaleString('zh-CN')} 条</small>}
    </summary>
    {visible && children}
  </details>;
}
