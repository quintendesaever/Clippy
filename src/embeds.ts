import { EmbedBuilder, time, TimestampStyles } from "discord.js";
import { getPublicDashboardUrl } from "./config.js";

export const BRAND_COLOR = 0x5865f2;
export const STATUS_COLORS = { success: 0x22c55e, warn: 0xf59e0b, error: 0xef4444, info: 0x3b82f6 } as const;
export type EmbedStatus = keyof typeof STATUS_COLORS;
export type BrandEmbedOptions = {
  title?: string;
  description?: string;
  color?: number;
  footer?: string;
  timestamp?: boolean | Date;
};

export function brandFooter(suffix?: string): string {
  return suffix ? `Clippy · ${suffix}` : "Clippy";
}

export function brandEmbed(options: BrandEmbedOptions = {}): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(options.color ?? BRAND_COLOR).setFooter({ text: brandFooter(options.footer) });
  if (options.title !== undefined) embed.setTitle(options.title);
  if (options.description !== undefined) embed.setDescription(options.description);
  if (options.timestamp) embed.setTimestamp(options.timestamp === true ? new Date() : options.timestamp);
  return embed;
}

export function formatDiscordDateTime(date: Date): string {
  return `${time(date, TimestampStyles.FullDateShortTime)} (${time(date, TimestampStyles.RelativeTime)})`;
}

export function botSettingsLink(): string {
  return `[Beheer → Bot](${getPublicDashboardUrl()}/admin/bot)`;
}
