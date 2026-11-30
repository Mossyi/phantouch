/**
 * 将用户填写的单个 API Key 或多行 Key 池安全规范化为单行 HTTP 请求头值：
 * - 取第一条非空有效行（兼容多行 Key 池）
 * - 剔除 NUL 与控制字符，防止 CRLF 注入或 fetch ByteString 异常
 */
export const sanitizeApiKeyForHeader = (raw: unknown, maxLen = 4_000): string => {
  if (typeof raw !== 'string') return '';
  const firstKey = raw
    .split(/[\r\n,，;；]+/)
    .map((line) => line.replace(/[\u0000-\u001f\u007f]/g, '').trim())
    .find(Boolean) || '';
  return firstKey.slice(0, maxLen);
};
