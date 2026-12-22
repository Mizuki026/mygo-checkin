import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, index = 1) {
  await page.goto('/');
  await page.getByLabel('账号', { exact: true }).fill(`member${index}`);
  await page.getByLabel('密码', { exact: true }).fill(`BandLocal!0${index}`);
  await page.getByRole('button', { name: '进入排练室' }).click();
  await expect(page.getByRole('heading', { name: '集体排练.' })).toBeVisible();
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
  await addSong(page, title);
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button', { name: `查看${date}的排练` }).click();
  await page.getByRole('button', { name: '我参加了' }).click();
  await expect(page.getByRole('button', { name: '我已签到' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '修改日期和歌单' })).toBeVisible();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const otherPage = await other.newPage();
  await login(otherPage, 2);
  await otherPage.getByRole('button', { name: `查看${date}的排练` }).click();
  await expect(otherPage.getByRole('dialog').getByText(title, { exact: true })).toBeVisible();
  await expect(otherPage.getByRole('button', { name: '修改日期和歌单' })).toHaveCount(0);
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
  await expect(page.getByRole('heading', { name: '集体排练.' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/mobile-rehearsals.png', fullPage: true });
  await context.setOffline(true);
  await expect(page.getByText('当前已离线，联网后才能保存打卡。')).toBeVisible();
  await page.getByRole('button', { name: '记录排练', exact: true }).first().click();
  await page.getByLabel('排练日期').fill('2026-09-19');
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
