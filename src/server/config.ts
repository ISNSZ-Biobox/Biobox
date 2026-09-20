/**
 * 运行时配置（F-19）：值在请求期从部署环境变量读取，构建期不固化。
 *
 * `CONTACT_EMAIL` 缺失或只有空白时返回 `null`；调用方必须显示“尚未配置”提示，
 * 不得回退到 `example.com` 之类的占位地址，也不得生成假的 `mailto:` 链接。
 */
export function contactEmail(): string | null {
  const value = process.env.CONTACT_EMAIL?.trim() ?? '';
  return value === '' ? null : value;
}
