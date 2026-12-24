import { useSyncExternalStore } from 'react';

export const desktop = window.vibeToolDesktop?.feedback;
const listeners = new Set();
let state = { source: null, project: null, phase: 'idle', message: '' };
let job, pending;
const subscribe = callback => { listeners.add(callback); return () => listeners.delete(callback); };
export const useRecorder = () => useSyncExternalStore(subscribe, () => state);
function patch(update) {
  state = { ...state, ...update };
  listeners.forEach(fn => fn());
}

export async function arm(id, project) {
  if (state.phase !== 'idle') return;
  const source = await desktop.arm(id);
  patch({ source, project: source ? { id: project.id, name: project.name } : null, message: '' });
}

const warn = event => { event.preventDefault(); event.returnValue = true; };
function complete(message, saved) {
  job = null;
  patch({ phase: pending ? 'retry' : 'idle', message, saved });
  if (!pending) window.removeEventListener('beforeunload', warn);
  desktop.notice(false, message, !!pending);
}

async function upload() {
  patch({ phase: 'saving' });
  try {
    const result = await fetch('/api/recordings/' + pending.project + '/' + pending.id, {
      method: 'POST', headers: { 'Content-Type': 'video/webm' }, body: pending.blob,
    });
    const record = await result.json();
    if (!result.ok) throw new Error(record.error);
    pending = null;
    complete('已保存到 ' + state.project.name + ' · ' + record.title, record);
  } catch (error) { complete('未保存，可重试或下载到本机。' + error.message); }
}

export function download() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(pending.blob);
  a.download = pending.id + '.webm';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export function discard() {
  if (state.phase === 'retry' && window.confirm('确定放弃尚未入库的录屏？')) {
    pending = null;
    complete('已放弃未保存的录屏。');
  }
}

async function stop() {
  if (state.phase !== 'recording') return;
  patch({ phase: 'saving' });
  clearTimeout(job.timer);
  try {
    const { output, stream } = job;
    await output.finalize();
    stream.getTracks().forEach(track => track.stop());
    if (!output.target.buffer?.byteLength || !job.frames) throw new Error('未捕获画面，请检查窗口是否最小化。');
    pending = { project: state.project.id, id: crypto.randomUUID(), blob: new Blob([output.target.buffer], { type: 'video/webm' }) };
    await upload();
  } catch (error) {
    job?.stream.getTracks().forEach(track => track.stop());
    complete('录屏失败。' + error.message);
  }
}

export async function toggleRecording() {
  if (state.phase === 'recording') return stop();
  if (state.phase === 'retry') return upload();
  if (!state.source || state.phase !== 'idle') return;
  patch({ phase: 'starting', message: '', saved: null });
  let stream;
  try {
    const { Output, WebMOutputFormat, BufferTarget, MediaStreamVideoTrackSource } = await import('mediabunny');
    const id = await desktop.verify();
    if (id !== state.source.id) throw new Error('请重新选择录制源。');
    stream = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxWidth: 1280, maxHeight: 720, maxFrameRate: 30 } } });
    const [track] = stream.getVideoTracks();
    const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
    const current = job = { output, stream, frames: 0, bytes: 0 };
    const source = new MediaStreamVideoTrackSource(track, {
      codec: 'vp8', bitrate: 1500000, keyFrameInterval: 1, sizeChangeBehavior: 'contain',
      transform: { width: 1280, height: 720 },
      onEncodedPacket(packet) {
        current.frames++;
        current.bytes += packet.data.byteLength;
        if (current.bytes >= 84000000 && job === current) setTimeout(() => { if (job === current) stop(); }, 0);
      },
    }, { frameRate: 30, timestampBase: 'zero' });
    output.addVideoTrack(source);
    source.errorPromise.catch(error => {
      if (job !== current || state.phase === 'saving') return;
      clearTimeout(current.timer);
      stream.getTracks().forEach(t => t.stop());
      complete('编码失败。' + error.message);
    });
    await output.start();
    if (job !== current) return;
    track.onended = () => { if (job === current) stop(); };
    window.addEventListener('beforeunload', warn);
    current.timer = setTimeout(stop, 300000);
    patch({ phase: 'recording', started: Date.now() });
    desktop.notice(true, '正在录制 ' + state.source.name + ' · ' + desktop.recordKey + ' 停止');
  } catch (error) {
    stream?.getTracks().forEach(t => t.stop());
    complete('无法开始录屏。' + error.message);
  }
}
desktop?.onToggle(() => { if (state.phase !== 'retry') toggleRecording(); });
