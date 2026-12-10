import assert from "node:assert/strict";
import { test } from "node:test";
import { calcCostAndCredits, estimatePromptTokens, tokenRates, type PriceSettings } from "../../shared/pricing";

const settings: PriceSettings = {
  markup: 10,
  credit_retail_cents: 1,
  price_flash_input_usd: 0.3,
  price_flash_output_usd: 1.2,
  price_flash_cached_usd: 0.006,
  price_pro_input_usd: 1.32,
  price_pro_output_usd: 3.96,
  price_pro_cached_usd: 0.044,
};

test("markup yields at least 10x retail on output", () => {
  const result = calcCostAndCredits(settings, "flash", { input: 0, cached: 0, output: 1000 });
  const retailMicros = (result.creditsMilli * 10_000) / 1000;
  assert.ok(retailMicros >= result.costMicros * 10 - 1);
  assert.ok(result.creditsMilli / 1000 >= 1.19);
});

test("pro costs about 3.3x flash", () => {
  const flash = tokenRates(settings, "flash");
  const pro = tokenRates(settings, "pro");
  assert.ok(pro.output / flash.output > 3.2 && pro.output / flash.output < 3.4);
});

test("input is cheaper than output", () => {
  const rates = tokenRates(settings, "flash");
  assert.ok(rates.input < rates.output);
});

test("prompt estimate grows with length", () => {
  assert.ok(estimatePromptTokens("hello") >= 1);
  assert.ok(estimatePromptTokens("a".repeat(2600)) > estimatePromptTokens("a".repeat(26)));
});

test("markup 15 yields 15x", () => {
  const result = calcCostAndCredits({ ...settings, markup: 15 }, "flash", { input: 0, cached: 0, output: 1000 });
  const retailMicros = (result.creditsMilli * 10_000) / 1000;
  assert.ok(retailMicros >= result.costMicros * 15 - 1);
});
