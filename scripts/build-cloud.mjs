import { copyFile, mkdir, rm } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export async function buildCloudFunction({ outDir = resolve(projectRoot, 'dist-cloud') } = {}) {
  const targetDir = resolve(outDir);
  await rm(targetDir, { recursive: true, force: true });
  await mkdir(targetDir, { recursive: true });
  await build({
    absWorkingDir: projectRoot,
    entryPoints: ['server/cloud.ts'],
    outfile: resolve(targetDir, 'index.js'),
    bundle: true,
    platform: 'node',
    target: 'node24',
    format: 'cjs',
    // 依赖全部打入入口，避免把 6000 多个文件的 node_modules 放进部署包。
    sourcemap: false,
  });
  const deploymentDir = resolve(projectRoot, 'deployment/band-api');
  await copyFile(resolve(deploymentDir, 'package.json'), resolve(targetDir, 'package.json'));
  await copyFile(
    resolve(deploymentDir, 'package-lock.json'),
    resolve(targetDir, 'package-lock.json'),
  );
  const displayPath = relative(projectRoot, targetDir) || '.';
  console.log(`CloudBase 云函数产物：${displayPath}/index.js（入口 index.main，依赖已打包）`);
  return targetDir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await buildCloudFunction(process.argv[2] ? { outDir: process.argv[2] } : {});
}
