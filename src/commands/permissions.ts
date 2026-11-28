import {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { Command } from "../types/command.js";
import {
  formatDiscordApiError,
  hasRequiredPermissions,
  missingUserPermissionMessage,
  replyEphemeral,
  requireGuild,
  resolveGuildMember,
} from "../admin/discordPerms.js";
import { evaluateAudit } from "../permissions/evaluate.js";
import {
  assertEmbedsWithinDiscordLimits,
  formatAuditEmbeds,
  formatChannelEmbeds,
  formatRoleEmbeds,
  formatUserEmbeds,
} from "../permissions/format.js";
import { inspectChannel, inspectRole, withBotChannelPermissions } from "../permissions/inspect.js";
import {
  botEffectiveOn,
  buildGuildSnapshot,
  inspectGuildMember,
  resolveInspectableChannel,
  THREAD_CHANNEL_TYPES,
  INSPECTABLE_CHANNEL_TYPES,
} from "../permissions/snapshot.js";

const CHANNEL_OPTION_TYPES = [...INSPECTABLE_CHANNEL_TYPES, ...THREAD_CHANNEL_TYPES] as const;

async function replyEmbeds(
  interaction: ChatInputCommandInteraction,
  embeds: ReturnType<typeof formatAuditEmbeds>
): Promise<void> {
  try {
    assertEmbedsWithinDiscordLimits(embeds);
  } catch {
    await interaction.editReply("Het permissierapport is te groot om te versturen. Kies een specifiekere inspectie.");
    return;
  }
  await interaction.editReply({ embeds });
}

const permissionsCommand: Command = {
  data: new SlashCommandBuilder()
    .setName("permissions")
    .setDescription("Bekijk de Discord-permissies van deze server (alleen lezen).")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addSubcommand((sub) =>
      sub.setName("audit").setDescription("Controleer deze server op onverwachte permissies.")
    )
    .addSubcommand((sub) =>
      sub
        .setName("role")
        .setDescription("Bekijk de relevante permissies van een rol.")
        .addRoleOption((opt) =>
          opt.setName("role").setDescription("Rol om te inspecteren").setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("channel")
        .setDescription("Bekijk permissie-overschrijvingen van een kanaal of categorie.")
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Tekstkanaal, aankondigingskanaal of categorie")
            .addChannelTypes(...CHANNEL_OPTION_TYPES)
            .setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("user")
        .setDescription("Bekijk de effectieve permissies van een lid in een kanaal.")
        .addUserOption((opt) =>
          opt.setName("user").setDescription("Serverlid om te inspecteren").setRequired(true)
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Kanaal om te inspecteren (standaard het huidige kanaal)")
            .addChannelTypes(...CHANNEL_OPTION_TYPES)
            .setRequired(false)
        )
    ),
  async execute(interaction) {
    const guildResult = requireGuild(interaction);
    if (!guildResult.ok) {
      await replyEphemeral(interaction, guildResult.message);
      return;
    }

    const member = await resolveGuildMember(interaction);
    const userPerms = member?.permissions ?? interaction.memberPermissions;
    if (!hasRequiredPermissions(userPerms, [PermissionFlagsBits.ManageGuild])) {
      await replyEphemeral(interaction, missingUserPermissionMessage("Server beheren"));
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const guild = guildResult.guild;
      const sub = interaction.options.getSubcommand();

      if (sub === "audit") {
        const snapshot = await buildGuildSnapshot(guild);
        const result = evaluateAudit(snapshot);
        await replyEmbeds(interaction, formatAuditEmbeds(snapshot.name, snapshot.id, result));
        return;
      }

      if (sub === "role") {
        const role = interaction.options.getRole("role", true);
        const snapshot = await buildGuildSnapshot(guild);
        const inspection = inspectRole(snapshot, role.id);
        if (!inspection) {
          await interaction.editReply("Ik kan die rol niet inspecteren in deze server.");
          return;
        }
        await replyEmbeds(interaction, formatRoleEmbeds(inspection));
        return;
      }

      if (sub === "channel") {
        const selected = interaction.options.getChannel("channel", true);
        const resolved = await resolveInspectableChannel(guild, selected.id);
        if (!resolved.ok) {
          await interaction.editReply(resolved.message);
          return;
        }
        const snapshot = await buildGuildSnapshot(guild);
        const inspection = inspectChannel(snapshot, resolved.channel.id);
        if (!inspection) {
          await interaction.editReply("Ik kan dat kanaal niet inspecteren in deze server.");
          return;
        }
        const bot = botEffectiveOn(resolved.channel, guild);
        await replyEmbeds(
          interaction,
          formatChannelEmbeds(withBotChannelPermissions(inspection, bot.botEffective, bot.botCanView))
        );
        return;
      }

      if (sub === "user") {
        const user = interaction.options.getUser("user", true);
        const selected = interaction.options.getChannel("channel");
        const channelId = selected?.id ?? interaction.channelId;
        if (!channelId) {
          await interaction.editReply("Ik kan niet bepalen welk kanaal ik moet inspecteren.");
          return;
        }
        const resolved = await resolveInspectableChannel(guild, channelId);
        if (!resolved.ok) {
          await interaction.editReply(resolved.message);
          return;
        }
        const inspection = await inspectGuildMember(guild, user.id, resolved.channel);
        if ("error" in inspection) {
          await interaction.editReply(inspection.error);
          return;
        }
        await replyEmbeds(interaction, formatUserEmbeds(inspection));
        return;
      }

      await interaction.editReply("Onbekend subcommando. Kies het commando opnieuw uit de lijst.");
    } catch (err) {
      console.error("permissions: command failed", err);
      const mapped = formatDiscordApiError(err);
      await interaction.editReply(mapped ?? "Ik kon de permissies niet inspecteren. Probeer het later opnieuw.");
    }
  },
};

export default permissionsCommand;
