import { useEffect, useState } from 'react';
import { cliConnection, date, idList, kinds, lines, outcomes, send, stages } from './data.js';
import { ProposalDetail } from './operations.jsx';
import { Button, Command, Disclosure, Empty, LabeledText, Modal, Status, TextAction } from './ui.jsx';

function Field({ label, name, value, required = false, multiline = false, autoFocus = false, ...props }) {
  return <label className="field"><span>{label}{required && <i aria-hidden="true"> *</i>}</span>
    {multiline ? <textarea name={name} defaultValue={value} required={required} rows={3} data-autofocus={autoFocus || undefined} {...props} /> :
      <input name={name} defaultValue={value} required={required} data-autofocus={autoFocus || undefined} {...props} />}</label>;
}

const value = (form, name) => String(form.get(name) ?? '').trim();

function Form({ close, label, onSave, archive = false, tone = 'primary', children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <form className="editor-form" onSubmit={async (event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = await onSave(fields, event.nativeEvent.submitter?.value);
      if (result) close();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }}>
    {children}
    {error && <div className="inline-error" role="alert">{error}</div>}
    <footer className="form-actions">
      {archive && <Button tone="danger" type="submit" value="archive" disabled={busy}>{archive}</Button>}
      <div className="actions"><Button onClick={close} disabled={busy} data-autofocus={tone === 'danger' || undefined}>取消</Button>
        <Button type="submit" tone={tone} disabled={busy}>{busy ? '保存中…' : label}</Button></div>
    </footer>
  </form>;
}

function DeleteProject({ item, write, close }) {
  return <Form close={close} label="移到回收站" tone="danger" onSave={() =>
    write({ action: 'delete-project', project: item.id }, '项目已移到回收站')}>
    <p>将「{item.name}」移到项目回收站？仓库文件和项目记录会保留，恢复后可以继续使用。</p>
  </Form>;
}

function ProjectTrash({ data, write, close, go }) {
  const [restoring, setRestoring] = useState(null);
  const [error, setError] = useState('');
  const projects = data.deletedProjects ?? [];
  if (!projects.length) return <Empty>回收站里暂无项目。</Empty>;
  async function restore(project) {
    setRestoring(project.id);
    setError('');
    try {
      const result = await write({ action: 'restore-project', project: project.id }, '项目已恢复');
      go('home', null, result.project.id);
      close();
    } catch (err) {
      setError(err.message);
    } finally {
      setRestoring(null);
    }
  }
  return <>
    <ul className="project-trash">
      {projects.map((project) => <li key={project.id}>
        <div><strong>{project.name}</strong><small className="muted">{date(project.deletedAt, true)}</small></div>
        <Button aria-label={`恢复 ${project.name}`} disabled={Boolean(restoring)} onClick={() => restore(project)}>
          {restoring === project.id ? '恢复中…' : '恢复'}
        </Button>
      </li>)}
    </ul>
    {error && <div className="inline-error" role="alert">{error}</div>}
  </>;
}

function DirectoryField({ label, name, initial, hint }) {
  const [directory, setDirectory] = useState(initial ?? '');
  const choose = window.vibeToolDesktop?.chooseDirectory;
  return <div className="directory-field">
    <label className="field"><span>{label}</span>
      <input name={name} value={directory} onChange={(event) => setDirectory(event.target.value)} />
      {hint && <small>{hint}</small>}
    </label>
    {choose && <Button onClick={async () => {
      const selected = await choose();
      if (selected) setDirectory(selected);
    }}>选择文件夹</Button>}
  </div>;
}

function ProjectEditor({ item, write, close, go }) {
  return <Form close={close} label={item ? '保存项目' : '创建项目'} onSave={async (form) => {
    const result = await write({ action: item ? 'update-project' : 'create-project', data: {
      name: value(form, 'name'), repoPath: value(form, 'repoPath'), description: value(form, 'description'),
      dataPath: value(form, 'dataPath'),
    } }, item ? '项目已更新' : '项目已创建');
    if (result && !item) go('home', null, result.project.id);
    return result;
  }}>
    <Field label="项目名称" name="name" value={item?.name} required autoFocus maxLength={100} />
    <DirectoryField label="仓库目录" name="repoPath" initial={item?.repoPath} />
    <DirectoryField label="外部数据目录" name="dataPath" initial={item?.dataPath}
      hint="可选。绑定仓库后，默认存到仓库下的 .vibetool 目录。" />
    <Field label="项目说明" name="description" value={item?.description} multiline />
  </Form>;
}

function BatchEditor({ item, data, write, close, go }) {
  return <Form close={close} label={item ? '保存批次' : '创建批次'} archive={item ? '归档批次' : false}
    onSave={async (form, operation) => {
      if (operation === 'archive') {
        const result = await write({ action: 'archive-batch', id: item.id, version: item.version }, '批次已归档');
        if (result) go('batches');
        return result;
      }
      const input = {
        title: value(form, 'title'), objective: value(form, 'objective'), scope: value(form, 'scope'),
        goal: value(form, 'goal'), phase: value(form, 'phase'), steps: lines(value(form, 'steps')), acceptance: lines(value(form, 'acceptance')),
        dependencies: idList(value(form, 'dependencies')), refs: form.getAll('refs'),
        order: value(form, 'order') ? Number(value(form, 'order')) : null,
      };
      const result = await write({ action: item ? 'update-batch' : 'create-batch', id: item?.id, version: item?.version, data: input },
        item ? '批次已更新' : '批次已创建');
      if (result) go('batches', result.batch.id);
      return result;
    }}>
    <Field label="批次名称" name="title" value={item?.title} required autoFocus maxLength={180} />
    <div className="form-grid"><Field label="长期目标" name="goal" value={item?.goal} />
      <Field label="阶段" name="phase" value={item?.phase} /></div>
    <Field label="目标" name="objective" value={item?.objective} required multiline />
    <Field label="改动范围" name="scope" value={item?.scope} required multiline />
    <Field label="执行步骤" name="steps" value={item?.steps?.join('\n')} multiline placeholder="可填多个步骤，每行一条" />
    <Field label="验收条件" name="acceptance" value={item?.acceptance.join('\n')} required multiline placeholder="每行一条可以验证的条件" />
    <div className="form-grid">
      <Field label="前置批次" name="dependencies" value={item?.dependencies.join(' ')} placeholder="例如 B-001 B-002" />
      <Field label="队列顺序" name="order" value={item?.order} placeholder="留空时排到队列末尾" type="number" min="0" step="1" />
    </div>
    <ReferenceField records={data.records} selected={item?.refs} />
  </Form>;
}

function ReferenceField({ records, selected }) {
  const options = records.filter((item) => !['rule', 'feedback'].includes(item.kind));
  if (!options.length) return null;
  return <label className="field"><span>关联资料</span><select name="refs" multiple size={Math.min(options.length, 4)} defaultValue={selected ?? []}>
    {options.map((item) => <option key={item.id} value={item.id}>{item.title} · {kinds[item.kind]}</option>)}
  </select><small>可按住 ⌘ 或 Ctrl 选择多项。</small></label>;
}

async function readPrototype(files, entry) {
  const selected = files.filter(file => /\.(html?|css|js|png|jpe?g|gif|webp|svg|woff2?|json)$/i.test(file.name));
  if (!entry || !selected.some(file => file.webkitRelativePath === entry)) throw new Error('请选择 HTML 入口。');
  if (selected.length > 500 || selected.reduce((n, file) => n + file.size, 0) > 6_000_000) {
    throw new Error('请单独整理交互稿目录，最多 500 个文件、合计 6 MB。');
  }
  const assets = await Promise.all(selected.map(async file => ({
    path: file.webkitRelativePath, base64: (await readFile(file)).base64,
  })));
  return readFile(new File([JSON.stringify({ entry, files: assets })], entry.split('/').pop(), {
    type: 'application/vnd.vibetool.prototype+json',
  }));
}

function ResourceTags({ item, groups }) {
  const [text, setText] = useState(item?.tags?.join('，') ?? '');
  const selected = text.split(/[,，]/).map(tag => tag.trim()).filter(Boolean);
  const [chosen, setGroup] = useState('稿件');
  const group = groups.some(g => g.name === chosen) ? chosen : groups[0]?.name;
  return <div className="tag-picker">
    <label className="field"><span>素材标签</span>
      <input name="tags" value={text} placeholder="用逗号分隔，可输入新标签" onChange={e => setText(e.target.value)} /></label>
    <div className="tag-options"><select aria-label="标签组" value={group} onChange={e => setGroup(e.target.value)}>
      {groups.map(g => <option key={g.name}>{g.name}</option>)}</select>
      {groups.find(g => g.name === group)?.tags.map(tag => <button type="button" key={tag}
        aria-pressed={selected.includes(tag)} onClick={() => setText((selected.includes(tag)
          ? selected.filter(value => value !== tag)
          : [...selected.filter(value => group !== '进度' || !groups.find(g => g.name === '进度').tags.includes(value)), tag]).join('，'))}>{tag}</button>)}
    </div>
  </div>;
}

async function readFile(file) {
  if (file.size > 8_388_608) throw new Error('附件须小于或等于 8 MB。');
  const payload = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('读取附件失败。'));
    reader.readAsDataURL(file);
  });
  return { name: file.name, mime: /\.html?$/i.test(file.name) && !file.type.includes('prototype+json') ? 'text/html' : file.type || (file.name.endsWith('.txt') ? 'text/plain' : ''), base64: payload };
}

function EntryEditor({ item, scope, kind, data, write, close, go, art }) {
  const [type, setType] = useState(kind);
  const [folder, setFolder] = useState([]);
  const isRule = type === 'rule';
  const architecture = ['architecture', 'interface'].includes(type);
  const protectedEntry = architecture || isRule;
  const resource = type === 'resource';
  const feedback = type === 'feedback';
  const nav = item?.clipId ? 'capture' : art ? 'art' : resource ? 'resources' : feedback ? 'records' : isRule ? 'rules' : 'architecture';
  return <Form close={close} label={protectedEntry ? '提交提案' : '保存'} archive={item ? protectedEntry ? '提议归档' : '归档' : false}
    onSave={async (form, operation) => {
      const patch = {
        title: value(form, 'title'), category: value(form, 'category'), body: value(form, 'body'),
        motivation: value(form, 'motivation'), design: value(form, 'design'), paths: lines(value(form, 'paths')),
      };
      if (form.has('refs')) patch.refs = form.getAll('refs');
      if (resource) {
        const url = value(form, 'url');
        if (url !== item?.url) patch.url = url;
        const file = form.get('file');
        patch.tags = value(form, 'tags').split(/[,，]/).map(tag => tag.trim()).filter(Boolean);
        if (art && !item && !patch.tags.includes('美术资源')) patch.tags.push('美术资源');
        if (folder.length && file?.size) throw new Error('请在单个附件和交互稿目录中选择一项。');
        if (folder.length) patch.attachment = await readPrototype(folder, value(form, 'entry'));
        else if (file?.size) patch.attachment = await readFile(file);
        else if (form.get('removeFile')) patch.attachment = null;
      }
      const result = await write({
        action: 'change', kind: type, scope, op: operation === 'archive' ? 'archive' : item ? 'update' : 'create',
        id: item?.id, version: item?.version, data: operation === 'archive' ? {} : patch,
        reason: value(form, 'reason'), impact: value(form, 'impact'), verificationPlan: value(form, 'verificationPlan'),
        batchId: value(form, 'batchId') || undefined,
      }, protectedEntry ? '提案已提交，等待确认' : operation === 'archive' ? '内容已归档' : '内容已保存');
      if (result?.record) go(nav, operation === 'archive' ? (feedback ? 'feedback' : null) : result.record.id);
      return result;
    }}>
    {!item && architecture && <label className="field"><span>内容类型</span>
      <select value={type} onChange={(event) => setType(event.target.value)}><option value="architecture">模块与决策</option><option value="interface">公共接口</option></select></label>}
    <Field label="标题" name="title" value={item?.title} required autoFocus maxLength={180} />
    {resource && <datalist id="art-categories">
      {[...new Set(['美术素材', '枪械', '人物', '风景', '天空', '水体', '交互原型', '界面设计', '场景美术', '角色设计', '道具与装备', '材质与特效', '图标与字体', '参考资料', '验证截图',
        ...data.records.filter(r => r.kind === 'resource' && r.category).map(r => r.category)])].map(c => <option key={c} value={c} />)}
    </datalist>}
    {!feedback && <Field label="分类" name="category" list={resource ? 'art-categories' : undefined} value={item?.category ?? (art ? '美术素材' : undefined)} placeholder={resource ? '例如 UI 设计、美术素材、接口文档' : '例如 流程、模块或决策'} />}
    {architecture && <Field label="动机与取舍" name="motivation" value={item?.motivation} multiline />}
    <Field label={isRule ? '规则内容' : feedback ? '发现与建议' : '用途与说明'} name="body" value={item?.body} multiline required={isRule || feedback} />
    {architecture && <Field label={type === 'interface' ? '接口约定' : '详细设计'} name="design" value={item?.design} multiline />}
    {resource && <>
      <ResourceTags item={item} groups={data.tagGroups ?? []} />
      <Field label="资源链接" name="url" value={item?.url} placeholder="https://…" />
      {!item?.clipId && <>
      <label className="field"><span>本地附件（最多 8 MB）</span><input name="file" type="file" accept="image/jpeg,image/png,image/gif,image/webp,application/pdf,text/plain,text/html,.html,.htm" />
        {item?.file && <small>当前附件 · {item.file.name}</small>}</label>
      <details><Disclosure>导入含脚本、样式和图片的交互稿目录</Disclosure>
        <label className="field"><small>仅选择专用目录。将收录其中的网页、脚本、样式、图片、字体和 JSON，合计最多 6 MB。</small>
          <input type="file" webkitdirectory="" onChange={e => setFolder([...e.target.files])} /></label>
        {folder.length > 0 && <label className="field">入口文件<select name="entry" required>
          {folder.filter(f => /\.html?$/i.test(f.name)).map(f =>
            <option key={f.webkitRelativePath}>{f.webkitRelativePath}</option>)}</select></label>}
      </details>
      {item?.file && <small>选择附件将替换原稿。如需保留原稿，请在素材详情中使用「上传新版本图片」。</small>}
      {item?.file && <label className="check-field"><input name="removeFile" type="checkbox" />移除当前附件</label>}
      </>}
    </>}
    {!isRule && !feedback && <><Field label="代码或验证入口" name="paths" value={item?.paths.join('\n')} multiline placeholder="每行一个仓库内的路径" />
      <ReferenceField records={data.records.filter((record) => record.id !== item?.id)} selected={item?.refs} /></>}
    {protectedEntry && <div className="form-section">
      <Field label="变更理由" name="reason" required multiline />
      <div className="form-grid"><Field label="影响范围" name="impact" multiline /><Field label="验收方式" name="verificationPlan" multiline /></div>
      <label className="field"><span>相关批次</span><select name="batchId" defaultValue="">
        <option value="">项目层面的提案</option>{data.batches.filter((item) => item.status !== 'done').map((batch) =>
          <option key={batch.id} value={batch.id}>{batch.id} {batch.title}</option>)}</select></label>
    </div>}
  </Form>;
}

function LogEditor({ batch, progress, write, close }) {
  return <Form close={close} label={progress ? '保存进展' : '提交结果'} onSave={(form) => write({
    action: progress ? 'progress' : 'finish', batchId: batch.id, executionId: batch.execution.id,
    summary: value(form, 'summary'), verification: value(form, 'verification'), remaining: value(form, 'remaining'),
    files: lines(value(form, 'files')), commit: value(form, 'commit'),
    stage: value(form, 'stage') || undefined, outcome: value(form, 'outcome') || undefined,
  }, progress ? '进展已保存' : '执行结果已写回')}>
    {progress ? <label className="field"><span>当前阶段</span><select name="stage" defaultValue={batch.execution.stage}>
      {stages.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label> :
      <label className="field"><span>验收状态</span><select name="outcome" defaultValue="passed">
        <option value="passed">通过</option><option value="pending">待验证</option><option value="failed">未通过</option></select></label>}
    <Field label={progress ? '实际进展' : '实际改动'} name="summary" multiline required autoFocus />
    <Field label="验证证据" name="verification" multiline placeholder="执行过的命令或手动检查，以及实际结果" />
    <Field label="遗留项" name="remaining" multiline />
    <Field label="改动文件" name="files" multiline placeholder="每行一个路径" />
    <Field label="提交编号" name="commit" />
  </Form>;
}

function BriefProposals({ proposals, title, tone, onOpen }) {
  if (!proposals.length) return null;
  return <LabeledText label={title}>
    <ul className={`brief-proposals brief-proposals--${tone}`}>
      {proposals.map((proposal) => <li key={proposal.id}>
        <TextAction arrow onClick={() => onOpen({ id: proposal.id, kind: 'proposal' })}>{proposal.title}</TextAction>
        <p className="paragraph">{proposal.reason}</p>
        {proposal.verificationPlan && <p className="paragraph"><strong>验收方式</strong> {proposal.verificationPlan}</p>}
      </li>)}
    </ul>
  </LabeledText>;
}

function BriefProgress({ log }) {
  if (!log) return <LabeledText label="最近进展"><p className="muted">暂无进展记录。</p></LabeledText>;
  const outcome = outcomes[log.outcome];
  const tone = log.outcome === 'passed' ? 'green' : log.outcome === 'failed' ? 'red' : 'neutral';
  return <>
    <LabeledText label="最近进展">
      <time className="detail-meta" dateTime={log.createdAt}>{date(log.createdAt, true)}</time>
      <p className="paragraph">{log.summary}</p>
    </LabeledText>
    <LabeledText label="验证结果">
      <div className="brief-evidence">
        {outcome && <Status tone={tone}>{outcome}</Status>}
        <p className={log.verification ? 'paragraph' : 'muted'}>{log.verification || '暂无验证证据。'}</p>
      </div>
    </LabeledText>
    <LabeledText label="遗留项">
      <p className={log.remaining ? 'paragraph' : 'muted'}>{log.remaining || '暂无遗留项记录。'}</p>
    </LabeledText>
  </>;
}

function Brief({ data, close, openEntry }) {
  const [context, setContext] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    send({ action: 'context', project: data.project.id }, controller.signal).then(setContext).catch((err) => {
      if (err.name !== 'AbortError') setError(err.message);
    });
    return () => controller.abort();
  }, [data.project.id]);
  if (error) return <div className="inline-error">{error}</div>;
  if (!context) return <div className="quiet-empty">正在读取任务单…</div>;
  const batch = context.batch;
  const follow = (item) => { close(); openEntry(item); };
  return <div className="brief">
    {batch ? <>
      <div className="detail-meta"><code className="id-chip">{batch.id}</code></div><h3>{batch.title}</h3>
      <BriefProposals proposals={context.pendingProposals} title="待确认提案" tone="pending" onOpen={follow} />
      <BriefProposals proposals={context.approvedProposals} title="已确认提案" tone="approved" onOpen={follow} />
      <LabeledText label="目标"><p className="paragraph">{batch.objective}</p></LabeledText>
      <LabeledText label="改动范围"><p className="paragraph">{batch.scope}</p></LabeledText>
      {batch.steps.length > 0 && <LabeledText label="执行步骤"><ol>{batch.steps.map((item) => <li key={item}>{item}</li>)}</ol></LabeledText>}
      <LabeledText label="验收条件"><ul>{batch.acceptance.map((item) => <li key={item}>{item}</li>)}</ul></LabeledText>
      <BriefProgress log={context.latestProgress} />
      {context.references.length > 0 && <LabeledText label="相关资料"><div className="inline-links">
        {context.references.map((item) => <TextAction key={item.id} arrow onClick={() => follow(item)}>{item.title}</TextAction>)}
      </div></LabeledText>}
    </> : <Empty>当前没有可开工批次。</Empty>}
    {context.queueBlockers.map((item) => <div className="attention" key={item.id}>
      <strong>{item.id} {item.title}</strong>
      {item.missing.length > 0 && <span>等前置批次 {item.missing.join('、')}</span>}
      {item.pending.length > 0 && <span>待确认 {item.pending.join('、')}</span>}
    </div>)}
    <p className="link-note muted">{context.ruleGuidance}</p>
    {context.quoteGuidance && <p className="link-note muted">{context.quoteGuidance}</p>}
    {[['通用法则', context.globalRules], ['项目流程', context.projectRules]].map(([title, rules]) => <LabeledText key={title} label={title}>
      {rules.length ? <ul>{rules.map((item) => <li key={item.title}><strong>{item.title}</strong><p className="paragraph">{item.body}</p></li>)}</ul> :
        <p className="muted">此处暂无规则。</p>}
    </LabeledText>)}
    {context.studio?.position && <LabeledText label="当前批次位置"><p>{context.studio.position.path.join(' / ')}</p></LabeledText>}
    {context.studio?.requests.map(r=><LabeledText key={r.id} label={'待生成 Prompt · '+r.title}><Command command={'vibetool studio '+r.id}/></LabeledText>)}
    {context.studio?.changes.map(r=><LabeledText key={r.id+r.version} label={r.title+' · '+r.summary}><Command command={'vibetool diff '+r.id+' '+r.version}/></LabeledText>)}
    {!!context.quickRequirements?.length && <LabeledText label="本次快捷要求">
      <ol>{context.quickRequirements.map((item,i)=><li key={i}>{item}</li>)}</ol>
    </LabeledText>}
    <Command command={data.project.demo ? `vibetool start -p ${data.project.id} ${cliConnection()}` : 'vibetool start'} />
  </div>;
}

export function Editor({ editor, data, close, openEntry, write, go }) {
  const { mode, item, kind, scope } = editor;
  const form = { item, data, write, close, go };
  let title;
  let body;
  switch (mode) {
    case 'batch': title = item ? '编辑批次' : '新建批次'; body = <BatchEditor {...form} />; break;
    case 'project': title = item ? '编辑项目' : '新建项目'; body = <ProjectEditor {...form} />; break;
    case 'delete-project': title = '删除项目'; body = <DeleteProject {...form} />; break;
    case 'project-trash': title = '项目回收站'; body = <ProjectTrash {...form} />; break;
    case 'entry':
      title = ['resource', 'feedback'].includes(kind) ? `${item ? '编辑' : '添加'}${kinds[kind]}` : `${item ? '调整' : '新增'}${kinds[kind]}`;
      body = <EntryEditor art={editor.art} {...form} scope={scope} kind={kind} />; break;
    case 'log': title = editor.progress ? '记进展' : '提交结果'; body = <LogEditor batch={item} progress={editor.progress} write={write} close={close} />; break;
    case 'review':
      title = '查看提案';
      body = <ProposalDetail proposal={data.proposals.find((item) => item.id === editor.id)} data={data} write={write} close={close} />;
      break;
    case 'brief': title = 'AI 任务单'; body = <Brief data={data} close={close} openEntry={openEntry} />; break;
    default: return null;
  }
  return <Modal title={title} onClose={close}>{body}</Modal>;
}
