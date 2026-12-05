import { getGuildSettings } from '../../db/repositories/guilds.js';
import { createLogger } from '../../core/logger.js';
import { cleanServerLabel, escapeDiscordText, stripRichText, truncate } from '../../utils/format.js';
import { COLORS } from '../../config/constants.js';
import { buildEmbed } from '../../ui/embeds.js';
import { onGameChat } from '../link-flow.js';
import { dispatchKillfeed, distanceBetween, resolveIdentity } from './killfeed.js';
import { evaluateProtection, formatRaidAlert, parseZone } from './protection.js';
import { expectedDeathPenalty, settleKill } from '../economy-service.js';
import { awardXp } from '../progression-service.js';
import { recordKillStats, recordPveDeath, recordPveKill } from '../../db/repositories/players.js';
import { announceResult, recordRivalKill } from '../rivals-service.js';
import { isNpc } from './parser.js';
import { isStaffMember } from '../staff-service.js';
import { closeSession, openSession } from '../../db/repositories/sessions.js';
import { recordKillfeedEvent } from '../../db/repositories/killfeed.js';
import { classifyDeath, classifyEvent, deliverCause, PLAYER_KILLED_SCIENTIST, rememberUnmatched } from '../death-messages.js';
import { countdownReply, recordEvent } from '../events-countdown.js';
import { chatAction, goHome, recordCombat, setHome } from '../homes-service.js';
import { handleAutoKit } from '../auto-kit-service.js';
import { castVote, isSkipNightTrigger } from '../skip-night.js';
import { getTeamForUser } from '../../db/repositories/teams.js';

const log = createLogger('telemetry');
// Fallback for guilds saved before telemetry.eventCooldownMinutes existed.
export const DEFAULT_EVENT_COOLDOWN_MINUTES = 30;
const MAX_EVENT_COOLDOWN_MINUTES = 1440;

/**
 * Discord repeat window for one server's event posts, from
 * telemetry.eventCooldownMinutes. 0 (or a bad value) turns the window off.
 */
export function eventCooldownMs(settings) {
  const minutes = Number(settings?.telemetry?.eventCooldownMinutes ?? DEFAULT_EVENT_COOLDOWN_MINUTES);
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Math.min(minutes, MAX_EVENT_COOLDOWN_MINUTES) * 60_000;
}

/**
 * Routes parsed WebRCON events to Discord channels and economy hooks.
 * Every send is individually guarded: a deleted channel must never drop the rest
 * of the stream or kill the WebRCON connection.
 */
export class TelemetryRouter {
  constructor({ client, rconManager, nightVotes = null }) {
    this.client = client;
    this.rconManager = rconManager;
    this.nightVotes = nightVotes;
    this.raidBuckets = new Map();
    // serverId:event -> last posted, so one announcement is not posted twice.
    this.eventCooldowns = new Map();
    // Last position seen for a gamertag, used for the {Distance} placeholder.
    this.playerCoords = new Map();
  }

  async handle(server, event) {
    if (!event?.guildId) return;

    try {
      switch (event.kind) {
        case 'kill':
          await this.handleKill(server, event);
          break;
        case 'suicide':
          await this.handleSuicide(server, event);
          break;
        case 'damage':
          await this.handleDamage(server, event);
          break;
        case 'join':
        case 'leave':
          await this.handlePresence(server, event);
          break;
        case 'chat':
          await this.handleChat(server, event);
          break;
        case 'pve': {
          const worldEvent = await this.handleWorldEvent(server, event);
          // A configured event message already covered it; the generic PvE embed
          // is only the fallback, and a repeat inside the cooldown posts nothing.
          if (!worldEvent.discord && !worldEvent.repeated) await this.handlePve(server, event);
          break;
        }
        case 'world_event':
          await this.handleWorldEvent(server, event);
          break;
        case 'admin':
          await this.handleAdmin(server, event);
          break;
        default:
          break;
      }
    } catch (error) {
      log.error(`Telemetry handler failed for ${event.kind}`, error);
    }
  }

  /** The death-message cause for a kill line, if any. Its messages go out on their own, before the usual feed. */
  async handleDeathCause(server, event) {
    const cause = classifyDeath(event, { knownPlayer: (name) => Boolean(resolveIdentity(event.guildId, name)?.userId) });
    if (!cause) {
      rememberUnmatched(event.guildId, event.killer?.name ?? event.cause, event.raw);
      return null;
    }
    // A trap, vehicle, NPC or natural death is not a player kill.
    if (cause.id !== PLAYER_KILLED_SCIENTIST.id) event.npc = true;
    const name = cause.id === PLAYER_KILLED_SCIENTIST.id ? event.killer?.name : event.victim?.name;
    await deliverCause({
      guildId: event.guildId,
      causeId: cause.id,
      values: { name: name ?? 'Someone', victim: event.victim?.name ?? '', killer: event.killer?.name ?? event.cause ?? '', server: cleanServerLabel(server.label, ''), grid: event.coordinates?.grid ?? '', time: new Date().toUTCString().slice(17, 22) },
      connection: server,
      resolveChannel: (guildId, channelId) => this.resolveChannel(guildId, channelId),
    }).catch((error) => log.warn('Death message failed', error));
    return cause;
  }

  async handleWorldEvent(server, event) {
    const cause = classifyEvent(event.raw);
    if (!cause) return { cause: null, discord: false, repeated: false };
    const cooldownMs = eventCooldownMs(getGuildSettings(event.guildId));
    // A repeat inside the window is still a real event to the game server, so
    // the in-game announcement fires every time; only the Discord post is skipped.
    const repeated = this.eventOnCooldown(server, cause.id, cooldownMs);
    if (!repeated) recordEvent(server.serverId ?? server.id, cause.id);
    const result = await deliverCause({
      guildId: event.guildId,
      causeId: cause.id,
      values: { name: '', victim: '', killer: '', server: cleanServerLabel(server.label, ''), grid: event.coordinates?.grid ?? '', time: new Date().toUTCString().slice(17, 22) },
      connection: server,
      resolveChannel: (guildId, channelId) => this.resolveChannel(guildId, channelId),
      skipDiscord: repeated,
    }).catch((error) => {
      log.warn('Event message failed', error);
      return null;
    });
    // Only a posted Discord message starts the window, so a missing events
    // channel still lets the generic PvE embed go out.
    if (result?.discord) this.markEventPosted(server, cause.id);
    return { cause, discord: Boolean(result?.discord), repeated };
  }

  async handleKill(server, event) {
    await this.handleDeathCause(server, event);
    // A player who just killed someone is in a fight: home teleports wait out the combat lock.
    if (!event.npc || /scientist/i.test(event.victim?.name ?? '')) recordCombat(event.guildId, event.killer?.name);
    const settings = getGuildSettings(event.guildId);
    const killer = resolveIdentity(event.guildId, event.killer?.name);
    const victim = resolveIdentity(event.guildId, event.victim?.name);
    const killerMember = killer?.userId ? await this.resolveMember(event.guildId, killer.userId) : null;
    const killerIsStaff = isStaffMember(killerMember, event.guildId);

    // Kill coordinates belong to the victim, so the killer's last known spot is
    // used for {Distance}. Without one the placeholder says "Mystery Box".
    const coords = event.coordinates ?? null;
    const killerCoords = this.trackedCoords(event.guildId, event.killer?.name);
    if (coords) this.rememberCoords(event.guildId, event.victim?.name, coords);

    // The feed renders before settlement, so snapshot the wallet amount this
    // kill is about to take and persist it for the delayed global feed.
    event.stolen =
      !event.npc && killer?.userId && victim?.userId && !killerIsStaff
        ? expectedDeathPenalty({ guildId: event.guildId, victimId: victim.userId, settings })
        : 0;
    if (Number.isFinite(event.distance)) event.distance = Number(event.distance);
    else if (coords && killerCoords) event.distance = Math.round(distanceBetween(killerCoords, coords));

    // Persist every parsed local kill before display filters. The global feed
    // publisher consumes this queue independently of channel availability.
    try {
      recordKillfeedEvent({
        guildId: event.guildId,
        serverId: server.id,
        serverLabel: server.label,
        event,
      });
    } catch (error) {
      log.warn(`Could not persist killfeed event for ${event.guildId}`, error);
    }

    if (event.npc && !settings.killfeed.showNpc) {
      // NPC kills still award the scientist reward to linked players, and a
      // player killed by an NPC still records a PvE death.
      if (killer?.userId && !killerIsStaff) {
        recordPveKill(event.guildId, killer.userId);
        settleKill({ guildId: event.guildId, killerId: killer.userId, victimId: null, npc: true, settings });
      } else if (victim?.userId && isNpc(event.killer?.name)) {
        recordPveDeath(event.guildId, victim.userId);
      }
      return;
    }

    // Stats are written before the feed is formatted so placeholders show the
    // state after this kill (kills, PvP/PvE totals and streaks).
    if (killer?.userId && !killerIsStaff) {
      if (event.npc) recordPveKill(event.guildId, killer.userId);
      else {
        recordKillStats({ guildId: event.guildId, killerId: killer.userId, victimId: victim?.userId ?? null });
        // A kill between two rivals counts toward their match, and settles it at the target.
        try {
          const rival = recordRivalKill({ guildId: event.guildId, killerId: killer.userId, victimId: victim?.userId ?? null });
          if (rival?.settled) await announceResult(this.client, rival.match);
        } catch (error) {
          log.warn(`Rival kill failed for ${event.guildId}`, error);
        }
      }
    } else if (victim?.userId && isNpc(event.killer?.name)) {
      recordPveDeath(event.guildId, victim.userId);
    }

    await dispatchKillfeed({ client: this.client, event, serverLabel: server.label, killerCoords });

    if (killer?.userId) {
      // Staff play support, not the game: no kills, PvE, score or XP for them.
      if (killerIsStaff) return;
      settleKill({
        guildId: event.guildId,
        killerId: killer.userId,
        victimId: victim?.userId ?? null,
        npc: Boolean(event.npc),
        settings,
      });

      awardXp({
        guildId: event.guildId,
        userId: killer.userId,
        xp: event.npc ? 10 : 25,
        kobaScore: event.npc ? 2 : 5,
        member: killerMember,
      });
    }
  }

  coordKey(guildId, gamertag) {
    return `${guildId}:${String(gamertag ?? '').toLowerCase()}`;
  }

  trackedCoords(guildId, gamertag) {
    if (!gamertag) return null;
    return this.playerCoords.get(this.coordKey(guildId, gamertag)) ?? null;
  }

  rememberCoords(guildId, gamertag, coordinates) {
    if (!gamertag || !coordinates) return;
    this.playerCoords.set(this.coordKey(guildId, gamertag), coordinates);
    if (this.playerCoords.size > 1000) {
      const oldest = this.playerCoords.keys().next().value;
      if (oldest !== undefined) this.playerCoords.delete(oldest);
    }
  }

  /** Staff detection needs the live member, not just the linked player row. */
  async resolveMember(guildId, userId) {
    const guild = this.client?.guilds?.cache?.get(guildId);
    if (!guild?.members) return null;
    return guild.members.cache.get(String(userId)) ?? (await guild.members.fetch(String(userId)).catch(() => null));
  }

  async handleSuicide(server, event) {
    if (event.cause) await this.handleDeathCause(server, event);
    const settings = getGuildSettings(event.guildId);
    if (!settings.telemetry.deaths) return;

    const victim = resolveIdentity(event.guildId, event.victim?.name);
    const channel = await this.resolveChannel(event.guildId, settings.channels.telemetry);
    if (!channel) return;

    await channel
      .send({
        embeds: [
          buildEmbed({
            title: 'Player died',
            description: `**${escapeDiscordText(event.victim?.name ?? 'Unknown')}** died${event.coordinates ? ` at grid ${event.coordinates.grid}` : ''}.`,
            color: COLORS.neutral,
          }),
        ],
        allowedMentions: { parse: [] },
      })
      .catch(() => null);

    if (victim?.userId) {
      const member = await this.resolveMember(event.guildId, victim.userId);
      awardXp({ guildId: event.guildId, userId: victim.userId, xp: 2, member });
    }
  }

  async handleDamage(server, event) {
    recordCombat(event.guildId, event.attacker?.name);
    const settings = getGuildSettings(event.guildId);
    if (!settings.orp.raidLinkEnabled) return;
    const damage = Number(event.damage);
    // A line without a readable amount must not reach the alert as "NaN damage".
    if (!Number.isFinite(damage) || damage < Number(settings.orp.raidLinkMinDamage)) return;

    // RaidLink targets the defending team, so the log must name the structure
    // owner ("... owned by Alice"). Without that, no alert is sent.
    const owner = resolveIdentity(event.guildId, event.owner?.name ?? '');
    const team = owner?.teamId ? this.rconManager.getTeam(owner.teamId) : null;
    if (!team) return;

    const protection = evaluateProtection({
      settings,
      team,
      onlineMembers: this.rconManager.onlineCountFor(team.id),
      zone: parseZone(team.orp_zone),
      damage,
      point: event.coordinates,
    });

    const bucket = this.bucketFor(team.id, event, protection);
    if (!bucket) return;

    const channelId = this.rconManager.raidChannelFor(team.id);
    const channel = await this.resolveChannel(event.guildId, channelId);
    if (!channel) return;

    await channel
      .send({
        content: truncate(
          formatRaidAlert({
            team,
            damage: bucket.damage,
            attacker: event.attacker,
            structure: event.structure,
            coordinates: event.coordinates,
            serverLabel: server.label,
          }) + (protection.blocked ? `\nDamage blocked: ${protection.reason}` : protection.reductionPercent ? `\n${protection.reason}` : ''),
          1900,
        ),
        allowedMentions: { parse: [] },
      })
      .catch(() => null);
  }

  eventCooldownKey(server, key) {
    const value = String(key ?? '').trim().toLowerCase();
    if (!value) return null;
    return `${server?.serverId ?? server?.id ?? 'server'}:${value}`;
  }

  /** True while this event's Discord post is inside its window on this server. */
  eventOnCooldown(server, key, cooldownMs, now = Date.now()) {
    if (!(cooldownMs > 0)) return false;
    const mapKey = this.eventCooldownKey(server, key);
    if (!mapKey) return false;
    const last = this.eventCooldowns.get(mapKey) ?? 0;
    return Boolean(last) && now - last < cooldownMs;
  }

  /** Remembers a posted event so repeats inside the window are skipped. In memory, like the raid buckets. */
  markEventPosted(server, key, now = Date.now()) {
    const mapKey = this.eventCooldownKey(server, key);
    if (!mapKey) return;
    this.eventCooldowns.set(mapKey, now);
    if (this.eventCooldowns.size > 500) {
      // Windows are at most a day long.
      for (const [entry, at] of this.eventCooldowns) if (now - at > MAX_EVENT_COOLDOWN_MINUTES * 60_000) this.eventCooldowns.delete(entry);
    }
  }

  /** Coalesces raid damage per team into 10 second windows to avoid channel spam. */
  bucketFor(teamId, event, protection) {
    const now = Date.now();
    const existing = this.raidBuckets.get(teamId);

    if (existing && now - existing.startedAt < 10_000) {
      existing.damage += Number(event.damage) || 0;
      existing.structure = event.structure;
      existing.coordinates = event.coordinates;
      return null;
    }

    const bucket = {
      startedAt: now,
      damage: Number(event.damage) || 0,
      structure: event.structure,
      coordinates: event.coordinates,
      protection,
    };
    this.raidBuckets.set(teamId, bucket);

    if (this.raidBuckets.size > 500) {
      for (const [key, value] of this.raidBuckets) {
        if (now - value.startedAt > 60_000) this.raidBuckets.delete(key);
      }
    }

    return bucket;
  }

  async handlePresence(server, event) {
    const settings = getGuildSettings(event.guildId);
    const isJoin = event.kind === 'join';

    if (isJoin) this.rconManager.markOnline(server.id, event.player?.name, true);
    else this.rconManager.markOnline(server.id, event.player?.name, false);

    const gamertag = event.player?.name;
    const identity = resolveIdentity(event.guildId, gamertag);
    if (isJoin) {
      openSession({ guildId: event.guildId, serverId: server.id, gamertag, userId: identity?.userId ?? null });
    } else {
      closeSession({ guildId: event.guildId, gamertag });
    }

    if (isJoin ? !settings.telemetry.joins : !settings.telemetry.leaves) return;

    const online = this.rconManager.onlineCount(server.id);
    const channel = await this.resolveChannel(event.guildId, settings.channels.joins);
    if (!channel) return;

    await channel
      .send({
        embeds: [
          buildEmbed({
            description: `**${escapeDiscordText(event.player?.name ?? 'Unknown')}** ${isJoin ? 'joined' : 'left'} ${cleanServerLabel(server.label)} · ${online} online`,
            color: isJoin ? COLORS.success : COLORS.neutral,
          }),
        ],
        allowedMentions: { parse: [] },
      })
      .catch(() => null);
  }

  async handleChat(server, event) {
    // The server connection is passed so a refused KOBAid DM can fall back to game chat.
    onGameChat(event, this.client, server);
    if (!event.message) return;

    await this.handleHomeChat(server, event);
    await this.handleAutoKitChat(server, event);
    const reply = countdownReply({ guildId: event.guildId, serverId: server.serverId ?? server.id, player: event.player?.name, message: event.message, channel: event.channel ?? null });
    if (reply && server.send) await server.send(`say ${reply.replace(/[\r\n;]+/g, ' ').slice(0, 240)}`).catch(() => null);

    // Skip-night vote: env.addtime once enough of the players online have voted.
    if (isSkipNightTrigger(event.guildId, event.message)) {
      const serverId = server.serverId ?? server.id;
      const online = this.rconManager?.onlineCount?.(serverId) || this.rconManager?.serverInfo?.(serverId)?.players || 1;
      const result = castVote({ guildId: event.guildId, serverId, voter: event.player?.name, online });
      if (result?.skip && server.send) {
        await server.send(`env.addtime ${result.hours}`).catch(() => null);
        log.info(`Night skipped on ${server.label} (${result.votes}/${result.needed} votes).`);
      }
      if (result?.say && server.send) await server.send(`say ${result.say.replace(/[\r\n;"]+/g, ' ').slice(0, 240)}`).catch(() => null);
    }

    // Frank answers FAQ keywords in Discord channels (see events/message-create).
    // In-game chat is only used for !night voting above.
  }

  /** A quick-chat phrase or word bound to a kit delivers it in game (auto-kits). */
  async handleAutoKitChat(server, event) {
    if (!event.player?.name) return;
    try {
      await handleAutoKit({
        guildId: event.guildId,
        serverId: server.serverId ?? server.id,
        gamertag: event.player.name,
        message: event.message,
        connection: server,
      });
    } catch (error) {
      log.warn(`Auto-kit delivery failed for ${event.guildId}`, error);
    }
  }

  /** !sethome, !home, !setteamhome, !teamhome and the quick-chat phrases admins choose. Answers in game chat. */
  async handleHomeChat(server, event) {
    const action = chatAction(event.guildId, event.message);
    if (!action || !event.player?.name) return;
    const gamertag = event.player.name;
    const userId = resolveIdentity(event.guildId, gamertag)?.userId ?? null;
    const who = { gamertag, userId, team: userId ? getTeamForUser(event.guildId, userId) : null };
    const manager = this.rconManager;
    let text;
    try {
      const team = action === 'team' || action === 'setTeam';
      const result = action === 'set' || action === 'setTeam'
        ? await setHome({ guildId: event.guildId, who, team, manager })
        : await goHome({ guildId: event.guildId, who, team, manager });
      text = result.message;
    } catch (error) {
      text = error?.message ?? 'That did not work.';
    }
    const line = `${gamertag}: ${text}`.replace(/[\r\n;]+/g, ' ').slice(0, 240);
    if (server.send) await server.send(`say ${line}`).catch(() => null);
  }

  async handlePve(server, event) {
    const settings = getGuildSettings(event.guildId);
    if (!settings.telemetry.pveEvents) return;

    // Share the event message's key, so the two paths never report one event twice.
    const key = classifyEvent(event.raw)?.id ?? event.subject;
    if (this.eventOnCooldown(server, key, eventCooldownMs(settings))) return;

    const channel = await this.resolveChannel(event.guildId, settings.channels.telemetry);
    if (!channel) return;

    const sent = await channel
      .send({
        embeds: [
          buildEmbed({
            title: 'PvE event',
            description: `**${escapeDiscordText(event.subject ?? 'event').replace(/^./, (char) => char.toUpperCase())}** activity detected on ${cleanServerLabel(server.label)}.`,
            color: COLORS.info,
          }),
        ],
      })
      .catch(() => null);
    if (sent) this.markEventPosted(server, key);
  }

  async handleAdmin(server, event) {
    const settings = getGuildSettings(event.guildId);
    if (!settings.telemetry.adminOverrides) return;

    const channel = await this.resolveChannel(event.guildId, settings.channels.modLog);
    if (!channel) return;

    await channel
      .send({
        embeds: [buildEmbed({ title: 'Admin action', description: stripRichText(truncate(event.raw, 1900)), color: COLORS.warning })],
      })
      .catch(() => null);
  }

  async resolveChannel(guildId, channelId) {
    if (!channelId) return null;
    const guild = await this.client.guilds.fetch(guildId).catch(() => null);
    if (!guild) return null;
    const channel = await guild.channels.fetch(channelId).catch(() => null);
    return channel?.isTextBased() ? channel : null;
  }
}
