import { randomUUID } from 'node:crypto';
import { attachment, list, object, requireValue, string } from './validation.js';

const presets = {
  稿件: '交互稿 线框图 概念图 视觉稿 截图 参考图 原画 渲染图 分镜 设定集',
  界面: '首页 导航 弹窗 面板 按钮 表单 图标 卡片 列表 工具栏 HUD 菜单 背包 地图',
  场景: '室内 室外 建筑 植被 地形 天空 背景 前景 光影 氛围',
  角色: '主角 敌人 NPC 头像 立绘 服装 表情 动作 骨骼',
  素材: '道具 武器 装备 材质 贴图 粒子 特效 动画 音效 字体 标志 插画',
  风格: '写实 手绘 水墨 像素 扁平 科幻 复古 明亮 暗色',
  平台: '桌面端 移动端 Windows macOS Android iOS Web 横屏 竖屏',
  进度: '草稿 待评审 待修改 已确认 已实装 备用',
};

export function tagList(input) {
  const tags = list(input, '素材标签');
  requireValue(tags.every(tag => tag.length <= 40 && !/[,，\n]/.test(tag)), '每个标签最多 40 个字符，不能包含逗号或换行。');
  return tags;
}

export function tagCatalog(records) {
  const groups = Object.entries(presets).map(([name, value]) => ({ name, tags: value.split(' ') }));
  const known = new Set(groups.flatMap(group => group.tags));
  const custom = new Set();
  for (const record of records) {
    if (record.kind !== 'resource') continue;
    for (const tag of record.tags ?? []) if (!known.has(tag)) custom.add(tag);
  }
  if (custom.size) groups.unshift({ name: '项目自定义', tags: [...custom].sort() });
  return groups;
}

export function saveReview(store, record, request) {
  const { base, composite, strokes, width, height } = object(request.data);
  requireValue([width, height].every(n => Number.isInteger(n) && n > 0 && n <= 8192) &&
    width * height <= 16777216, '画布尺寸超出限制。');
  requireValue(Array.isArray(strokes) && strokes.length <= 5000, '笔画过多。');
  let count = 0;
  for (const stroke of strokes) {
    object(stroke);
    requireValue(['pen', 'highlight', 'erase', 'arrow', 'text'].includes(stroke.tool) &&
      /^#[0-9a-f]{6}$/i.test(stroke.color) && Number.isFinite(stroke.size) && stroke.size > 0 && stroke.size <= 512 &&
      Array.isArray(stroke.points) && stroke.points.length && (count += stroke.points.length) <= 150000 &&
      stroke.points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)), '笔画数据无效。');
    if (stroke.tool === 'text') string(stroke.text, '文字', { required: true, max: 200 });
  }
  const id = randomUUID();
  for (const [key, value] of Object.entries({ base, composite })) {
    const file = attachment(value);
    requireValue(file && ['image/png', 'image/jpeg'].includes(file.mime), '请提供 PNG 或 JPEG 画面。');
    store.changeMedia(record.projectId, id + '-' + key, file);
  }
  store.changeMedia(record.projectId, id + '-strokes', {
    name: 'strokes.json', mime: 'application/json', bytes: Buffer.from(JSON.stringify(strokes)),
  });
  const review = { id, width, height, createdAt: new Date().toISOString(), sourceVersion: record.version,
    note: string(request.data.note, '修改说明', { max: 3000 }), batchId: request.batchId || null };
  record.reviews = [...(record.reviews ?? []), review];
  return review;
}
