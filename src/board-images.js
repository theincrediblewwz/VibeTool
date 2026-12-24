// Resolve existing, project-scoped attachments without copying image bytes
// into the board. Never request an arbitrary URL just because a map opened.
export function boardImages(doc, data) {
  const project=data.project.id;
  const records=new Map(data.records.filter(r=>r.projectId===project && !r.archivedAt).map(r=>[r.id,r]));
  const sources=doc.id==='batches' ? new Map(data.batches.map(b=>[b.id,b])) : records;
  const images=new Map();
  for(const node of doc.nodes) {
    const items=new Map();
    function add(src,label) {
      if(!items.has(src)) items.set(src,{src,label});
    }
    function media(record) {
      if(record?.kind!=='resource') return;
      const base='/api/media/'+project+'/'+record.id;
      const reviews=record.reviews ?? [];
      for(let i=reviews.length-1;i>=0;i--) {
        add(base+'/'+reviews[i].id+'/composite',record.title+' · 改稿 V'+(i+1));
      }
      if(record.file?.mime?.startsWith('image/')) add(base,record.title+(reviews.length?' · 原稿':''));
      else if(reviews.length) add(base+'/'+reviews[0].id+'/base',record.title+' · 底图');
    }
    const record=sources.get(node.ref);
    media(record);
    for(const [i,c] of (node.cells ?? []).entries()) {
      if(c?.imageId) add('/api/studio-image/'+project+'/'+c.imageId,doc.columns?.[i] || '表格图片');
      else if(c?.image?.startsWith('data:image/')) add(c.image,doc.columns?.[i] || '表格图片');
    }
    for(const ref of record?.refs ?? []) media(records.get(ref));
    if(items.size) images.set(node.id,[...items.values()]);
  }
  return images;
}

export function previewSize(base, natural) {
  const {width,height}=natural ?? {width:16,height:9};
  const scale=Math.min(312/width,238/height);
  return {
    width:Math.max(base.width,Math.ceil(width*scale)+20),
    height:base.height+Math.max(44,Math.ceil(height*scale))+10,
  };
}
