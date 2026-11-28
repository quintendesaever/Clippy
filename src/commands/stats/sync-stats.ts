import { MessageFlags, SlashCommandBuilder, PermissionFlagsBits } from "discord.js";
import { supabase } from "../../supabase.js";
import { ensureGuild } from "../../stats/helpers.js";
import { syncGuildMembers } from "../../stats/members.js";
import type { Command } from "../../types/command.js";
import { buildChannelSyncEmbed, buildMemberSyncEmbed } from "../../admin/replyEmbeds.js";

const MEMBERS_INTENT_REPLY =
  "Leden ophalen is mislukt. Zet **Server Members Intent** aan in het Discord Developer Portal en probeer het opnieuw.";

export const syncStats: Command = {
  data: new SlashCommandBuilder()
    .setName("stats")
    .setDescription("Synchroniseer kanalen en leden met de statistiekendatabase")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("sync-channels")
        .setDescription("Synchroniseer de kanaalnamen met de statistiekendatabase")
    )
    .addSubcommand((sub) =>
      sub
        .setName("sync-members")
        .setDescription("Synchroniseer de leden en hun avatars met de database")
    ),
  async execute(interaction) {
    if (!interaction.isChatInputCommand() || !interaction.guildId || !interaction.guild) return;

    const sub = interaction.options.getSubcommand();

    if (sub === "sync-channels") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const guild = interaction.guild;
      const guildId = guild.id;
      await guild.channels.fetch();

      const now = new Date().toISOString();
      const rows = [...guild.channels.cache.values()]
        .filter((channel) => channel.name)
        .map((channel) => ({
          guild_id: guildId,
          channel_id: channel.id,
          name: channel.name!,
          updated_at: now,
        }));

      const INSERT_CHUNK = 80;
      for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
        const chunk = rows.slice(i, i + INSERT_CHUNK);
        const { error } = await supabase
          .from("channels")
          .upsert(chunk, { onConflict: "guild_id,channel_id" });
        if (error) {
          console.error("stats: sync channels upsert failed", error);
          await interaction.editReply("Kanalen synchroniseren mislukt. Probeer het later opnieuw.");
          return;
        }
      }

      const currentIds = new Set(rows.map((row) => row.channel_id));
      const { data: existing, error: selectError } = await supabase
        .from("channels")
        .select("channel_id")
        .eq("guild_id", guildId);

      if (selectError) {
        console.error("stats: sync channels select failed", selectError);
        await interaction.editReply(
          `**${rows.length}** ${rows.length === 1 ? "kanaal" : "kanalen"} gesynchroniseerd, maar het opruimen van verwijderde kanalen is mislukt. Probeer het later opnieuw.`
        );
        return;
      }

      const staleIds = (existing ?? [])
        .map((row) => row.channel_id)
        .filter((channelId) => !currentIds.has(channelId));

      if (staleIds.length > 0) {
        const { error: deleteError } = await supabase
          .from("channels")
          .delete()
          .eq("guild_id", guildId)
          .in("channel_id", staleIds);
        if (deleteError) {
          console.error("stats: sync channels prune failed", deleteError);
          await interaction.editReply(
            `**${rows.length}** ${rows.length === 1 ? "kanaal" : "kanalen"} gesynchroniseerd, maar het opruimen van verwijderde kanalen is mislukt. Probeer het later opnieuw.`
          );
          return;
        }
      }

      await interaction.editReply({
        embeds: [buildChannelSyncEmbed({ synced: rows.length, removed: staleIds.length })],
      });
      return;
    }

    if (sub === "sync-members") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      try {
        const guild = interaction.guild;
        await ensureGuild(guild.id);
        const result = await syncGuildMembers(guild);

        if (result.error) {
          console.error("stats: sync members failed", result.error);
          await interaction.editReply(
            /intent/i.test(result.error)
              ? MEMBERS_INTENT_REPLY
              : "Leden synchroniseren mislukt. Probeer het later opnieuw."
          );
          return;
        }

        await interaction.editReply({
          embeds: [
            buildMemberSyncEmbed({
              humans: result.humanCount,
              bots: result.count - result.humanCount,
            }),
          ],
        });
      } catch (err) {
        console.error("stats: sync members failed", err);
        await interaction.editReply(
          /intent/i.test(String(err))
            ? MEMBERS_INTENT_REPLY
            : "Leden synchroniseren mislukt. Probeer het later opnieuw."
        );
      }
      return;
    }

    await interaction.reply({
      content: "Onbekend subcommando. Kies het commando opnieuw uit de lijst.",
      flags: MessageFlags.Ephemeral,
    });
  },
};

export default syncStats;
