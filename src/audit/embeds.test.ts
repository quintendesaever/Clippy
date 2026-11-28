import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAuditEmbed, sanitizeAuditText } from "./embeds.js";
import { STATUS_COLORS } from "../embeds.js";
import type { AuditEvent } from "./types.js";

describe("sanitizeAuditText", () => {
  it("redacts tokens, credentialed URLs, and keeps a short message", () => {
    assert.match(sanitizeAuditText("Bearer super-secret-token failed"), /\[redacted\]/);
    assert.doesNotMatch(sanitizeAuditText("Bearer super-secret-token failed"), /super-secret-token/);
    assert.match(
      sanitizeAuditText("Could not fetch https://user:pass@example.com/ics"),
      /\[redacted\]/
    );
    assert.doesNotMatch(
      sanitizeAuditText("password=hunter2 boom"),
      /hunter2/
    );
  });

  it("strips stack traces to the first line", () => {
    const text = sanitizeAuditText("boom\n    at foo (src/index.ts:1:1)\n    at bar");
    assert.equal(text, "boom");
    assert.doesNotMatch(text, /index\.ts/);
  });
});

describe("buildAuditEmbed", () => {
  it("sets title, color, footer, and member/target fields", () => {
    const event: AuditEvent = {
      guildId: "g1",
      category: "members",
      title: "Lid toegetreden",
      severity: "success",
      actor: { id: "u1", tag: "alice" },
      target: "unused-for-join",
      details: "Welcome",
    };
    const embed = buildAuditEmbed(event).toJSON();
    assert.equal(embed.title, "Lid toegetreden");
    assert.equal(embed.color, STATUS_COLORS.success);
    assert.equal(embed.footer?.text, "Clippy · Auditlog");
    assert.ok(embed.fields?.some((field) => field.name === "Lid" && field.value.includes("u1")));
    assert.ok(embed.fields?.some((field) => field.name === "Doel"));
    assert.ok(embed.fields?.some((field) => field.name === "Details" && field.value === "Welcome"));
    assert.ok(embed.timestamp);
  });

  it("uses error color for command failures and never embeds a stack", () => {
    const embed = buildAuditEmbed({
      guildId: "g1",
      category: "command_errors",
      title: "Commando mislukt",
      severity: "error",
      target: "/stats",
      details: "ECONNRESET\n    at processTicksAndRejections",
    }).toJSON();
    assert.equal(embed.color, STATUS_COLORS.error);
    const details = embed.fields?.find((field) => field.name === "Details")?.value ?? "";
    assert.equal(details, "ECONNRESET");
    assert.doesNotMatch(details, /processTicks/);
  });
});
