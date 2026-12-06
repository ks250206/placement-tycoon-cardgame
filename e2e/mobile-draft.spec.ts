import { expect, test } from "@playwright/test";

test("タイトルから開始し、札を確保しても上下の表示とタップ位置が一致する", async ({ page }) => {
  await page.addInitScript(() => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (array) => {
      if (array instanceof Uint32Array && array.length === 1) {
        array[0] = 89; // The human plays first, with ♦4 leftmost in hand and ♦2 for sale.
        return array;
      }
      return random(array);
    };
  });
  await page.goto("/");
  const main = page.getByRole("main");
  await expect(main).toHaveAttribute("data-screen", "title");
  // A fresh CI runner has an empty Mesa shader cache, so WebKit's first canvas uploads on
  // software GL compile its conversion shaders and the first title frame can take 10 s or more.
  await expect(page.getByRole("button", { name: "ゲーム開始" })).toBeVisible({ timeout: 45_000 });
  await page.keyboard.press("Tab");
  await page.getByRole("button", { name: "遊び方" }).tap();
  await expect(main).toHaveAttribute("data-screen", "help");
  await page.getByRole("button", { name: "タイトルに戻る" }).tap();
  await expect(main).toHaveAttribute("data-screen", "title");
  await expect(main).not.toHaveAttribute("data-phase", /.+/);
  await page.getByRole("button", { name: "ゲーム開始" }).tap();
  await expect(main).toHaveAttribute("data-phase", "market");
  // Each round opens with a banner of its shared rules, which closes itself after a few seconds
  // or at a tap. The draft starts once it is gone.
  const banner = page.getByRole("button", { name: "カードドラフトへ" });
  await banner.tap({ timeout: 2000 }).catch(() => {});
  await expect(banner).toHaveCount(0);

  const menu = page.getByRole("button", { name: "卓メニュー", exact: true });
  const done = page.getByRole("button", { name: "確保を終える" });
  await expect(page.getByRole("button", { name: /の情報、/ })).toHaveCount(4);
  // The controls are transparent hit areas over the 3D scene. Their pixels must stay put.
  const header = await menu.screenshot();
  const footer = await done.screenshot();
  await page.getByRole("button", { name: /^♦2 .*Gで確保$/ }).tap();
  // Buying asks for the hand card that goes back into the deck. The hand fans out, so tap the
  // part of the leftmost card that the next one does not cover.
  await expect(page.getByRole("button", { name: "戻る" })).toBeVisible();
  const giveUp = page.getByRole("button", { name: "♦4を山へ戻す" });
  const box = (await giveUp.boundingBox())!;
  await giveUp.tap({ position: { x: box.width * 0.18, y: box.height * 0.6 } });
  await expect(page.getByRole("button", { name: /あなたの情報、手番、駒 4.*9 G/ })).toBeEnabled();
  expect((await menu.screenshot()).equals(header), "上部の卓メニュー").toBe(true);
  expect((await done.screenshot()).equals(footer), "下部の確保を終えるボタン").toBe(true);
  await menu.tap();
  await page.getByRole("button", { name: "閉じる" }).tap();
  await done.tap();
  await expect(main).toHaveAttribute("data-phase", "dealt");
});
