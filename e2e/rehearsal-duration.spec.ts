import { expect, test, type Page } from '@playwright/test';
import { formatDuration, shanghaiDateTimeInput } from '../src/lib/rehearsal-time';

async function login(page: Page, index = 1) {
  await page.goto('/');
  await page.getByLabel('账号', { exact: true }).fill(`member${index}`);
  await page.getByLabel('密码', { exact: true }).fill(`BandLocal!0${index}`);
  await page.getByRole('button', { name: '进入排练室' }).click();
  await expect(page.getByRole('heading', { name: '集体排练' })).toBeVisible();
}
const summary = (page: Page) => page.getByRole('region', { name: '本月排练时长', exact: true });
async function interceptSummary(page: Page, value: () => unknown) {
  await page.route('**/api', async (route) => {
    if (route.request().postDataJSON()?.action !== 'rehearsals.monthly-duration')
      return route.continue();
    await route.fulfill({ json: value() });
  });
}

test('本月时长端到端：创建、修改、跨账号只读、取消与恢复保留出勤', async ({ page, browser }) => {
  await login(page);
  await expect(summary(page).locator('.duration-total')).toBeVisible();
  const countLabel = page.locator('.section-title > span');
  const initialCount = Number((await countLabel.innerText()).match(/\d+/)![0]);
  const data = await page.evaluate(async () => {
    const response = await fetch('/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'rehearsals.monthly-duration' }),
    });
    return (await response.json()).data as { totalMinutes: number; serverNow: string };
  });
  const end = new Date(Math.floor(Date.parse(data.serverNow) / 60000) * 60000);
  const monthStart = Date.parse(
    `${shanghaiDateTimeInput(data.serverNow).slice(0, 7)}-01T00:00:00+08:00`,
  );
  const minutes = Math.min(45, Math.floor((end.getTime() - monthStart) / 60000));
  test.skip(minutes < 1, '月初第一分钟尚无可记录的完整分钟');
  const start = new Date(end.getTime() - minutes * 60000);
  const date = shanghaiDateTimeInput(start.toISOString()).slice(0, 10);
  const title = `时长排练-${Date.now()}`;
  await page.getByRole('button', { name: '记录排练', exact: true }).first().click();
  await page.setViewportSize({ width: 320, height: 760 });
  await page.getByLabel('排练日期').fill(date);
  await page
    .getByLabel('开始时间', { exact: true })
    .fill(shanghaiDateTimeInput(start.toISOString()).slice(11));
  await page.getByLabel('结束时间', { exact: true }).fill(shanghaiDateTimeInput(end.toISOString()));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  const content = `${title}\n即兴配合`;
  await page.getByLabel('练习内容', { exact: true }).fill(content);
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(summary(page).locator('.duration-total')).toHaveText(
    formatDuration(data.totalMinutes + minutes),
  );
  await expect(countLabel).toHaveText(`本月 ${initialCount + 1} 次`);
  const card = page.locator('.session-card').filter({ hasText: title });
  await card.getByRole('button').click();
  await expect(page.getByRole('dialog').locator('.practice-content-text')).toHaveText(content);
  await page.getByRole('button', { name: '我参加了', exact: true }).click();
  await expect(page.getByRole('button', { name: '我已签到' })).toBeDisabled();

  const other = await browser.newContext({
    viewport: { width: 390, height: 844 },
    timezoneId: 'America/Los_Angeles',
  });
  try {
    const otherPage = await other.newPage();
    await login(otherPage, 2);
    await expect(summary(otherPage).locator('.duration-total')).toHaveText(
      formatDuration(data.totalMinutes + minutes),
    );
    await otherPage.locator('.session-card').filter({ hasText: title }).getByRole('button').click();
    await expect(
      otherPage.getByRole('button', { name: /取消排练|恢复排练|修改排练记录/ }),
    ).toHaveCount(0);
    await expect(otherPage.locator('.detail-time')).toContainText(
      shanghaiDateTimeInput(start.toISOString()).replace('T', ' '),
    );
    await otherPage.getByRole('button', { name: '登记请假' }).click();
    await expect(otherPage.getByRole('button', { name: '我已请假' })).toBeDisabled();

    await page.getByRole('button', { name: '取消排练', exact: true }).click();
    await expect(page.getByRole('button', { name: '恢复排练' })).toBeEnabled();
    await expect(page.getByRole('button', { name: '登记请假' })).toBeDisabled();
    await expect(summary(page).locator('.duration-total')).toHaveText(
      formatDuration(data.totalMinutes),
    );
    await expect(countLabel).toHaveText(`本月 ${initialCount} 次`);
    await otherPage.reload();
    await otherPage.locator('.session-card').filter({ hasText: title }).getByRole('button').click();
    await expect(otherPage.getByRole('button', { name: '我参加了', exact: true })).toBeDisabled();
    await expect(otherPage.getByRole('button', { name: '我已请假' })).toBeDisabled();

    await page.getByRole('button', { name: '恢复排练', exact: true }).click();
    await expect(summary(page).locator('.duration-total')).toHaveText(
      formatDuration(data.totalMinutes + minutes),
    );
    await expect(countLabel).toHaveText(`本月 ${initialCount + 1} 次`);
    await expect(page.getByRole('dialog').locator('.practice-content-text')).toHaveText(content);
    await expect(page.getByRole('button', { name: '我已签到' })).toBeDisabled();
    await expect(
      page.locator('.attendance-row').filter({ hasText: '长崎素世' }).locator('.status-badge'),
    ).toHaveText('已请假');

    await page.getByRole('button', { name: '修改排练记录' }).click();
    await expect(page.getByLabel('开始时间', { exact: true })).toHaveValue(
      shanghaiDateTimeInput(start.toISOString()).slice(11),
    );
    const laterEnd = new Date(end.getTime() + 86400000);
    await page
      .getByLabel('结束时间', { exact: true })
      .fill(shanghaiDateTimeInput(laterEnd.toISOString()));
    await page.getByRole('button', { name: '保存记录' }).click();
    await expect(page.getByRole('dialog')).not.toBeVisible();
    await expect(summary(page).locator('.duration-total')).toHaveText(
      formatDuration(data.totalMinutes),
    );
    await page.screenshot({ path: 'test-results/monthly-rehearsal-duration.png', fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(summary(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  } finally {
    await other.close();
  }
});

test('页面保持打开：结束后自动重查，离开页面清理定时任务', async ({ page }) => {
  await page.clock.install();
  let calls = 0;
  await interceptSummary(page, () => ({
    data: {
      month: '2026-12',
      totalMinutes: calls++ ? 150 : 0,
      serverNow: '2026-12-24T12:00:00+08:00',
      nextRefreshAt: '2026-12-24T12:00:02+08:00',
    },
    error: null,
  }));
  await login(page);
  await expect(summary(page).locator('.duration-total')).toHaveText('0小时0分钟');
  await page.clock.fastForward(2100);
  await expect(summary(page).locator('.duration-total')).toHaveText('2小时30分钟');
  await page
    .getByRole('navigation', { name: '手机导航' })
    .getByRole('link', { name: '个人练习' })
    .click();
  await expect(page.getByRole('heading', { name: /的本月练习/ })).toBeVisible();
  const afterNavigation = calls;
  await page.clock.fastForward(61000);
  expect(calls).toBe(afterNavigation);
});

test('上海月边界自动切月，不依赖设备默认日期', async ({ page }) => {
  await page.clock.install();
  let calls = 0;
  await interceptSummary(page, () => {
    const next = calls++ > 0;
    return {
      data: {
        month: next ? '2027-01' : '2026-12',
        totalMinutes: next ? 0 : 750,
        serverNow: next ? '2027-01-01T00:00:00+08:00' : '2026-12-31T23:59:59+08:00',
        nextRefreshAt: next ? '2027-02-01T00:00:00+08:00' : '2027-01-01T00:00:00+08:00',
      },
      error: null,
    };
  });
  await login(page);
  await expect(summary(page).locator('.duration-total')).toHaveText('12小时30分钟');
  await page.clock.fastForward(1100);
  await expect(summary(page)).toContainText('2027-01');
  await expect(summary(page).locator('.duration-total')).toHaveText('0小时0分钟');
});

test('加载失败不显示伪零值；刷新失败保留带月份的上次结果；聚焦可重试', async ({ page }) => {
  let fail = true;
  await interceptSummary(page, () =>
    fail
      ? { data: null, error: { code: 'INTERNAL', message: '统计暂时不可用' } }
      : {
          data: {
            month: '2026-12',
            totalMinutes: 150,
            serverNow: '2026-12-24T12:00:00+08:00',
            nextRefreshAt: '2027-01-01T00:00:00+08:00',
          },
          error: null,
        },
  );
  await login(page);
  await expect(summary(page).getByRole('alert')).toContainText('统计暂时不可用');
  await expect(summary(page).locator('.duration-total')).toHaveCount(0);
  fail = false;
  await summary(page).getByRole('button', { name: '重试' }).click();
  await expect(summary(page).locator('.duration-total')).toHaveText('2小时30分钟');
  fail = true;
  await page.getByRole('button', { name: '刷新排练' }).click();
  await expect(summary(page).getByRole('alert')).toContainText('显示上次结果');
  await expect(summary(page)).toContainText('2026-12');
  await expect(summary(page).locator('.duration-total')).toHaveText('2小时30分钟');
  fail = false;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(summary(page).getByRole('alert')).toHaveCount(0);
});
