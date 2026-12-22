import { randomUUID } from 'node:crypto';
import { attachment, list, object, requireValue, string } from './validation.js';

const presets = {
  稿件: '美术资源 交互稿 线框图 概念图 视觉稿 截图 参考图 原画 渲染图 分镜 设定集',
  界面: '首页 导航 弹窗 面板 按钮 表单 图标 卡片 列表 工具栏 HUD 菜单 背包 地图',
  枪械: '枪械 枪支 手枪 步枪 冲锋枪 机枪 霰弹枪 狙击枪 枪管 枪托 弹匣 瞄具 子弹',
  场景: '风景 场景 室内 室外 建筑 植被 地形 山脉 树木 森林 沙漠 岩石 背景 前景 光影 氛围',
  天空: '天空 天空盒 云层 星空 日出 日落 天气 雨 雪 雾',
  水体: '水体 河流 湖泊 海洋 海面 瀑布 水面 水波 浪花 水下',
  角色: '人物 角色 主角 敌人 NPC 头像 立绘 服装 表情 动作 骨骼',
  生物: '生物 动物 野兽 怪物 首领 昆虫 飞鸟 鱼类 宠物 坐骑 机械生命',
  武器: '武器 近战武器 冷兵器 刀 剑 弓箭 长柄武器 法杖 盾牌 投掷物',
  装备: '装备 护甲 头盔 手套 靴子 披风 饰品 戒指 配件',
  道具: '道具 食物 药品 货币 宝箱 钥匙 材料 采集物 消耗品 任务物品',
  载具: '载具 汽车 摩托 坦克 火车 舰船 飞机 飞船 无人机',
  建筑: '建筑 房屋 城堡 桥梁 遗迹 门窗 道路 城市 村庄 地牢 墙体',
  陈设: '陈设 家具 机械 灯具 容器 桌椅 雕塑 路牌 装饰 可破坏物',
  植物: '植物 植被 树木 草地 花卉 灌木 藤蔓 农作物',
  特效: '特效 粒子 火焰 烟雾 爆炸 闪电 魔法 刀光 命中 拖尾 后处理',
  材质: '材质 贴图 金属 木材 布料 皮革 石材 玻璃 法线 粗糙度 遮罩 高度图 着色器',
  动画: '动画 待机 行走 奔跑 跳跃 攻击 受击 死亡 过场 序列帧 动作捕捉',
  模型: '模型 高模 低模 网格 拓扑 绑定 雕刻 白模 模块件',
  插画: '插画 海报 封面 章节图 加载图 宣传图 漫画 游戏截图 横幅',
  品牌: '品牌 标志 字体 字形 排版 图形符号 应用图标 吉祥物 包装',
  素材: '音效 音乐 语音',
  视角: '正面 侧面 背面 三视图 俯视 第一人称 第三人称 等距 特写 全景',
  交付: '透明背景 分层 可平铺 图集 矢量 位图 源文件 导出图 占位图 最终稿',
  风格: '写实 手绘 水墨 像素 扁平 科幻 复古 明亮 暗色',
  平台: '桌面端 移动端 Windows macOS Android iOS Web 横屏 竖屏',
  进度: '待制作 制作中 草稿 待评审 待修改 已确认 已实装 备用',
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
    requireValue(['pen', 'highlight', 'erase', 'arrow', 'rect', 'text'].includes(stroke.tool) &&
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
  if (record.clipId) {
    const { frameIndex, timeMs } = request.data;
    requireValue(Number.isSafeInteger(frameIndex) && frameIndex >= 0 && Number.isFinite(timeMs) && timeMs >= 0, '请指定录屏帧。');
    Object.assign(review, { frameIndex, timeMs });
  }
  record.reviews = [...(record.reviews ?? []), review];
  return review;
}
