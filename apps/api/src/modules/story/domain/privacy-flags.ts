/**
 * privacyFlags 脱敏读取：数据库 Json 列只允许输出字符串类别标签。
 * 非数组、非字符串项一律丢弃；去重、去空白，绝不回显原文或结构化对象。
 */
export function sanitizePrivacyFlags(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const flags = value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && item.length <= 40);
  return Array.from(new Set(flags));
}