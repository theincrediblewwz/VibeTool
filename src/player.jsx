import { pageOf } from './paging.js';
import { Pager } from './ui.jsx';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, StepBack, StepForward, PenLine } from 'lucide-react';
import { Button } from './ui.jsx';
import { Review } from './review.jsx';

function clock(ms) {
  return Math.floor(ms / 60000) + ':' + (ms % 60000 / 1000).toFixed(3).padStart(6, '0');
}

function locate(times, time) {
  let a = 0, b = times.length;
  while (a + 1 < b) {
    const mid = Math.floor((a + b) / 2);
    if (times[mid] <= time + 0.00001) a = mid;
    else b = mid;
  }
  return a;
}

export function Player({ record, data, reload }) {
  const [notePage, setNotePage] = useState(0);
  const [frames, setFrames] = useState([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [drawn, setDrawn] = useState(-1);
  const [session, setSession] = useState(null);
  const [annotation, setAnnotation] = useState(null);
  const [error, setError] = useState('');
  const video = useRef(null), canvas = useRef(null), sink = useRef(null);
  const url = '/api/media/' + record.projectId + '/' + record.id;
  useEffect(() => {
    let input, objectUrl, cancelled = false;
    const controller = new AbortController();
    async function load() {
      const { Input, BlobSource, WEBM, VideoSampleSink, EncodedPacketSink } = await import('mediabunny');
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error('找不到录屏。');
      const blob = await res.blob();
      if (cancelled) return;
      video.current.src = objectUrl = URL.createObjectURL(blob);
      input = new Input({ formats: [WEBM], source: new BlobSource(blob) });
      const track = await input.getPrimaryVideoTrack();
      if (!track || !await track.canDecode()) throw new Error('无法解码视频。');
      const times = [];
      for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
        times.push(packet.timestamp);
      }
      if (!times.length) throw new Error('没有可播放的画面。');
      if (!cancelled) {
        sink.current = new VideoSampleSink(track);
        setFrames(times.sort((a,b) => a-b));
      }
    }
    load().catch(err => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; controller.abort(); input?.dispose(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url]);

  useEffect(() => {
    if (!frames.length || playing) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const sample = await sink.current.getSample(frames[index] + 0.00001);
        if (!sample) throw new Error('无法定位该帧。');
        try {
          if (cancelled) return;
          const c = canvas.current;
          c.width = sample.displayWidth;
          c.height = sample.displayHeight;
          sample.draw(c.getContext('2d'), 0, 0);
          setDrawn(index);
        } finally { sample.close(); }
      } catch (err) { if (!cancelled) setError(err.message); }
    }, 16);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [frames, index, playing]);

  useEffect(() => {
    if (!playing) return;
    const v = video.current;
    let token;
    const tick = (_, frame) => {
      setIndex(locate(frames, frame.mediaTime));
      token = v.requestVideoFrameCallback(tick);
    };
    token = v.requestVideoFrameCallback(tick);
    return () => v.cancelVideoFrameCallback(token);
  }, [playing, frames]);

  function seek(n, note = null) {
    setAnnotation(note);
    video.current.pause();
    setPlaying(false);
    setIndex(Math.max(0, Math.min(frames.length - 1, n)));
  }
  async function toggle() {
    if (playing) return seek(index);
    setAnnotation(null);
    video.current.currentTime = frames[index === frames.length - 1 ? 0 : index];
    setPlaying(true);
    try { await video.current.play(); }
    catch (err) { setPlaying(false); setError(err.message); }
  }
  const notes = [...(record.reviews ?? [])].sort((a,b) => a.frameIndex - b.frameIndex);
  const comments = pageOf(notes, null, 30, notePage);
  return <article className="panel record-detail player">
    <h2>{record.title}</h2>
    <div className="movie">
      <video muted playsInline ref={video} hidden={!playing} onClick={toggle} onEnded={() => seek(frames.length - 1)} />
      {annotation && <img className="marked-frame" alt="帧批注" src={url + '/' + annotation.id + '/composite'}
        onClick={() => setAnnotation(null)} />}
      <canvas ref={canvas} hidden={playing || !!annotation} onClick={() => frames.length && toggle()} />
    </div>
    {error && <p role="alert">{error}</p>}
    {!!frames.length && <>
      <div className="scrub">
        <input type="range" aria-label="逐帧定位" min="0" max={frames.length - 1} value={index} onChange={e => seek(+e.target.value)} />
        {notes.map(n => <button key={n.id} aria-label={'定位第 ' + (n.frameIndex + 1) + ' 帧'} title={n.note}
          style={{ left: 100 * n.frameIndex / Math.max(1, frames.length - 1) + '%' }} onClick={() => { setNotePage(Math.floor(notes.indexOf(n) / 30)); seek(n.frameIndex, n); }} />)}
      </div>
      <div className="transport">
        <Button aria-label="上一帧" icon={StepBack} disabled={!index} onClick={() => seek(index - 1)} />
        <Button aria-label={playing ? '暂停' : '播放'} icon={playing ? Pause : Play} onClick={toggle} />
        <Button aria-label="下一帧" icon={StepForward} disabled={index === frames.length - 1} onClick={() => seek(index + 1)} />
        <small>{clock(Math.round(frames[index] * 1000))} · 第 {index + 1} / {frames.length} 帧</small>
        {annotation && <Button onClick={() => setAnnotation(null)}>查看原帧</Button>}
        <Button tone="primary" icon={PenLine} disabled={playing || index !== drawn} onClick={() =>
          setSession(annotation ? { record, review: annotation } : { record, source: canvas.current.toDataURL(), frame: { frameIndex: index, timeMs: frames[index] * 1000 } })}>{annotation ? '继续批注' : '批注此帧'}</Button>
      </div>
      <h3>帧批注 · {notes.length}</h3>
      <Pager {...comments.pager} label="帧批注分页" change={setNotePage} />
      {comments.rows.map(n => <div className="frame-note" key={n.id}>
        <button onClick={() => seek(n.frameIndex, n)}>
          <img loading="lazy" src={url + '/' + n.id + '/composite'} alt="" />
          <span><strong>{clock(n.timeMs)} · 第 {n.frameIndex + 1} 帧　{n.batchId}</strong>{n.note}</span>
        </button>
        <Button onClick={() => { seek(n.frameIndex); setSession({ record, review: n }); }}>查看与编辑</Button>
      </div>)}
    </>}
    {session && <Review {...session} batches={data.batches} close={() => setSession(null)} saved={() => { setSession(null); reload(); }} />}
  </article>;
}
