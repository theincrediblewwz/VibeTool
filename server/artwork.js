export const mainTypes = ['枪械', '角色', '场景', '天空', '水体', '界面'];
export const dimensions = ['项目自定义', '稿件', '素材', '风格', '视角', '交付', '平台', '进度'];


export function artwork(record, groups, artGroups) {
  if (record.clipId) return null;
  const tags = record.tags ?? [];
  const category = record.category ?? '';
  const matches = group => groups[group]?.some(t => tags.includes(t) || category === t || (t.length > 1 && category.includes(t)));
  const types = artGroups.filter(matches);
  const latest = record.reviews?.at(-1);
  const image = record.file?.mime.startsWith('image/') || /\.(?:jpe?g|png|gif|webp|avif)(?:[?#]|$)/i.test(record.file ? '' : record.url);
  const interactive = ['text/html', 'application/vnd.vibetool.prototype+json'].includes(record.file?.mime);
  if (!image && !interactive && !latest && !types.length && !matches('稿件') &&
      !/视觉|美术|插画|UI|交互|原型|绘画|模型|图像/.test(category)) return null;
  const cover = latest ? '/api/media/' + record.projectId + '/' + record.id + '/' + latest.id + '/composite'
    : image && record.file ? '/api/media/' + record.projectId + '/' + record.id : null;
  return { record, tags, types: types.length ? types : ['其他'], cover, interactive,
    stage: tags.findLast(t => groups.进度?.includes(t)) ?? '未标记', count: record.reviews?.length ?? 0 };
}
