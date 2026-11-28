import assert from "node:assert/strict";
import { it } from "node:test";
import { BRAND_COLOR, botSettingsLink, brandEmbed, formatDiscordDateTime } from "./embeds.js";

it("brandEmbed defaults to the brand colour and a plain Clippy footer", () => {
  const embed = brandEmbed().toJSON();
  assert.equal(embed.color, BRAND_COLOR);
  assert.equal(embed.footer?.text, "Clippy");
  assert.equal(embed.timestamp, undefined);
});

it("brandEmbed appends a footer suffix with a middle dot", () => {
  assert.equal(brandEmbed({ footer: "Auditlog" }).toJSON().footer?.text, "Clippy · Auditlog");
});

it("brandEmbed lets an explicit colour win and sets a timestamp on request", () => {
  const date = new Date("2026-08-22T14:00:00.000Z");
  const embed = brandEmbed({ color: 123, timestamp: date }).toJSON();
  assert.equal(embed.color, 123);
  assert.equal(embed.timestamp, date.toISOString());
  assert.ok(brandEmbed({ timestamp: true }).toJSON().timestamp);
});

it("formatDiscordDateTime renders full date plus relative Discord timestamps", () => {
  assert.equal(formatDiscordDateTime(new Date("2026-08-22T14:00:00.000Z")), "<t:1787407200:F> (<t:1787407200:R>)");
});

it("botSettingsLink points at /admin/bot on the public dashboard origin", () => {
  const previous = process.env.PUBLIC_DASHBOARD_URL;
  try {
    process.env.PUBLIC_DASHBOARD_URL = "https://example.com/path";
    assert.equal(botSettingsLink(), "[Beheer → Bot](https://example.com/admin/bot)");
  } finally {
    if (previous === undefined) delete process.env.PUBLIC_DASHBOARD_URL;
    else process.env.PUBLIC_DASHBOARD_URL = previous;
  }
});
