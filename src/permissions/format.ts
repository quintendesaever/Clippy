import type { EmbedBuilder } from "discord.js";
import { brandEmbed, formatDiscordDateTime, STATUS_COLORS } from "../embeds.js";
import { formatBitList, listedBits, permissionLabel, RELEVANT_PERMISSIONS } from "./flags.js";
import { roleKindLabel } from "./serverPolicy.js";
import type {
  AuditResult,
  ChannelInspection,
  Finding,
  FindingSeverity,
  RoleInspection,
  UserInspection,
} from "./types.js";

export const DISCORD_EMBED_TITLE_LIMIT = 256;
export const DISCORD_EMBED_DESCRIPTION_LIMIT = 4096;
const DISCORD_EMBED_FIELD_NAME_LIMIT = 256;
export const DISCORD_EMBED_FIELD_VALUE_LIMIT = 1024;
const DISCORD_MAX_EMBEDS = 10;
const DISCORD_MAX_FIELDS = 25;

const STATUS_MARK: Record<FindingSeverity, string> = {
  fail: "❌",
  warn: "⚠️",
  ok: "✅",
};

const STATUS_LABEL: Record<FindingSeverity, string> = {
  fail: "Incorrect",
  warn: "Controleren",
  ok: "Verwacht",
};

function truncateText(text: string, max: number): string {
  if (text.length <= max) return text;
  if (max <= 1) return "…";
  return `${text.slice(0, max - 1)}…`;
}

function clipFieldValue(text: string): string {
  return truncateText(text, DISCORD_EMBED_FIELD_VALUE_LIMIT);
}

function clipDescription(text: string): string {
  return truncateText(text, DISCORD_EMBED_DESCRIPTION_LIMIT);
}

function clipTitle(text: string): string {
  return truncateText(text, DISCORD_EMBED_TITLE_LIMIT);
}

function findingLine(finding: Finding): string {
  return `${STATUS_MARK[finding.severity]} **${finding.title}**\n${finding.detail}`;
}

function packLines(lines: string[], limit: number): { text: string; used: number; omitted: number } {
  if (lines.length === 0) return { text: "", used: 0, omitted: 0 };
  const parts: string[] = [];
  let used = 0;
  for (let i = 0; i < lines.length; i++) {
    const next = parts.length === 0 ? lines[i]! : `${parts.join("\n\n")}\n\n${lines[i]}`;
    const remaining = lines.length - i - 1;
    const suffix = remaining > 0 ? `\n\n…en nog ${remaining}` : "";
    if (next.length + suffix.length > limit && parts.length > 0) {
      const omitted = lines.length - i;
      return { text: `${parts.join("\n\n")}\n\n…en nog ${omitted}`, used: parts.length, omitted };
    }
    parts.push(lines[i]!);
    used += 1;
  }
  return { text: parts.join("\n\n"), used, omitted: 0 };
}

export function formatAuditEmbeds(guildName: string, guildId: string, result: AuditResult): EmbedBuilder[] {
  const findings = result.findings;
  const failCount = findings.filter((finding) => finding.severity === "fail").length;
  const warnCount = findings.filter((finding) => finding.severity === "warn").length;
  const okCount = findings.filter((finding) => finding.severity === "ok").length;

  const summaryColor =
    failCount > 0 ? STATUS_COLORS.error : warnCount > 0 ? STATUS_COLORS.warn : STATUS_COLORS.success;

  const summary = brandEmbed({ footer: "Permissies" })
    .setTitle(clipTitle("Permissie-audit"))
    .setColor(summaryColor)
    .setDescription(
      clipDescription(
        [
          `**${failCount}** ❌ Incorrect · **${warnCount}** ⚠️ Controleren · **${okCount}** ✅ Verwacht`,
          `Server: **${guildName}** (\`${guildId}\`)`,
          "Alleen-lezen rapport. Clippy wijzigt geen permissies.",
        ].join("\n")
      )
    );

  const embeds: EmbedBuilder[] = [summary];
  let omitted = 0;

  for (const severity of ["fail", "warn", "ok"] as const) {
    const group = findings.filter((finding) => finding.severity === severity);
    if (group.length === 0) continue;
    if (embeds.length >= DISCORD_MAX_EMBEDS) {
      omitted += group.length;
      continue;
    }
    const packed = packLines(group.map(findingLine), DISCORD_EMBED_DESCRIPTION_LIMIT);
    omitted += packed.omitted;
    embeds.push(
      brandEmbed({ footer: "Permissies" })
        .setTitle(clipTitle(`${STATUS_MARK[severity]} ${STATUS_LABEL[severity]}`))
        .setColor(({ fail: STATUS_COLORS.error, warn: STATUS_COLORS.warn, ok: STATUS_COLORS.success })[severity])
        .setDescription(clipDescription(packed.text || "geen"))
    );
  }

  if (omitted > 0) {
    summary.addFields({ name: "Weggelaten", value: clipFieldValue(`…en nog ${omitted}`) });
  }

  return embeds.slice(0, DISCORD_MAX_EMBEDS);
}

function highRiskStatus(inspection: RoleInspection): string {
  if (inspection.highRiskGranted.length === 0) return "✅ geen risicovolle permissies expliciet toegekend";
  if (inspection.kind === "staff") {
    return `✅ staffrol met ${formatBitList(inspection.highRiskGranted)}`;
  }
  if (inspection.kind === "managed") {
    return `⚠️ beheerde rol met ${formatBitList(inspection.highRiskGranted)}`;
  }
  if (inspection.kind === "everyone" || inspection.kind === "human") {
    return `❌ ${formatBitList(inspection.highRiskGranted)}`;
  }
  return formatBitList(inspection.highRiskGranted);
}

export function formatRoleEmbeds(inspection: RoleInspection): EmbedBuilder[] {
  const granted = inspection.explicitPermissions.filter((entry) => entry.granted);
  const permLines =
    granted.length === 0
      ? "Geen relevante permissies zijn expliciet toegekend."
      : granted.map((entry) => `• ${permissionLabel(entry.bit)}`).join("\n");

  const manageability =
    inspection.manageable == null
      ? "onbekend — Clippy kon zijn lid niet ophalen (inspectie blijft mogelijk)"
      : inspection.manageable
        ? "ja — Clippy kan deze rol bij een toekomstige wijziging aanpassen"
        : "nee — de hiërarchie verhindert dat Clippy deze rol aanpast (inspectie blijft mogelijk)";

  const pin = inspection.pinMessages
    ? inspection.pinExpected
      ? "✅ toegekend (verwacht volgens serverbeleid)"
      : "✅ toegekend"
    : inspection.pinExpected
      ? "❌ ontbreekt (verwacht volgens serverbeleid)"
      : "niet toegekend";

  const embed = brandEmbed({ footer: "Permissies" })
    .setTitle(clipTitle(`Rol ${inspection.role.name}`))
    .setColor(
      inspection.highRiskGranted.length > 0 && (inspection.kind === "human" || inspection.kind === "everyone")
        ? STATUS_COLORS.error
        : STATUS_COLORS.info
    )
    .addFields(
      {
        name: "Identiteit",
        value: clipFieldValue(
          [
            `Naam: **${inspection.role.name}**`,
            `ID: \`${inspection.role.id}\``,
            `Beheerd: ${inspection.role.managed ? "ja" : "nee"}`,
            `Vermeldbaar: ${inspection.role.mentionable ? "ja" : "nee"}`,
            `Positie in hiërarchie: ${inspection.role.position}`,
            `Classificatie: ${roleKindLabel(inspection.kind)}`,
          ].join("\n")
        ),
      },
      {
        name: "Relevante basispermissies (expliciet)",
        value: clipFieldValue(permLines),
      },
      {
        name: "Risicostatus",
        value: clipFieldValue(highRiskStatus(inspection)),
      },
      {
        name: "Berichten vastzetten",
        value: clipFieldValue(pin),
      },
      {
        name: "Beheerbaarheid (niet inspecteerbaarheid)",
        value: clipFieldValue(manageability),
      }
    );

  if (inspection.channelOverrides.length > 0) {
    const lines = inspection.channelOverrides.map((entry) => {
      const allow = formatBitList(listedBits(entry.allow, RELEVANT_PERMISSIONS));
      const deny = formatBitList(listedBits(entry.deny, RELEVANT_PERMISSIONS));
      return `• #${entry.channelName}: toestaan ${allow}; weigeren ${deny}`;
    });
    const omitted =
      inspection.omittedOverrides > 0 ? `\n…en nog ${inspection.omittedOverrides}` : "";
    embed.addFields({
      name: "Relevante kanaaloverschrijvingen",
      value: clipFieldValue(`${lines.join("\n")}${omitted}`),
    });
  }

  if (inspection.notes.length > 0) {
    embed.addFields({ name: "Notities", value: clipFieldValue(inspection.notes.join("\n")) });
  }

  return [embed];
}

export function formatChannelEmbeds(inspection: ChannelInspection): EmbedBuilder[] {
  const locked =
    inspection.channel.permissionsLocked == null
      ? "niet van toepassing"
      : inspection.channel.permissionsLocked
        ? "ja (gesynchroniseerd met categorie)"
        : "nee (niet gesynchroniseerd)";

  const overwriteLines =
    inspection.overwrites.length === 0
      ? "Geen relevante overschrijvingen."
      : inspection.overwrites.map((overwrite) => {
          const allow = formatBitList(listedBits(overwrite.allow, RELEVANT_PERMISSIONS));
          const deny = formatBitList(listedBits(overwrite.deny, RELEVANT_PERMISSIONS));
          const tags = [
            overwrite.everyone ? "@everyone" : null,
            overwrite.member ? "lidspecifiek" : null,
          ].filter(Boolean);
          const tagText = tags.length ? ` (${tags.join(", ")})` : "";
          const label = overwrite.member ? `lid \`${overwrite.id}\`` : overwrite.everyone ? "@everyone" : `@${overwrite.name}`;
          return `• ${label}${tagText}: toestaan ${allow}; weigeren ${deny}`;
        });

  const packed = packLines(
    Array.isArray(overwriteLines) ? overwriteLines : [overwriteLines],
    DISCORD_EMBED_FIELD_VALUE_LIMIT
  );

  const embed = brandEmbed({ footer: "Permissies" })
    .setTitle(clipTitle(`${inspection.channel.kind === "category" ? "Categorie" : "Kanaal"} ${inspection.channel.name}`))
    .setColor(STATUS_COLORS.info)
    .addFields(
      {
        name: "Identiteit",
        value: clipFieldValue(
          [
            `Naam: **${inspection.channel.name}**`,
            `ID: \`${inspection.channel.id}\``,
            `Type: ${{ text: "tekst", announcement: "aankondiging", category: "categorie" }[inspection.channel.kind]}`,
            `Bovenliggend: ${inspection.parentName ? `#${inspection.parentName}` : "geen"}`,
            `Gesynchroniseerd: ${locked}`,
          ].join("\n")
        ),
      },
      {
        name: "Relevante overschrijvingen",
        value: clipFieldValue(packed.text || "Geen relevante overschrijvingen."),
      }
    );

  if (inspection.botEffective) {
    const lines = inspection.botEffective.map(
      (entry) => `${entry.allowed ? "✅" : "❌"} ${permissionLabel(entry.bit)}`
    );
    embed.addFields({
      name: "Effectieve permissies van Clippy",
      value: clipFieldValue(lines.join("\n")),
    });
  }

  if (inspection.notes.length > 0) {
    embed.addFields({ name: "Notities", value: clipFieldValue(inspection.notes.join("\n")) });
  }

  return [embed];
}

export function formatUserEmbeds(inspection: UserInspection): EmbedBuilder[] {
  const color = inspection.computed ? STATUS_COLORS.info : STATUS_COLORS.warn;
  const embed = brandEmbed({ footer: "Permissies" })
    .setTitle(clipTitle(`Lid ${inspection.displayName}`))
    .setColor(color)
    .addFields({
      name: "Identiteit",
      value: clipFieldValue(
        [
          `Lid: **${inspection.displayName}** (<@${inspection.userId}>)`,
          `Kanaal: **#${inspection.channelName}** (\`${inspection.channelId}\`)`,
        ].join("\n")
      ),
    });

  if (inspection.computed) {
    const lines = inspection.effective.map(
      (entry) => `${entry.allowed ? "✅" : "❌"} ${permissionLabel(entry.bit)}`
    );
    embed.addFields({
      name: "Effectieve permissies in dit kanaal",
      value: clipFieldValue(lines.join("\n") || "Geen berekend."),
    });
  } else {
    embed.addFields({
      name: "Effectieve permissies in dit kanaal",
      value: "Ik kon de effectieve permissies van dit lid in dat kanaal niet berekenen.",
    });
  }

  const roleLines =
    inspection.roles.length === 0
      ? "Geen rollen naast @everyone."
      : inspection.roles.map((role) => `• @${role.name} (\`${role.id}\`)`).join("\n");
  const packedRoles = packLines(roleLines.split("\n"), DISCORD_EMBED_FIELD_VALUE_LIMIT);
  embed.addFields({ name: "Rollen", value: clipFieldValue(packedRoles.text) });

  const notes = [...inspection.notes];
  if (inspection.owner) notes.unshift("Dit lid is de eigenaar van de server (eigenaar heeft voorrang).");
  if (inspection.administrator) notes.unshift("Beheerder is toegekend, dus Discord staat de meeste kanaalpermissies toe.");
  if (inspection.timedOut) {
    notes.unshift(
      `Dit lid heeft een time-out${inspection.timeoutUntil ? ` tot ${formatDiscordDateTime(new Date(inspection.timeoutUntil))}` : ""}. Een time-out staat los van kanaaloverschrijvingen.`
    );
  }
  if (notes.length > 0) {
    embed.addFields({ name: "Notities", value: clipFieldValue(notes.join("\n")) });
  }

  return [embed];
}

export function assertEmbedsWithinDiscordLimits(embeds: EmbedBuilder[]): void {
  if (embeds.length > DISCORD_MAX_EMBEDS) {
    throw new Error(`Too many embeds: ${embeds.length}`);
  }
  let totalLength = 0;
  for (const embed of embeds) {
    const json = embed.toJSON();
    totalLength += (json.title?.length ?? 0) + (json.description?.length ?? 0) +
      (json.footer?.text.length ?? 0) + (json.author?.name.length ?? 0);
    if ((json.title?.length ?? 0) > DISCORD_EMBED_TITLE_LIMIT) {
      throw new Error("embed title exceeds Discord limit");
    }
    if ((json.description?.length ?? 0) > DISCORD_EMBED_DESCRIPTION_LIMIT) {
      throw new Error("embed description exceeds Discord limit");
    }
    if ((json.fields?.length ?? 0) > DISCORD_MAX_FIELDS) {
      throw new Error("embed has too many fields");
    }
    for (const field of json.fields ?? []) {
      totalLength += field.name.length + field.value.length;
      if (field.name.length > DISCORD_EMBED_FIELD_NAME_LIMIT) {
        throw new Error("field name exceeds Discord limit");
      }
      if (field.value.length > DISCORD_EMBED_FIELD_VALUE_LIMIT) {
        throw new Error("field value exceeds Discord limit");
      }
    }
  }
  if (totalLength > 6000) throw new Error("embeds exceed Discord total character limit");
}
