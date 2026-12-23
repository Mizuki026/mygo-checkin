import type { Plugin } from 'vite';
import { pagePaths } from '../shared/pages.ts';

// 共享静态托管不能设置桶级 SPA 回退，为已知页面输出完整的 HTML 入口。
export function staticPageEntries(): Plugin {
  return {
    name: 'band-static-page-entries',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const index = bundle['index.html'];
        if (!index || index.type !== 'asset')
          throw new Error('构建缺少 index.html，无法生成页面入口。');
        for (const path of Object.values(pagePaths)) {
          this.emitFile({
            type: 'asset',
            fileName: `${path.slice(1)}/index.html`,
            source: index.source,
          });
        }
      },
    },
  };
}
