import { pageOf } from './paging.js';
import { useEffect, useState } from 'react';
import { Mic, Video, Square, Pencil } from 'lucide-react';
import { Button, TitleBar, Row, Empty, Pager, PageRows } from './ui.jsx';
import { arm, desktop, discard, download, toggleRecording, useRecorder } from './recorder.js';
import { Player } from './player.jsx';

function Controls({ project, go, selectedClip }) {
  const { phase, source, message, saved, project: bound, started } = useRecorder();
  const [options, setOptions] = useState([]);
  const [sourceError, setSourceError] = useState('');
  const [selected, select] = useState('');
  const [query, setQuery] = useState('');
  const [threads, setThreads] = useState([]);
  const [target, setTarget] = useState(null);
  const [thread, setThread] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recording = phase === 'recording';
  useEffect(() => {
    if (!recording) return;
    const tick = () => setElapsed(Math.floor((Date.now() - started) / 1000));
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [started, recording]);
  useEffect(() => { desktop.target().then(setTarget).catch(err => setError(err.message)); }, []);
  async function run(fn) {
    setError('');
    try { await fn(); } catch (err) { setError(err.message); }
  }
  async function listSources() {
    select('');
    setOptions([]);
    setSourceError('');
    try {
      const found = await desktop.list();
      if (!found.length) throw new Error('没有可录制的窗口，请打开目标窗口后重试。');
      setOptions(found);
    } catch (err) {
      setSourceError(err.message.split('Error: ').at(-1));
    }
  }
  return <>
    <div className="feedback-options">
      <section className="panel">
        <h3><Video size={20} />游戏录屏 <kbd>{desktop.recordKey}</kbd></h3>
        <small>{source ? bound.name + ' · ' + source.name : '选择窗口或屏幕 · 720p / 30 fps · 无声 · 最长 5 分钟'}</small>
        <div className="capture-line">
          {!source ? <>
            <Button onClick={listSources}>获取窗口</Button>
            <select aria-label="选择录制源" value={selected} onChange={e => select(e.target.value)}>
              <option value="">选择录制源</option>
              {options.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <Button tone="primary" disabled={!selected} onClick={() => run(() => arm(selected, project))}>启用快捷键</Button>
          </> : phase === 'retry' ? <>
            <Button onClick={toggleRecording}>重试保存</Button><Button onClick={download}>下载原片</Button><Button onClick={discard}>放弃</Button>
          </> : <>
            <Button tone="primary" disabled={!['idle','recording'].includes(phase)} icon={recording ? Square : Video}
              onClick={toggleRecording}>{recording ? '停止并保存 · ' + elapsed + 's' : phase === 'idle' ? '开始录制' : '处理中…'}</Button>
            <Button disabled={phase !== 'idle'} onClick={() => run(() => arm(null))}>关闭快捷键</Button>
          </>}
        </div>
        {sourceError && <small role="alert">{sourceError} {desktop.mac &&
          <button className="text-action" onClick={() => run(() => desktop.settings())}>打开录屏权限设置</button>}</small>}
        {message && <small>{message} {saved && <button className="text-action" onClick={() => go('capture', saved.id, saved.projectId)}>查看</button>}</small>}
      </section>
      <section className="panel">
        <h3><Mic size={20} />语音草稿 <kbd>{desktop.voiceKey}</kbd></h3>
        {target ? <>
          <small title={target.cwd + ' · ' + target.id}>{target.title} · {target.id.slice(-8)}</small>
          <div className="capture-line">
            <Button tone="primary" onClick={() => run(() => desktop.draft())}>唤出草稿</Button>
            {selectedClip && <Button onClick={() => run(() => desktop.draft(project.id, selectedClip.id))}>带录屏写草稿</Button>}
            <Button onClick={() => run(async () => setTarget(await desktop.voice(null)))}>解除绑定</Button>
          </div>
          <small>{desktop.mac ? '在小窗中使用 macOS 听写或键盘输入。' : '小窗内按住右 Ctrl 说话。'}带录屏只插入读取命令，核对后再发送。</small>
        </> : <>
          <small>选择空闲的 Codex 对话。通过本机接口提交，确认后才发送。</small>
          <div className="capture-line">
            <input placeholder="输入对话标题，可留空" value={query} onChange={e => setQuery(e.target.value)} />
            <Button disabled={loading} onClick={() => run(async () => {
              setLoading(true); setThread('');
              try {
                const results = await desktop.threads(query);
                setThreads(results);
                if (!results.length) setError('没有匹配的 Codex 对话。');
              } finally { setLoading(false); }
            })}>{loading ? '读取中…' : '查找对话'}</Button>
          </div>
          {!!threads.length && <div className="capture-line">
            <select aria-label="接收对话" value={thread} onChange={e => setThread(e.target.value)}>
              <option value="">选择接收对话</option>
              {threads.map(t => <option key={t.id} value={t.id}>{t.title} · {t.cwd} · {t.id.slice(-8)}</option>)}
            </select>
            <Button disabled={!thread} onClick={() => run(async () => setTarget(await desktop.voice(thread)))}>启用语音</Button>
          </div>}
        </>}
      </section>
    </div>
    {error && <p role="alert" className="inline-error">{error}</p>}
  </>;
}

export function Capture({ data, route, go, reload, edit }) {
  const clips = data.records.filter(record => record.clipId).sort((a,b) => b.createdAt.localeCompare(a.createdAt));
  const selected = clips.find(c => c.id === route.id) ?? clips[0];
  const { rows, pager } = pageOf(clips, selected, 10);
  const { saved } = useRecorder();
  useEffect(() => { if (saved?.projectId === data.project.id) reload(); }, [saved, data.project.id, reload]);
  return <>
    <TitleBar title="录屏与反馈" />
    {desktop && <Controls selectedClip={selected} project={data.project} go={go} />}
    <div className="split-layout library-layout">
      <aside className="panel side-list">
        <div className="clip-heading">项目录屏 · {clips.length}</div>
        <Pager {...pager} label="录屏分页" change={next => go('capture', clips[next * pager.size].id)} />
        <PageRows index={pager.index} selectedId={selected?.id}>
        {rows.map(c => <Row key={c.id} aria-current={c === selected} className={'side-row library-row ' + (c.id === selected?.id ? 'selected' : '')}
          onClick={() => go('capture', c.id)}>
          <span><strong>{c.title}</strong><small>{(c.byteLength / 1048576).toFixed(1)} MB · {c.reviews?.length ?? 0} 条批注</small></span>
        </Row>)}
        </PageRows>
        {selected && <Button icon={Pencil} onClick={() => edit({ mode: 'entry', kind: 'resource', item: selected })}>编辑录屏资料</Button>}
      </aside>
      {selected ? <Player key={selected.id} record={selected} data={data} reload={reload} /> :
        <div className="panel placeholder-detail"><Empty icon={Video}>{desktop ? '选择窗口或屏幕后开始录制，保存后可逐帧播放、画图和写下修改意见。' : '在 Mac 或 Windows 桌面端录制后，可在这里逐帧播放、画图和写下修改意见。'}</Empty></div>}
    </div>
  </>;
}
