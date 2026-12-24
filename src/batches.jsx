import { ViewTabs, BranchLink } from './view-tabs.jsx';
import { pageOf } from './paging.js';
import { useState } from 'react';
import { CheckSquare, ClipboardList, FileText, Layers3, Pencil, Play, Search, Target } from 'lucide-react';
import { date, groupBatches, outcomes } from './data.js';
import { HistoryFolder, HistoryPager, HistoryStatus, useHistory } from './history.jsx';
import { BatchStatus, Button, DetailPages, DetailText, Empty, LabeledText, Pager, PageRows, Row, Status, TextAction, TitleBar } from './ui.jsx';

export function LogDetail({ log, openFile, showStatus = true }) {
  return <div className="log-detail">
    <div className="detail-meta"><time>{date(log.createdAt, true)}</time>
      <span>{log.actor === 'ai' ? 'AI' : '手动记录'}</span>
      {showStatus && <Status tone={log.outcome === 'passed' ? 'green' : log.outcome === 'failed' ? 'red' : 'neutral'}>{outcomes[log.outcome] ?? '进展'}</Status>}
    </div>
    <LabeledText label={log.kind === 'progress' ? '当前进展' : '实际改动'}><DetailText label="记录">{log.summary}</DetailText></LabeledText>
    {log.verification && <LabeledText label="验证结果"><DetailText label="验证结果">{log.verification}</DetailText></LabeledText>}
    {log.remaining && <LabeledText label="遗留项"><DetailText label="遗留项">{log.remaining}</DetailText></LabeledText>}
    {Boolean(log.files?.length) && <LabeledText label="相关文件"><DetailPages items={log.files} label="相关文件">
      {rows => <ul className="tokens file-tokens">{rows.map((file) => <li key={file}><button type="button" className="file-token"
        aria-label={`查找文件 ${file}`} onClick={() => openFile(file, log.id)}><Search size={13} /><code>{file}</code></button></li>)}
      </ul>}</DetailPages></LabeledText>}
    {log.commit && <LabeledText label="提交编号"><code>{log.commit}</code></LabeledText>}
  </div>;
}

function BatchCell({ icon: Icon, label, children }) {
  return <section className="batch-cell"><h3><Icon size={19} />{label}</h3>{children}</section>;
}

function BatchDetail({ batch, data, go, edit, write, openEntry, openFile }) {
  const [page, setPage] = useState(1);
  const history = useHistory({ project: data.project.id, batch: batch.id, page, timeline: true, revision: data.history?.revision });
  const logs = history.result?.logs ?? [];
  const related = batch.refs.map((ref) => data.records.find((record) => record.id === ref)).filter(Boolean);
  const running = batch.status === 'running' && batch.execution;
  const past = data.proposals.filter((item) => item.batchId === batch.id && item.status === 'approved');
  return <article className="panel record-detail batch-detail">
    <header className="record-header"><div>
      <div className="detail-meta"><BatchStatus batch={batch} /><code>{batch.id}</code>{batch.phase && <span>{batch.phase}</span>}</div>
      <h2>{batch.title}</h2>
    </div><Button icon={Pencil} onClick={() => edit({ mode: 'batch', item: batch })}>编辑</Button></header>
    <BranchLink page="batches" data={data} go={go} item={batch}/>
    {batch.pending.length > 0 && <div className="attention">这批有待确认的变更。
      <DetailPages items={batch.pending} label="待确认提案">{rows => rows.map(id =>
        <TextAction key={id} arrow onClick={() => edit({ mode: 'review', id })}>{data.proposals.find(p => p.id === id)?.title || '查看提案'}</TextAction>)}
      </DetailPages></div>}
    {past.length > 0 && <div className="notice">已确认的方案 <DetailPages items={past} label="已确认提案">{rows =>
      rows.map(item => <TextAction key={item.id} onClick={() => edit({ mode: 'review', id: item.id })}>{item.title}</TextAction>)}
    </DetailPages></div>}
    <div className="batch-detail-grid">
      <BatchCell label="目标" icon={Target}><DetailText label="目标">{batch.objective}</DetailText></BatchCell>
      <BatchCell label="改动范围" icon={Layers3}><DetailText label="范围">{batch.scope}</DetailText></BatchCell>
      <BatchCell label="验收条件" icon={CheckSquare}><DetailPages items={batch.acceptance} label="验收条件">
        {rows => <ul className="acceptance-list">{rows.map(value =>
          <li key={value}><i className={batch.status === 'done' ? 'checked-box' : ''} />{value}</li>)}</ul>}
      </DetailPages></BatchCell>
      <BatchCell label="关联资料" icon={FileText}>
        {related.length ? <DetailPages items={related} label="关联资料">{rows =>
          <ul className="reference-list">{rows.map(item => <li key={item.id}><TextAction onClick={() => openEntry(item)}>{item.title}</TextAction></li>)}</ul>}
        </DetailPages> : <p className="muted">暂无关联资料。</p>}
        {batch.dependencies.length > 0 && <div className="dependency-links"><span>前置批次</span>
          <DetailPages items={batch.dependencies} label="前置批次">{rows =>
            rows.map(id => <TextAction key={id} onClick={() => go('batches', id)}>{id}</TextAction>)}</DetailPages></div>}
      </BatchCell>
    </div>
    {batch.steps.length > 0 && <section className="batch-steps">
      <h3>执行步骤</h3><DetailPages items={batch.steps} label="执行步骤">{(rows, offset) =>
        <ol start={offset + 1}>{rows.map(step => <li key={step}>{step}</li>)}</ol>}</DetailPages>
    </section>}
    <section className="detail-section">
      <header className="section-heading"><h3><ClipboardList size={20} />执行记录</h3>
        <div className="actions">
          {running ? <>
            <Button onClick={() => edit({ mode: 'log', item: batch, progress: true })}>记进展</Button>
            <Button tone="primary" disabled={Boolean(batch.pending.length)} onClick={() => edit({ mode: 'log', item: batch })}>提交结果</Button>
          </> : batch.status !== 'done' && <Button icon={Play} tone="primary"
            disabled={Boolean(batch.missing.length || batch.pending.length)}
            onClick={() => write({ action: 'start', batchId: batch.id }, '已领取这批任务')}>领取批次</Button>}
        </div>
      </header>
      <HistoryPager request={history} label="批次执行记录分页" onPage={setPage} />
      {logs.length ? <ol className="timeline">{logs.map((log) => <li key={log.id}><LogDetail log={log} openFile={openFile} /></li>)}</ol> :
        <HistoryStatus request={history} empty="中途保存的进展和收工验收会显示在这里。" />}
    </section>
  </article>;
}

export function Batches({ data, route, go, edit, write, openEntry, openFile }) {
  const id = route.id ?? data.project.currentBatchId ?? data.nextBatchId;
  const selected = data.batches.find((item) => item.id === id) ?? data.batches[0];
  const ordered = groupBatches(data.batches).flatMap(([, phases]) => [...phases.values()].flat());
  const { rows, pager } = pageOf(ordered, selected);
  const grouped = groupBatches(rows);
  return <>
    <TitleBar title="任务路线" actionLabel="新建批次" action={() => edit({ mode: 'batch' })}><ViewTabs page="batches" go={go}/></TitleBar>
    {selected ? <div className="split-layout">
      <aside className="panel side-list history-tree task-tree">
        <Pager {...pager} label="任务路线分页" change={next => go('batches', ordered[next * pager.size].id)} />
        <PageRows index={pager.index} selectedId={selected?.id}>
        {grouped.map(([goal, phases]) => {
          const groups = [...phases].map(([phase, batches]) => ({ phase, batches, active: batches.includes(selected) }));
          const active = groups.some((group) => group.active);
          return <HistoryFolder key={`${goal}:${active}`} title={goal} defaultOpen={active}>
            {groups.map(({ phase, batches, active: phaseActive }) => <HistoryFolder key={`${phase}:${phaseActive}`} title={phase} defaultOpen={phaseActive}>
              {batches.map((batch) => <Row key={batch.id} aria-current={selected.id === batch.id ? 'true' : undefined}
                className={`side-row ${selected.id === batch.id ? 'selected' : ''}`}
                onClick={() => go('batches', batch.id)}>
                <code>{batch.id}</code><span>{batch.title}</span>
              </Row>)}
            </HistoryFolder>)}
          </HistoryFolder>;
        })}
        </PageRows>
      </aside>
      <BatchDetail key={`${data.project.id}:${selected.id}`} batch={selected} data={data} edit={edit} go={go} write={write} openEntry={openEntry} openFile={openFile} />
    </div> : <div className="panel"><Empty icon={ClipboardList}>还没有批次。新建一批后，可以按长期目标和阶段查看。</Empty></div>}
  </>;
}
