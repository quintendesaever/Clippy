import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDisabledLibraryPayload, buildLibraryDescription } from "./view.js";

describe("buildLibraryDescription", () => {
  it("lists visits by start time and shows an empty state", () => {
    const empty = buildLibraryDescription({
      dayKey: "2026-09-16",
      timezone: "Europe/Brussels",
      openMinutes: 480,
      closeMinutes: 1320,
      visits: [],
    });
    assert.match(empty, /Open <t:1789538400:t>–<t:1789588800:t>/);
    assert.match(empty, /<t:1789538400:t>–<t:1789588800:t>/);
    assert.match(empty, /Nog geen bezoeken gepland/);

    const filled = buildLibraryDescription({
      dayKey: "2026-09-16",
      timezone: "Europe/Brussels",
      openMinutes: 480,
      closeMinutes: 1320,
      visits: [
        {
          userId: "u2",
          startAt: "2026-09-16T11:00:00.000Z",
          endAt: "2026-09-16T13:00:00.000Z",
          displayName: "Bob",
        },
        {
          userId: "u1",
          startAt: "2026-09-16T07:00:00.000Z",
          endAt: "2026-09-16T10:00:00.000Z",
          displayName: "Alice",
        },
      ],
    });
    const aliceAt = filled.indexOf("Alice");
    const bobAt = filled.indexOf("Bob");
    assert.ok(aliceAt >= 0 && bobAt > aliceAt);
    assert.match(filled, /<t:1789542000:t>–<t:1789552800:t>/);
    assert.match(filled, /<t:1789556400:t>–<t:1789563600:t>/);
  });
});

describe("buildDisabledLibraryPayload", () => {
  it("has no action row so plan/clear cannot be used", () => {
    const disabled = buildDisabledLibraryPayload();
    assert.equal(disabled.components.length, 0);
    assert.match(disabled.embeds[0]?.data.description ?? "", /staat uit/i);
    assert.equal(disabled.embeds[0]?.data.title, "📚 Bibliotheek");
  });
});
