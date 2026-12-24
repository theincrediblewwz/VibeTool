import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArchiveRestore, Check, ChevronDown, CircleAlert, Folder, Images, GitBranch, House, Layers3,
  Video, MessageSquareText, Menu, NotebookText, Plug, Plus, Power, Search, SlidersHorizontal, Terminal, Trash2,
} from 'lucide-react';
import { PromptLibrary, ProjectView } from './studio.jsx';
import { Changes } from './changes.jsx';
import { Quotes } from './quotes.jsx';
import { Capture } from './capture.jsx';
import { desktop, useRecorder } from './recorder.js';
import { Workbench } from './workbench.jsx';
import { Batches } from './batches.jsx';
import { Gallery, Library } from './library.jsx';
import { Connection, Records, Rules } from './operations.jsx';
import { Editor } from './dialogs.jsx';
import { getWorkspace, kinds, locationFor, parseLocation, send, titles } from './data.js';
import { Button, Empty, Modal, Row, Toolbar } from './ui.jsx';

const primary = [['home', House], ['batches', GitBranch], ['architecture', Layers3], ['resources', Folder], ['art', Images], ['capture', Video], ['records', NotebookText]];
const secondary = [['rules', SlidersHorizontal], ['connect', Plug], ['prompt', MessageSquareText]];
const searchShortcut = /^mac/i.test(navigator.userAgentData?.platform ?? navigator.platform) ? '⌘ K' : 'Ctrl K';

function Sidebar({ data, page, go, edit, mobile, closeNav }) {
  const [expanded, setExpanded] = useState(false);
  const control = useRef(null);
  const sidebar = useRef(null);
  useEffect(() => {
    if (mobile) sidebar.current.querySelector('[aria-current="page"]')?.focus();
  }, [mobile]);
  useEffect(() => {
    if (!expanded) return;
    const dismiss = e => { if (!control.current?.contains(e.target)) setExpanded(false); };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [expanded]);
  const project = data.project;
  const recorder = useRecorder();
  function openProjectEditor(mode, item) {
    setExpanded(false);
    edit({ mode, item });
  }
  function nav(items) {
    return items.map(([id, Icon]) => <button key={id} type="button" aria-current={page === id ? 'page' : undefined}
      className={`nav-link ${page === id ? 'selected' : ''}`} onClick={() => { setExpanded(false); go(id); }}>
      <Icon size={23} strokeWidth={1.85} /><span>{titles[id]}</span></button>);
  }
  return <aside id="navigation" ref={sidebar} className={`sidebar ${mobile ? 'sidebar--open' : ''}`}
    onKeyDown={e => { if (mobile && e.key === 'Escape' && !expanded) closeNav(); }}>
    <button type="button" className="brand" onClick={() => go('home')}><span className="brand-icon"><Terminal size={26} strokeWidth={2.4} /></span>VibeTool</button>
    <div className="project-control" ref={control} onKeyDown={event => {
      if (expanded && event.key === 'Escape') {
        setExpanded(false);
        control.current.querySelector('.project-trigger').focus();
      }
    }}>
      <button className="project-trigger" type="button" title={project.name} aria-expanded={expanded} aria-label={`切换项目，当前 ${project.name}`} onClick={() => setExpanded(!expanded)}>
        <span><strong>{project.name}</strong><small>{project.demo ? '示例项目' : '当前项目'}</small></span><ChevronDown size={20} /></button>
      {expanded && <div className="project-menu" aria-label="项目列表">
        {data.projects.map((item) => <button type="button" key={item.id} aria-current={item.id === project.id || undefined} onClick={() => { setExpanded(false); go('home', null, item.id); }}>
          <span>{item.name}</span>{item.id === project.id && <Check size={17} />}</button>)}
        <div className="project-menu-tools">
          <button type="button" onClick={() => openProjectEditor('project')}><Plus size={17} />新建项目</button>
          <button type="button" onClick={() => openProjectEditor('project-trash')}><ArchiveRestore size={17} />项目回收站</button>
          <button type="button" className="project-delete" onClick={() => openProjectEditor('delete-project', project)}>
            <Trash2 size={17} />删除当前项目
          </button>
        </div>
      </div>}
    </div>
    <nav aria-label="主导航">{nav(primary)}<hr />{nav(secondary)}</nav>
    {recorder.phase !== 'idle' ? <button className="rec-status" onClick={() => go('capture')}>
      {recorder.phase === 'recording' ? '● 录制中 · ' + desktop.recordKey : recorder.phase === 'retry' ? '录屏待保存' : '录屏处理中…'}
    </button> : <div className="sidebar-footer"><i />本地工作区
      {window.vibeToolDesktop?.windowAction && <button className="quit-workspace" type="button" aria-label="退出 VibeTool"
        title="退出 VibeTool 和本地后台（Ctrl+Shift+Q）" onClick={() => window.vibeToolDesktop.windowAction('confirm-quit')}>
        <Power size={15} />退出
      </button>}
    </div>}
  </aside>;
}

function SearchDialog({ project, search, onClose, openEntry }) {
  const [query, setQuery] = useState(search.path ?? '');
  const [result, setResult] = useState({ query: '', items: [], error: '' });
  const [selected, setSelected] = useState(0);
  const hits = useRef(null);
  const ready = result.query === query.trim();
  const filePath = Boolean(search.path && query.trim() === search.path);
  const sourceLog = search.sourceLog;
  useEffect(() => {
    const lookup = query.trim();
    if (!lookup) return undefined;
    const controller = new AbortController();
    const wait = setTimeout(() => {
      send({ action: 'search', project, query: lookup, filePath, sourceLog }, controller.signal).then(({ results }) =>
        setResult({ query: lookup, items: results, error: '' })).catch((error) => {
        if (error.name !== 'AbortError') setResult({ query: lookup, items: [], error: error.message });
      });
    }, 160);
    return () => { clearTimeout(wait); controller.abort(); };
  }, [filePath, project, query, sourceLog]);
  const pick = (item) => { onClose(); openEntry(item); };
  return <Modal title="搜索工作区" onClose={onClose} className="search-dialog">
    <label className="inline-search search-input"><Search size={22} /><input aria-label="搜索任务、模块、资源" data-autofocus
      placeholder="输入功能、编号、报错或文件路径…" value={query} onChange={(event) => { setSelected(0); setQuery(event.target.value); }}
      onKeyDown={(event) => {
        if (!ready || !result.items.length || event.nativeEvent.isComposing) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const next = Math.max(0, Math.min(result.items.length - 1, selected + (event.key === 'ArrowDown' ? 1 : -1)));
          setSelected(next);
          hits.current.children[next]?.scrollIntoView({ block: 'nearest' });
        }
        if (event.key === 'Enter') { event.preventDefault(); pick(result.items[selected]); }
      }} /></label>
    <div className="search-results" ref={hits} aria-live="polite">
      {!query.trim() ? <div className="quiet-empty">例如「预览空白」或「src/preview/resolve.ts」</div> :
        !ready ? <div className="quiet-empty">搜索中…</div> :
          result.error ? <div className="inline-error">{result.error}</div> : result.items.length ? result.items.map((item, index) =>
            <Row key={item.id} className={`search-result ${selected === index ? 'selected' : ''}`} onMouseMove={() => setSelected(index)}
              arrow onClick={() => pick(item)}><span className="search-type">{kinds[item.kind]}</span>
              <span><strong>{item.title}</strong><small>{item.description || item.id}</small></span></Row>) :
            <Empty icon={Search}>{filePath ? '没有其他条目关联这个文件。' : '没有匹配的条目。'}</Empty>}
    </div>
  </Modal>;
}

function useLocation() {
  const [route, setRoute] = useState(parseLocation);
  useEffect(() => {
    const handler = () => setRoute(parseLocation());
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);
  return route;
}

function useWorkspace(project) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const revision = useRef(0);
  const reload = useCallback(async (signal, projectId = project) => {
    const request = ++revision.current;
    try {
      const result = await getWorkspace(projectId, signal);
      if (request === revision.current) { setData(result); setError(''); }
    } catch (err) {
      if (request === revision.current && err.name !== 'AbortError') {
        if (err.status === 410) setData(null);
        setError(err.message);
      }
    }
  }, [project]);
  useEffect(() => {
    const controller = new AbortController();
    const update = () => { if (!document.hidden) reload(controller.signal); };
    reload(controller.signal);
    const timer = setInterval(update, 3000);
    window.addEventListener('focus', update);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', update);
    };
  }, [reload]);
  return { data, error, reload };
}

export function App() {
  const route = useLocation();
  const [toolbar, setToolbar] = useState(null);
  const { data, error, reload } = useWorkspace(route.project);
  const [editor, edit] = useState(null);
  const [search, setSearch] = useState(null);
  const [mobile, setMobile] = useState(false);
  const menu = useRef(null);
  function closeNav() {
    setMobile(false);
    requestAnimationFrame(() => menu.current?.focus());
  }
  useEffect(() => {
    const wide = matchMedia('(min-width: 971px)');
    function reset() { if (wide.matches) setMobile(false); }
    wide.addEventListener('change', reset);
    return () => wide.removeEventListener('change', reset);
  }, []);
  const [toast, setToast] = useState(null);
  const close = () => edit(null);
  const beforeNavigate = useRef(null);
  const go = async (page, id = null, project = data?.project?.id) => {
    if (beforeNavigate.current && !(await beforeNavigate.current())) return;
    location.hash = locationFor(page, id, project).slice(1);
    setMobile(false);
  };

  useEffect(() => { window.scrollTo(0, 0); }, [route.page, route.project, route.id]);
  const modalOpen = Boolean(editor);
  const hasProject = Boolean(data?.project);
  useEffect(() => {
    const handler = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && hasProject && !modalOpen && !document.querySelector('dialog[open]:not(.search-dialog)')) {
        event.preventDefault();
        setMobile(false);
        setSearch((open) => open ? null : {});
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [hasProject, modalOpen]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  async function mutate(input, message) {
    const result = await send({ project: data.project?.id, requestId: crypto.randomUUID(), ...input });
    if (input.action === 'delete-project') {
      go('home', null, null);
      await reload(undefined, null);
    } else {
      await reload();
    }
    if (message) setToast({ message, error: false });
    return result;
  }

  async function write(input, message) {
    try { return await mutate(input, message); }
    catch (err) { setToast({ message: err.message, error: true }); return null; }
  }

  function openEntry(item) {
    if (item.kind === 'resource' && data.records.some(r => r.id === item.id && r.clipId)) return go('capture', item.id);
    if (item.kind === 'proposal') return edit({ mode: 'review', id: item.id });
    if (item.kind === 'rule') return go('rules', item.id);
    const page = { batch: 'batches', architecture: 'architecture', interface: 'architecture', resource: 'resources',
      feedback: 'records', log: 'records', quote: 'records' }[item.kind];
    if (page) go(page, item.id);
  }

  if (!data || (route.project && data.project?.id !== route.project)) {
    return <main className="loading-screen">
      <div className="brand-icon"><Terminal size={25} /></div><h1>VibeTool</h1>
      {error ? <><p>{error}</p><Button onClick={() => {
        edit(null);
        setSearch(null);
        if (route.project) go('home', null, null);
        else reload();
      }}>返回工作台</Button></> :
        <p role="status">正在读取工作区…</p>}
    </main>;
  }

  const editorDialog = editor && <Editor key={editor.mode + (editor.item?.id ?? editor.id ?? '')} editor={editor}
    data={data} close={close} write={mutate} go={go} openEntry={openEntry} />;
  const feedbackToast = toast && <div className={`toast ${toast.error ? 'toast--error' : ''}`} role="status">
    {toast.error ? <CircleAlert size={20} /> : <Check size={20} />}{toast.message}</div>;
  if (!data.project) return <main className="loading-screen workspace-empty">
    <div className="brand-icon"><Terminal size={25} /></div><h1>暂无项目</h1>
    <div className="actions">
      <Button tone="primary" icon={Plus} onClick={() => edit({ mode: 'project' })}>新建项目</Button>
      <Button icon={ArchiveRestore} onClick={() => edit({ mode: 'project-trash' })}>项目回收站</Button>
    </div>
    {editorDialog}
    {feedbackToast}
  </main>;

  const pageProps = { data, reload, route, go, beforeNavigate, edit, write, openEntry,
    openFile: (path, sourceLog) => setSearch({ path, sourceLog }) };
  const studioView = ['batches','architecture','resources','art'].includes(route.page) && route.id?.startsWith('@');
  const pages = {
    prompt: <PromptLibrary key={data.project.id} {...pageProps} />,
    home: <Workbench {...pageProps} />,
    batches: <Batches key={data.project.id} {...pageProps} />,
    architecture: <Library key={`architecture-${data.project.id}`} {...pageProps} />,
    capture: <Capture key={data.project.id} {...pageProps} />,
    art: <Gallery key={data.project.id} {...pageProps} />,
    resources: <Library key={`resources-${data.project.id}`} resource {...pageProps} />,
    records: route.id === '@changes' ? <Changes key={data.project.id} {...pageProps} />
      : route.id === '@quotes' || route.id?.startsWith('Q-') ? <Quotes key={data.project.id} {...pageProps} />
      : <Records key={data.project.id} {...pageProps} />,
    rules: <Rules key={data.project.id} {...pageProps} />,
    connect: <Connection {...pageProps} />,
  };
  return <div className="app-shell">
    {mobile && <button className="mobile-scrim" type="button" aria-label="关闭导航" onClick={closeNav} />}
    <Sidebar key={data.project.id} data={data} page={route.page} go={go} edit={edit} mobile={mobile} closeNav={closeNav} />
    <div className="content-shell" inert={mobile}>
      <header className="top-bar">
        <button type="button" ref={menu} className="icon-button mobile-menu-button" aria-label="打开导航"
          aria-controls="navigation" aria-expanded={mobile} onClick={() => setMobile(!mobile)}><Menu size={23} /></button>
        <div ref={setToolbar} className="tools-mount" />
        <span className="fallback-title">{titles[route.page]}</span>
        <button type="button" className="global-search" aria-label="搜索工作区" onClick={() => setSearch({})}><Search size={21} />
          <span>搜索任务、模块、资源…</span><kbd>{searchShortcut}</kbd></button>
      </header>
      <main className="page-content">
        {error && <div className="inline-error" role="status">{error}</div>}
        {data.storageUnavailable && <div className="inline-error storage-notice">
          <span>找不到项目数据库。请重新选择包含原数据库的目录。</span>
          <Button onClick={() => edit({ mode: 'project', item: data.project })}>更新项目位置</Button>
        </div>}
        <Toolbar.Provider value={toolbar}>
          {studioView ? <ProjectView key={data.project.id+route.page} {...pageProps}/> : pages[route.page]}
        </Toolbar.Provider>
      </main>
    </div>
    {editorDialog}
    {search && <SearchDialog search={search} project={data.project.id} onClose={() => setSearch(null)} openEntry={openEntry} />}
    {feedbackToast}
  </div>;
}
