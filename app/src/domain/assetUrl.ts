/**
 * 把数据中的资源路径（如动作图的 /exercises/xxx.webp，始终为根绝对路径）
 * 转换为当前部署基路径下的完整 URL。
 *
 * - 根路径部署（BASE_URL='/'）：输出原路径，行为不变。
 * - 子路径部署（BASE_URL='/workout/'）：输出 '/workout/exercises/xxx.webp'。
 *
 * 仅用于渲染展示；备份数据中保存的 imagePath 保持原始值不变。
 */
export function assetUrl(path: string): string {
  if (!path.startsWith('/')) return path;
  const base = import.meta.env.BASE_URL ?? '/';
  return `${base.replace(/\/+$/, '')}${path}`;
}
