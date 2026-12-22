export class RequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function requireValue(condition, message, status) {
  if (!condition) throw new RequestError(message, status);
}

export function object(value, label = '数据') {
  requireValue(value && typeof value === 'object' && !Array.isArray(value), `${label}须为 JSON 对象。`);
  return value;
}

export function string(value, label, { required = false, max = 30_000 } = {}) {
  requireValue(value == null || typeof value === 'string', `${label}须为文本。`);
  const result = (value ?? '').trim();
  requireValue(!required || result, `请填写${label}。`);
  requireValue(result.length <= max, `${label}最多 ${max} 个字符。`);
  return result;
}

export function list(value, label) {
  if (value == null) return [];
  requireValue(Array.isArray(value) && value.length <= 100, `${label}须为最多 100 项的列表。`);
  return [...new Set(value.map((item) => string(item, label, { max: 600 })).filter(Boolean))];
}

export function webLink(value) {
  const link = string(value, '链接', { max: 2_000 });
  if (!link) return '';
  let parsed;
  try { parsed = new URL(link); } catch { throw new RequestError('请输入完整的 HTTP 或 HTTPS 链接。'); }
  requireValue(['https:', 'http:'].includes(parsed.protocol), '链接须使用 HTTP 或 HTTPS。');
  return link;
}

export function attachment(value) {
  if (value === null) return null;
  const data = object(value, '附件');
  const name = string(data.name, '附件文件名', { required: true, max: 200 });
  const mime = string(data.mime, '文件类型', { required: true, max: 80 });
  const signatures = {
    'image/jpeg': (b) => b.subarray(0, 3).toString('hex') === 'ffd8ff',
    'image/png': (b) => b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
    'image/gif': (b) => ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString()),
    'image/webp': (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP',
    'application/pdf': (b) => b.subarray(0, 5).toString() === '%PDF-',
    'text/plain': () => true,
    'text/html': () => true,
    'application/vnd.vibetool.prototype+json': bytes => {
      let bundle;
      try { bundle = JSON.parse(bytes.toString()); } catch { return false; }
      if (!Array.isArray(bundle?.files) || bundle.files.length > 500 || typeof bundle.entry !== 'string' ||
          !/\.html?$/i.test(bundle.entry)) return false;
      const paths = new Set();
      let size = 0;
      for (const file of bundle.files) {
        if (typeof file?.path !== 'string' || paths.has(file.path) || file.path.length > 1024 ||
            file.path.split('/').some(part => !part || part === '.' || part === '..') ||
            typeof file.base64 !== 'string') return false;
        paths.add(file.path);
        const data = Buffer.from(file.base64, 'base64');
        if (data.toString('base64') !== file.base64 || (size += data.length) > 6000000) return false;
      }
      return paths.has(bundle.entry);
    },
  };
  requireValue(Object.hasOwn(signatures, mime), '附件支持 JPG、PNG、GIF、WebP、PDF、纯文本和 HTML 交互稿。');
  requireValue(typeof data.base64 === 'string' && data.base64.length <= 11_184_812, '附件须小于或等于 8 MB。', 413);
  const bytes = Buffer.from(data.base64, 'base64');
  requireValue(bytes.length > 0 && bytes.length <= 8_388_608, '附件大小须在 1 字节到 8 MB 之间。', 413);
  requireValue(bytes.toString('base64') === data.base64 && signatures[mime](bytes), '附件格式与文件内容不一致。');
  return { name, mime, bytes };
}
