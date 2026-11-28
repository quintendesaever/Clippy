import type { EmbedBuilder } from "discord.js";
import { brandEmbed, STATUS_COLORS } from "../embeds.js";
import type { AuditEvent } from "./types.js";

const DEFAULT_MAX_TEXT = 400;

const SECRET_PATTERNS: RegExp[] = [
  /Bearer\s+\S+/gi,
  /(?:token|secret|password|api[_-]?key|session_secret)\s*[:=]\s*\S+/gi,
  /postgres(?:ql)?:\/\/\S+/gi,
  /https?:\/\/[^/\s]+:[^/\s]+@\S*/gi,
];

export function sanitizeAuditText(input: string, max = DEFAULT_MAX_TEXT): string {
  let text = input.replace(/\r/g, "").trim();
  if (/\n\s*at\s+/.test(text)) {
    text = text.split("\n")[0] ?? "";
  }
  const lines = text.split("\n").slice(0, 4);
  text = lines.join("\n").trim();
  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern, "[redacted]");
  }
  if (text.length > max) {
    return `${text.slice(0, max - 1)}…`;
  }
  return text;
}

function actorValue(event: AuditEvent): string | null {
  if (!event.actor?.id) return null;
  const tag = event.actor.tag?.trim();
  return tag ? `<@${event.actor.id}> (${tag}, ${event.actor.id})` : `<@${event.actor.id}> (${event.actor.id})`;
}

export function buildAuditEmbed(event: AuditEvent): EmbedBuilder {
  const severity = event.severity ?? "info";
  const embed = brandEmbed({
    title: sanitizeAuditText(event.title, 256),
    color: STATUS_COLORS[severity],
    timestamp: true,
    footer: "Auditlog",
  });

  const actor = actorValue(event);
  if (actor) {
    embed.addFields({ name: "Lid", value: sanitizeAuditText(actor, 1024), inline: true });
  }
  if (event.target) {
    embed.addFields({
      name: "Doel",
      value: sanitizeAuditText(event.target, 1024),
      inline: true,
    });
  }
  if (event.details) {
    embed.addFields({
      name: "Details",
      value: sanitizeAuditText(event.details, 1024),
      inline: false,
    });
  }
  for (const field of event.fields ?? []) {
    embed.addFields({
      name: sanitizeAuditText(field.name, 256),
      value: sanitizeAuditText(field.value, 1024),
      inline: field.inline ?? false,
    });
  }

  return embed;
}
