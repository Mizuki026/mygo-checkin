import { afterAll, beforeAll, expect, test } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { openLocalDatabase } from '../server/database/pglite.js';
import type { Database } from '../server/database/types.js';
import { migrate } from '../server/database/migrate.js';
import { seedLocal } from '../server/local-seed.js';
import { createLocalApp } from '../server/local-app.js';
import { randomUUID } from 'node:crypto';

let database: Database;
let app: Express;
const origin = 'http://127.0.0.1:5173';
beforeAll(async () => {
  database = await openLocalDatabase();
  await migrate(database);
  await seedLocal(database);
  app = createLocalApp(database, { origin });
});
afterAll(async () => database?.close());

test('账号密码校验、会话恢复及退出登录', async () => {
  const agent = request.agent(app);
  await agent.post('/api').set('Origin', origin).send({ action: 'bootstrap' }).expect(401);
  await agent
    .post('/api/login')
    .set('Origin', origin)
    .send({ username: 'member1', password: 'wrong' })
    .expect(401);
  const login = await agent
    .post('/api/login')
    .set('Origin', origin)
    .send({ username: 'member1', password: 'BandLocal!01' })
    .expect(200);
  expect(login.headers['set-cookie'][0]).toContain('HttpOnly');
  expect(login.headers['set-cookie'][0]).toContain('SameSite=Strict');
  expect((await agent.get('/api/session')).body.data.displayName).toBe('千早爱音');
  expect(
    (await agent.post('/api').set('Origin', origin).send({ action: 'bootstrap' })).body.data
      .members,
  ).toHaveLength(5);
  await agent.post('/api/logout').set('Origin', origin).send({}).expect(200);
  await agent.post('/api').set('Origin', origin).send({ action: 'bootstrap' }).expect(401);
});
test('拒绝跨来源写入和普通表单提交', async () => {
  await request(app)
    .post('/api/login')
    .set('Origin', 'https://untrusted.example')
    .send({ username: 'member1', password: 'BandLocal!01' })
    .expect(403);
  await request(app)
    .post('/api/login')
    .set('Origin', origin)
    .type('form')
    .send({ username: 'member1' })
    .expect(403);
});

test('HTTP 个人练习支持仅内容，拒绝空组合且旧请求不会清空内容', async () => {
  const agent = request.agent(app);
  await agent
    .post('/api/login')
    .set('Origin', origin)
    .send({ username: 'member1', password: 'BandLocal!01' })
    .expect(200);
  const input = { id: randomUUID(), date: '2026-12-20', songs: [], create: true };
  const send = (data: unknown) =>
    agent.post('/api').set('Origin', origin).send({ action: 'practices.save', data });
  expect((await send(input).expect(400)).body.error.code).toBe('INVALID_INPUT');
  expect(
    (await send({ ...input, practiceContent: '  音阶\r\n基本功　' }).expect(200)).body.data
      .practiceContent,
  ).toBe('音阶\n基本功');
  expect((await send({ ...input, create: false }).expect(200)).body.data.practiceContent).toBe(
    '音阶\n基本功',
  );
  expect(
    (await send({ ...input, create: false, practiceContent: '　\n' }).expect(400)).body.error.code,
  ).toBe('INVALID_INPUT');
});

test('HTTP 同时填写最多歌曲和最长练习内容时仍可保存', async () => {
  const agent = request.agent(app);
  await agent
    .post('/api/login')
    .set('Origin', origin)
    .send({ username: 'member1', password: 'BandLocal!01' })
    .expect(200);
  const data = {
    id: randomUUID(),
    date: '2026-12-20',
    create: true,
    songs: Array.from(
      { length: 30 },
      (_, index) => `曲${String(index).padStart(2, '0')}${'练'.repeat(97)}`,
    ),
    practiceContent: '🎸'.repeat(2000),
  };
  const payload = { action: 'practices.save', data };
  expect(Buffer.byteLength(JSON.stringify(payload))).toBeGreaterThan(16 * 1024);
  const saved = await agent.post('/api').set('Origin', origin).send(payload).expect(200);
  expect(saved.body.data.songs).toHaveLength(30);
  expect(saved.body.data.practiceContent).toBe(data.practiceContent);
});

test('超过请求体积上限时返回输入错误而非服务异常', async () => {
  const response = await request(app)
    .post('/api')
    .set('Origin', origin)
    .send({ action: 'practices.save', data: { practiceContent: '练'.repeat(12000) } })
    .expect(400);
  expect(response.body.error).toMatchObject({
    code: 'INVALID_INPUT',
    message: '提交内容过大，请缩短后重试。',
  });
});
test('响应不缓存业务数据，生产模式禁止本地登录服务', async () => {
  expect((await request(app).get('/api/session')).headers['cache-control']).toBe('no-store');
  const original = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    expect(() => createLocalApp(database)).toThrow('禁止在生产环境启动');
  } finally {
    process.env.NODE_ENV = original;
  }
});
