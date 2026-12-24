import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, index = 1) {
  await page.goto('/');
  await page.getByLabel('账号', { exact: true }).fill(`member${index}`);
  await page.getByLabel('密码', { exact: true }).fill(`BandLocal!0${index}`);
  await page.getByRole('button', { name: '进入排练室' }).click();
  await expect(page.getByRole('heading', { name: '集体排练' })).toBeVisible();
}
async function addSong(page: Page, title: string) {
  await page.getByLabel('这次一起练了哪些歌').fill(title);
  await page.getByRole('button', { name: '添加', exact: true }).click();
}

test('手机完整流程：创建排练、本人签到、跨账号可见且不可代改', async ({ page, browser }) => {
  await login(page);
  const date = '2026-11-17';
  const title = `浏览器合奏-${Date.now()}`;
  await page.getByRole('button', { name: '记录排练', exact: true }).first().click();
  await page.getByLabel('排练日期').fill(date);
  await page.getByLabel('开始时间', { exact: true }).fill('18:00');
  await page.getByLabel('结束时间', { exact: true }).fill(`${date}T20:30`);
  await addSong(page, title);
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button', { name: `查看${date}的排练` }).click();
  await page.getByRole('button', { name: '我参加了' }).click();
  await expect(page.getByRole('button', { name: '我已签到' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '修改排练记录' })).toBeVisible();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const otherPage = await other.newPage();
  await login(otherPage, 2);
  await otherPage.getByRole('button', { name: `查看${date}的排练` }).click();
  await expect(otherPage.getByRole('dialog').getByText(title, { exact: true })).toBeVisible();
  await expect(otherPage.getByRole('button', { name: '修改排练记录' })).toHaveCount(0);
  await otherPage.getByRole('button', { name: '登记请假' }).click();
  await expect(otherPage.getByRole('button', { name: '我已请假' })).toBeDisabled();
  await other.close();
});

test('个人练习支持同日多次、修改和按日期查看统计', async ({ page }) => {
  await login(page, 3);
  await page
    .getByRole('navigation', { name: '手机导航' })
    .getByRole('link', { name: '个人练习' })
    .click();
  const date = '2026-10-13';
  const title = `指尖练习-${Date.now()}`;
  for (let index = 0; index < 2; index++) {
    await page.getByRole('button', { name: '记录练习', exact: true }).click();
    await page.getByLabel('练习日期', { exact: true }).fill(date);
    await page.getByLabel('这次练了哪些歌').fill(title);
    await page.getByRole('button', { name: '添加', exact: true }).click();
    await page.getByRole('button', { name: '保存记录' }).click();
    await expect(page.getByRole('dialog')).not.toBeVisible();
  }
  await expect(page.getByText(title, { exact: true })).toHaveCount(2);
  await page
    .getByRole('button', { name: `修改${date}的个人练习` })
    .first()
    .click();
  await page.getByLabel('这次练了哪些歌').fill('第二首练习曲');
  await page.getByRole('button', { name: '添加', exact: true }).click();
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page
    .getByRole('navigation', { name: '手机导航' })
    .getByRole('link', { name: '练习统计' })
    .click();
  await page.getByLabel('统计月份').fill('2026-10');
  await expect(page.locator('.song-ranking')).toContainText(title);
  await expect(page.locator('.song-ranking')).toContainText('2次');
  await expect(page.locator('.song-ranking')).toContainText('第二首练习曲');
  const row = page
    .locator('.data-panel')
    .filter({ has: page.getByRole('heading', { name: '个人练习积累' }) })
    .getByRole('row')
    .filter({ hasText: '高松灯' });
  await expect(row.getByRole('cell').nth(0)).toHaveText('1');
  await expect(row.getByRole('cell').nth(1)).toHaveText('2');
  await page.screenshot({ path: 'test-results/mobile-statistics.png', fullPage: true });
});

test('刷新保持会话、离线反馈和退出后隐藏业务数据', async ({ page, context }) => {
  await login(page, 4);
  await page.reload();
  await expect(page.getByRole('heading', { name: '集体排练' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/mobile-rehearsals.png', fullPage: true });
  await context.setOffline(true);
  await expect(page.getByText('当前已离线，联网后才能保存打卡。')).toBeVisible();
  await page.getByRole('button', { name: '记录排练', exact: true }).first().click();
  await page.getByLabel('排练日期').fill('2026-09-19');
  await page.getByLabel('开始时间', { exact: true }).fill('18:00');
  await page.getByLabel('结束时间', { exact: true }).fill('2026-09-19T20:30');
  const title = `联网重试-${Date.now()}`;
  await addSong(page, title);
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('离线');
  await expect(page.getByRole('dialog')).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByText(title, { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: '退出登录' }).click();
  await expect(page.getByRole('heading', { name: '回到我们的排练室' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '手机导航' })).toHaveCount(0);
});

test('MyGO!!!!! 成员选择、出勤头像和统计姓名在窄屏与桌面一致', async ({ page }) => {
  const names = ['千早爱音', '长崎素世', '高松灯', '椎名立希', '要乐奈'];
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/');
  await expect(page.getByRole('img', { name: 'MyGO!!!!!' })).toBeVisible();
  const banner = page.locator('.band-photo');
  const artwork = await banner.evaluate(async (photo: HTMLImageElement) => {
    await photo.decode();
    return photo.currentSrc;
  });
  await expect(page.locator('.band-caption')).toBeVisible();
  const portraits = await page.locator('.demo-members .portrait').evaluateAll((avatars) =>
    avatars.map((avatar) => {
      const style = getComputedStyle(avatar);
      return { image: style.backgroundImage, position: style.backgroundPosition };
    }),
  );
  expect(portraits).toHaveLength(5);
  expect(new Set(portraits.map((p) => p.position)).size).toBe(5);
  for (const portrait of portraits) expect(portrait.image).toContain(artwork);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator('.band-caption')).toBeHidden();
  await expect(banner).toBeVisible();
  await page.setViewportSize({ width: 320, height: 760 });
  await expect(page.locator('.demo-members button')).toHaveText(names);
  for (const [index, name] of names.entries()) {
    await page.getByRole('button', { name: '使用' + name + '的体验账号' }).click();
    await expect(page.getByLabel('账号', { exact: true })).toHaveValue('member' + (index + 1));
  }
  await page.getByRole('button', { name: '进入排练室' }).click();
  await expect(page.locator('.user-name')).toHaveText('要乐奈');
  await page.getByRole('button', { name: '已发生', exact: true }).click();
  const record = page.locator('.session-card-button').first();
  await expect(record.locator('.roll-call .attendee i')).toHaveCount(5);
  await record.click();
  for (const [index, name] of names.entries()) {
    const row = page.locator('.attendance-row').filter({ hasText: name });
    await expect(row.locator('.avatar')).toHaveClass(new RegExp('character-' + index));
    await expect(row.locator('.status-badge')).toHaveText(/已出勤|已请假|缺席/);
  }
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('link', { name: '练习统计' }).click();
  for (const name of names) {
    await expect(page.getByRole('rowheader').filter({ hasText: name })).toHaveCount(2);
  }
  expect(
    await page
      .locator('.table-member')
      .evaluateAll((cells) => cells.every((cell) => cell.scrollWidth <= cell.clientWidth)),
  ).toBe(true);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page
    .getByRole('navigation', { name: '主导航' })
    .getByRole('link', { name: '个人练习' })
    .click();
  await expect(page.getByRole('heading', { name: '要乐奈的本月练习' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '手机导航' })).not.toBeVisible();
});

test('仅内容集体排练可回顾、签到、修改，其他成员共用且不能代改', async ({ page, browser }) => {
  await login(page);
  const date = '2026-08-21';
  const content = `节奏配合、即兴-${Date.now()}\n练习听彼此的节奏`;
  await page.getByRole('button', { name: '记录排练', exact: true }).first().click();
  await page.getByLabel('排练日期').fill(date);
  await page.getByLabel('开始时间', { exact: true }).fill('18:00');
  await page.getByLabel('结束时间', { exact: true }).fill(`${date}T20:30`);
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('alert')).toContainText('请至少添加一首歌曲或填写练习内容');
  await page.getByLabel('练习内容', { exact: true }).fill('　\n\t');
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByLabel('练习内容', { exact: true }).fill(content);
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  const entry = page.getByRole('button', { name: `查看${date}的排练` });
  await expect(entry).toContainText(content.split('\n')[0]!);
  await entry.click();
  await expect(page.getByRole('dialog')).toContainText('本次未记录歌曲');
  await page.getByRole('button', { name: '我参加了' }).click();
  await expect(page.getByRole('dialog').locator('.practice-content-text')).toHaveText(content);
  await page.screenshot({ path: 'test-results/mobile-rehearsal-content.png', fullPage: true });
  await page.getByRole('button', { name: '修改排练记录' }).click();
  await expect(page.getByLabel('练习内容', { exact: true })).toHaveValue(content);
  await page.getByLabel('这次一起练了哪些歌').fill('春日影');
  // 未点击添加的歌名在保存时一并处理。
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await entry.click();
  await expect(page.getByRole('dialog')).toContainText('春日影');
  await page.getByRole('button', { name: '修改排练记录' }).click();
  await page.getByRole('button', { name: '移除春日影' }).click();
  await page.getByLabel('练习内容', { exact: true }).fill('');
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('alert')).toContainText('请至少添加一首歌曲或填写练习内容');
  await page.getByLabel('练习内容', { exact: true }).fill(content);
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.reload();
  await entry.click();
  await expect(page.getByRole('dialog').locator('.practice-content-text')).toHaveText(content);
  const other = await browser.newContext({ viewport: { width: 320, height: 760 } });
  try {
    const otherPage = await other.newPage();
    await login(otherPage, 2);
    await otherPage.getByRole('button', { name: `查看${date}的排练` }).click();
    await expect(otherPage.getByRole('dialog').locator('.practice-content-text')).toHaveText(
      content,
    );
    await expect(otherPage.getByRole('button', { name: '修改排练记录' })).toHaveCount(0);
    await otherPage.getByRole('button', { name: '登记请假' }).click();
    await expect(otherPage.getByRole('button', { name: '我已请假' })).toBeDisabled();
    await expect(otherPage.getByRole('dialog').locator('.practice-content-text')).toHaveText(
      content,
    );
  } finally {
    await other.close();
  }
});

test('个人内容支持失败重试、长文展开及歌曲与内容组合切换', async ({ page, context }) => {
  await login(page, 5);
  await page
    .getByRole('navigation', { name: '手机导航' })
    .getByRole('link', { name: '个人练习' })
    .click();
  const date = '2026-07-22';
  const content = `音阶、基本功-${Date.now()}\n<script>普通文本</script>\n${'🎸'.repeat(180)}`;
  await page.getByRole('button', { name: '记录练习', exact: true }).click();
  await page.getByLabel('练习日期', { exact: true }).fill(date);
  await page.getByLabel('练习内容', { exact: true }).fill('🎸'.repeat(2001));
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('alert')).toContainText('练习内容不能超过2000个字');
  await page.getByLabel('练习内容', { exact: true }).fill(content);
  await context.setOffline(true);
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('离线');
  await expect(page.getByLabel('练习内容', { exact: true })).toHaveValue(content);
  await context.setOffline(false);
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  const card = page
    .locator('.practice-card')
    .filter({ has: page.getByRole('button', { name: `修改${date}的个人练习` }) });
  await expect(card).not.toContainText('0首歌');
  await card.locator('summary').click();
  await expect(card.getByText('收起练习内容', { exact: true })).toBeVisible();
  await expect(card.locator('details > p')).toHaveText(content);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/mobile-practice-content.png', fullPage: true });
  await card.getByRole('button', { name: `修改${date}的个人练习` }).click();
  await expect(page.getByLabel('练习内容', { exact: true })).toHaveValue(content);
  await page.getByLabel('这次练了哪些歌').fill('春日影');
  await page.getByLabel('练习内容', { exact: true }).fill('');
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(card).toContainText('春日影');
  await expect(card.locator('.personal-practice-content')).toHaveCount(0);
  await card.getByRole('button', { name: `修改${date}的个人练习` }).click();
  await page.getByLabel('练习内容', { exact: true }).fill('音阶、基本功');
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(card).toContainText('春日影');
  await expect(card).toContainText('音阶、基本功');
  await page.reload();
  await expect(card).toContainText('音阶、基本功');
});
