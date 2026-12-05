/*
 * ServerInsights, a Vencord plugin
 * Copyright (c) 2026 lucas.vmm
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { classNameFactory } from "@utils/css";
import { copyWithToast } from "@utils/discord";
import { useAwaiter } from "@utils/react";
import { Guild, RenderModalProps, Role, User } from "@vencord/discord-types";
import {
    ChannelStore,
    EmojiStore,
    GuildMemberCountStore,
    GuildMemberStore,
    GuildRoleStore,
    Modal,
    openModal,
    Parser,
    PermissionsBits,
    SnowflakeUtils,
    StickersStore,
    TabBar,
    Timestamp,
    useMemo,
    UserStore,
    UserUtils,
    useState
} from "@webpack/common";
import type { ReactNode } from "react";

import { settings } from "./settings";

const cl = classNameFactory("vc-si-");

export function openInsightsModal(guild: Guild) {
    openModal(props => <InsightsModal guild={guild} modalProps={props} />);
}

// ───────────────────────── constants ─────────────────────────

const VERIFICATION = ["None", "Low (verified email)", "Medium (registered 5+ min)", "High (member 10+ min)", "Highest (verified phone)"];
const CONTENT_FILTER = ["Disabled", "Members without roles", "All members"];
const NSFW_LEVEL = ["Default", "Explicit", "Safe", "Age restricted"];
const MFA = ["Not required", "Required for moderators"];
const NOTIFICATIONS = ["All messages", "Only @mentions"];

// index = premium tier (0..3)
const EMOJI_SLOTS = [50, 100, 150, 250];
const STICKER_SLOTS = [5, 15, 30, 60];
const SOUND_SLOTS = [8, 24, 36, 48];
const BITRATE_KBPS = [96, 128, 256, 384];
const UPLOAD_MB = [10, 10, 50, 100];
const BOOSTS_FOR_TIER = [0, 2, 7, 14];

const enum ChannelType {
    TEXT = 0,
    VOICE = 2,
    CATEGORY = 4,
    ANNOUNCEMENT = 5,
    ANNOUNCEMENT_THREAD = 10,
    PUBLIC_THREAD = 11,
    PRIVATE_THREAD = 12,
    STAGE = 13,
    DIRECTORY = 14,
    FORUM = 15,
    MEDIA = 16
}

const CHANNEL_NAMES: Record<number, string> = {
    [ChannelType.TEXT]: "Text",
    [ChannelType.VOICE]: "Voice",
    [ChannelType.CATEGORY]: "Categories",
    [ChannelType.ANNOUNCEMENT]: "Announcement",
    [ChannelType.STAGE]: "Stage",
    [ChannelType.DIRECTORY]: "Directory",
    [ChannelType.FORUM]: "Forum",
    [ChannelType.MEDIA]: "Media"
};

const enum Tab {
    Overview,
    Members,
    Channels,
    Roles,
    Assets,
    Features
}

// ───────────────────────── helpers ─────────────────────────

const fmt = (n: number | undefined | null) => n == null || Number.isNaN(n) ? "?" : n.toLocaleString();
const pct = (part: number, total: number) => total > 0 ? `${(part / total * 100).toFixed(1)}%` : "-";

function age(ms: number) {
    const days = Math.floor((Date.now() - ms) / 86_400_000);
    const years = Math.floor(days / 365);
    const months = Math.min(11, Math.floor((days % 365) / 30.44));
    const parts: string[] = [];
    if (years) parts.push(`${years}y`);
    if (months) parts.push(`${months}mo`);
    if (!years) parts.push(`${days % 30}d`);
    return `${parts.join(" ")} (${days.toLocaleString()} days)`;
}

const mention = (type: "#" | "@", id?: string | null) => id ? Parser.parse(`<${type}${id}>`) : "-";
const ts = (ms: number) => <Timestamp timestamp={new Date(ms)} />;
const prettyFeature = (f: string) => f.toLowerCase().split("_").map(w => w[0]?.toUpperCase() + w.slice(1)).join(" ");

function hasPerm(perms: bigint, bit: bigint | undefined) {
    return bit != null && (perms & bit) === bit;
}

// ───────────────────────── data collection ─────────────────────────

function collectChannels(guild: Guild) {
    const channels = Object.values(ChannelStore.getMutableGuildChannelsForGuild(guild.id) ?? {}) as any[];
    const byType: Record<string, number> = {};
    let nsfw = 0, privateCount = 0, slowmode = 0;
    const viewBit = PermissionsBits.VIEW_CHANNEL;

    for (const c of channels) {
        const name = CHANNEL_NAMES[c.type] ?? `Other (${c.type})`;
        byType[name] = (byType[name] ?? 0) + 1;
        if (c.nsfw) nsfw++;
        if (c.rateLimitPerUser > 0) slowmode++;
        const everyone = c.permissionOverwrites?.[guild.id];
        if (everyone && hasPerm(BigInt(everyone.deny ?? 0), viewBit)) privateCount++;
    }

    const nonCategory = channels.filter(c => c.type !== ChannelType.CATEGORY).length;
    return { total: channels.length, nonCategory, byType, nsfw, privateCount, slowmode };
}

function collectRoles(guild: Guild) {
    const roles = GuildRoleStore.getSortedRoles(guild.id).filter(r => r.id !== guild.id); // drop @everyone
    const everyone = GuildRoleStore.getSortedRoles(guild.id).find(r => r.id === guild.id);
    const admin = roles.filter(r => hasPerm(r.permissions, PermissionsBits.ADMINISTRATOR));
    const dangerous = [PermissionsBits.BAN_MEMBERS, PermissionsBits.KICK_MEMBERS, PermissionsBits.MANAGE_GUILD, PermissionsBits.MANAGE_ROLES, PermissionsBits.MANAGE_CHANNELS];

    return {
        roles,
        everyone,
        total: roles.length,
        hoisted: roles.filter(r => r.hoist).length,
        mentionable: roles.filter(r => r.mentionable).length,
        bot: roles.filter(r => r.tags?.bot_id).length,
        integration: roles.filter(r => r.managed && !r.tags?.bot_id && r.tags?.premium_subscriber === undefined).length,
        booster: roles.find(r => r.tags && "premium_subscriber" in r.tags),
        colored: roles.filter(r => r.color !== 0).length,
        withIcon: roles.filter(r => r.icon || r.unicodeEmoji).length,
        admin,
        moderation: roles.filter(r => !hasPerm(r.permissions, PermissionsBits.ADMINISTRATOR) && dangerous.some(b => hasPerm(r.permissions, b))).length,
        everyoneCanMentionEveryone: everyone ? hasPerm(everyone.permissions, PermissionsBits.MENTION_EVERYONE) : false,
        everyoneIsAdmin: everyone ? hasPerm(everyone.permissions, PermissionsBits.ADMINISTRATOR) : false
    };
}

function collectAssets(guild: Guild) {
    const tier = guild.premiumTier ?? 0;
    const extra = guild.premiumFeatures ?? { additionalEmojiSlots: 0, additionalStickerSlots: 0, additionalSoundSlots: 0 };
    const emojis = EmojiStore.getGuildEmoji(guild.id) ?? [];
    const animated = emojis.filter(e => e.animated).length;
    const stickers = StickersStore.getStickersByGuildId(guild.id) ?? [];
    const emojiLimit = EMOJI_SLOTS[tier] + (extra.additionalEmojiSlots ?? 0);

    return {
        tier,
        static: emojis.length - animated,
        animated,
        emojiLimit,
        unavailable: emojis.filter(e => (e as any).available === false).length,
        stickers: stickers.length,
        stickerLimit: STICKER_SLOTS[tier] + (extra.additionalStickerSlots ?? 0),
        soundLimit: SOUND_SLOTS[tier] + (extra.additionalSoundSlots ?? 0)
    };
}

function collectMembers(guild: Guild, scan: boolean) {
    const total = GuildMemberCountStore.getMemberCount(guild.id);
    const online = GuildMemberCountStore.getOnlineCount(guild.id);
    const result = { total, online, cached: 0, bots: 0, humans: 0, boosters: 0, timedOut: 0, scanned: scan };

    if (scan) {
        const members = GuildMemberStore.getMembers(guild.id) ?? [];
        const now = Date.now();
        result.cached = members.length;
        for (const m of members) {
            if (UserStore.getUser(m.userId)?.bot) result.bots++;
            else result.humans++;
            if (m.premiumSince) result.boosters++;
            if (m.communicationDisabledUntil && new Date(m.communicationDisabledUntil).getTime() > now) result.timedOut++;
        }
    }

    return result;
}

// ───────────────────────── UI pieces ─────────────────────────

function Section({ title, children }: { title: string; children: ReactNode; }) {
    return (
        <section className={cl("section")}>
            <h3 className={cl("section-title")}>{title}</h3>
            <div className={cl("grid")}>{children}</div>
        </section>
    );
}

function Field({ label, value, warn }: { label: string; value: ReactNode; warn?: boolean; }) {
    return (
        <div className={cl("field", { warn: !!warn })}>
            <span className={cl("label")}>{label}</span>
            <span className={cl("value")}>{value}</span>
        </div>
    );
}

function Meter({ label, used, max }: { label: string; used: number; max: number; }) {
    const ratio = max > 0 ? Math.min(used / max, 1) : 0;
    return (
        <div className={cl("meter")}>
            <div className={cl("meter-head")}>
                <span className={cl("label")}>{label}</span>
                <span className={cl("value")}>{fmt(used)} / {fmt(max)}</span>
            </div>
            <div className={cl("meter-track")}>
                <div className={cl("meter-fill", { full: ratio >= 1 })} style={{ width: `${ratio * 100}%` }} />
            </div>
        </div>
    );
}

function RoleChip({ role }: { role: Role; }) {
    const color = role.colorString;
    return (
        <span className={cl("chip", "role")} title={role.id}>
            <span className={cl("role-dot")} style={{ background: color ?? "var(--text-muted)" }} />
            {role.name}
        </span>
    );
}

// ───────────────────────── tabs ─────────────────────────

function OverviewTab({ guild }: { guild: Guild; }) {
    const created = SnowflakeUtils.extractTimestamp(guild.id);
    const [owner] = useAwaiter(() => UserUtils.getUser(guild.ownerId), { deps: [guild.ownerId], fallbackValue: null as User | null });
    const me = UserStore.getCurrentUser();
    const myMember = GuildMemberStore.getMember(guild.id, me.id);
    const tier = guild.premiumTier ?? 0;
    const boosts = guild.premiumSubscriberCount ?? 0;
    const nextTier = tier < 3 ? BOOSTS_FOR_TIER[tier + 1] : null;

    return (
        <>
            <Section title="General">
                <Field label="Server ID" value={guild.id} />
                <Field label="Owner" value={owner ? Parser.parse(`<@${owner.id}>`) : guild.ownerId} />
                <Field label="Created" value={ts(created)} />
                <Field label="Server age" value={age(created)} />
                <Field label="Vanity URL" value={guild.vanityURLCode ? `discord.gg/${guild.vanityURLCode}` : "-"} />
                <Field label="Preferred locale" value={guild.preferredLocale || "-"} />
                <Field label="Max members" value={fmt(guild.maxMembers)} />
                <Field label="Max video users" value={fmt(guild.maxVideoChannelUsers)} />
            </Section>

            <Section title="Boosts">
                <Field label="Level" value={`Level ${tier}`} />
                <Field label="Boosts" value={nextTier != null ? `${fmt(boosts)} (${Math.max(nextTier - boosts, 0)} to level ${tier + 1})` : fmt(boosts)} />
                <Field label="Upload limit" value={`${UPLOAD_MB[tier]} MB`} />
                <Field label="Voice bitrate" value={`${BITRATE_KBPS[tier]} kbps`} />
                <Field label="Progress bar" value={guild.premiumProgressBarEnabled ? "Visible" : "Hidden"} />
            </Section>

            <Section title="Security & Moderation">
                <Field label="Verification" value={VERIFICATION[guild.verificationLevel] ?? "?"} warn={guild.verificationLevel === 0} />
                <Field label="Explicit media filter" value={CONTENT_FILTER[guild.explicitContentFilter] ?? "?"} warn={guild.explicitContentFilter === 0} />
                <Field label="2FA for moderators" value={MFA[guild.mfaLevel] ?? "?"} warn={guild.mfaLevel === 0} />
                <Field label="NSFW level" value={NSFW_LEVEL[guild.nsfwLevel] ?? "?"} />
                <Field label="Default notifications" value={NOTIFICATIONS[guild.defaultMessageNotifications] ?? "?"} />
                <Field label="AutoMod" value={guild.features.has("AUTO_MODERATION") ? "Enabled" : "Off"} />
            </Section>

            <Section title="Special channels">
                <Field label="System" value={mention("#", guild.systemChannelId)} />
                <Field label="Rules" value={mention("#", guild.rulesChannelId)} />
                <Field label="Community updates" value={mention("#", guild.publicUpdatesChannelId)} />
                <Field label="Safety alerts" value={mention("#", guild.safetyAlertsChannelId)} />
                <Field label="AFK channel" value={mention("#", guild.afkChannelId)} />
                <Field label="AFK timeout" value={guild.afkTimeout ? `${guild.afkTimeout / 60} min` : "-"} />
            </Section>

            <Section title="You in this server">
                <Field label="Joined" value={guild.joinedAt ? ts(guild.joinedAt.getTime()) : "-"} />
                <Field label="Member for" value={guild.joinedAt ? age(guild.joinedAt.getTime()) : "-"} />
                <Field label="Nickname" value={myMember?.nick || "-"} />
                <Field label="Roles" value={fmt(myMember?.roles.length ?? 0)} />
                <Field label="Boosting since" value={myMember?.premiumSince ? ts(new Date(myMember.premiumSince).getTime()) : "Not boosting"} />
                <Field label="You are the owner" value={guild.ownerId === me.id ? "Yes" : "No"} />
            </Section>
        </>
    );
}

function MembersTab({ guild }: { guild: Guild; }) {
    const m = useMemo(() => collectMembers(guild, settings.store.scanMembers), [guild.id]);
    return (
        <>
            <Section title="Members">
                <Field label="Total members" value={fmt(m.total)} />
                <Field label="Online" value={`${fmt(m.online)} (${pct(m.online, m.total)})`} />
                <Field label="Offline" value={fmt(m.total - m.online)} />
                <Field label="Capacity used" value={pct(m.total, guild.maxMembers)} />
            </Section>
            {m.scanned
                ? (
                    <Section title={`Loaded members (${fmt(m.cached)} of ${fmt(m.total)} cached)`}>
                        <Field label="Humans" value={`${fmt(m.humans)} (${pct(m.humans, m.cached)})`} />
                        <Field label="Bots" value={`${fmt(m.bots)} (${pct(m.bots, m.cached)})`} />
                        <Field label="Boosters" value={fmt(m.boosters)} />
                        <Field label="Timed out" value={fmt(m.timedOut)} />
                    </Section>
                )
                : <p className={cl("note")}>Member scan is disabled in the plugin settings.</p>
            }
            <p className={cl("note")}>Discord only loads part of the member list in big servers, so cached numbers are a sample, not the full count.</p>
        </>
    );
}

function ChannelsTab({ guild }: { guild: Guild; }) {
    const c = useMemo(() => collectChannels(guild), [guild.id]);
    return (
        <>
            <Section title="Channels">
                <Field label="Total (no categories)" value={fmt(c.nonCategory)} />
                {Object.entries(c.byType).sort((a, b) => b[1] - a[1]).map(([name, count]) =>
                    <Field key={name} label={name} value={fmt(count)} />
                )}
            </Section>
            <Section title="Details">
                <Field label="Hidden from @everyone" value={fmt(c.privateCount)} />
                <Field label="Age-restricted" value={fmt(c.nsfw)} />
                <Field label="With slowmode" value={fmt(c.slowmode)} />
                <Field label="Channel limit used" value={`${fmt(c.total)} / 500 (${pct(c.total, 500)})`} />
            </Section>
            <p className={cl("note")}>Only channels you can see are counted.</p>
        </>
    );
}

function RolesTab({ guild }: { guild: Guild; }) {
    const r = useMemo(() => collectRoles(guild), [guild.id]);
    return (
        <>
            <Section title="Roles">
                <Field label="Total (no @everyone)" value={`${fmt(r.total)} / 250`} />
                <Field label="Shown separately" value={fmt(r.hoisted)} />
                <Field label="Mentionable" value={fmt(r.mentionable)} />
                <Field label="Colored" value={fmt(r.colored)} />
                <Field label="With icon" value={fmt(r.withIcon)} />
                <Field label="Bot roles" value={fmt(r.bot)} />
                <Field label="Other integrations" value={fmt(r.integration)} />
                <Field label="Booster role" value={r.booster ? <RoleChip role={r.booster} /> : "-"} />
            </Section>
            <Section title="Permissions">
                <Field label="Administrator roles" value={fmt(r.admin.length)} warn={r.admin.length > 5} />
                <Field label="Moderation roles" value={fmt(r.moderation)} />
                <Field label="@everyone can ping everyone" value={r.everyoneCanMentionEveryone ? "Yes" : "No"} warn={r.everyoneCanMentionEveryone} />
                <Field label="@everyone is admin" value={r.everyoneIsAdmin ? "YES" : "No"} warn={r.everyoneIsAdmin} />
            </Section>
            {r.admin.length > 0 && (
                <section className={cl("section")}>
                    <h3 className={cl("section-title")}>Administrator roles</h3>
                    <div className={cl("chips")}>
                        {r.admin.map(role => <RoleChip key={role.id} role={role} />)}
                    </div>
                </section>
            )}
        </>
    );
}

function AssetsTab({ guild }: { guild: Guild; }) {
    const a = useMemo(() => collectAssets(guild), [guild.id]);
    return (
        <>
            <section className={cl("section")}>
                <h3 className={cl("section-title")}>Slots (level {a.tier})</h3>
                <Meter label="Static emojis" used={a.static} max={a.emojiLimit} />
                <Meter label="Animated emojis" used={a.animated} max={a.emojiLimit} />
                <Meter label="Stickers" used={a.stickers} max={a.stickerLimit} />
            </section>
            <Section title="Details">
                <Field label="Total emojis" value={fmt(a.static + a.animated)} />
                <Field label="Unavailable (lost boosts)" value={fmt(a.unavailable)} warn={a.unavailable > 0} />
                <Field label="Soundboard slots" value={fmt(a.soundLimit)} />
            </Section>
        </>
    );
}

function FeaturesTab({ guild }: { guild: Guild; }) {
    const raw = settings.store.showRawFeatures;
    const features = Array.from(guild.features).sort();
    return (
        <section className={cl("section")}>
            <h3 className={cl("section-title")}>{features.length} features</h3>
            {features.length
                ? <div className={cl("chips")}>{features.map(f => <span key={f} className={cl("chip")} title={f}>{raw ? f : prettyFeature(f)}</span>)}</div>
                : <p className={cl("note")}>This server has no special features.</p>}
        </section>
    );
}

// ───────────────────────── copy summary ─────────────────────────

function buildSummary(guild: Guild) {
    const created = SnowflakeUtils.extractTimestamp(guild.id);
    const m = collectMembers(guild, false);
    const c = collectChannels(guild);
    const r = collectRoles(guild);
    const a = collectAssets(guild);

    return [
        `**${guild.name}** (${guild.id})`,
        `Created: <t:${Math.floor(created / 1000)}:D> · Owner: <@${guild.ownerId}>`,
        `Members: ${fmt(m.total)} (${fmt(m.online)} online)`,
        `Boosts: ${fmt(guild.premiumSubscriberCount ?? 0)} · Level ${a.tier}`,
        `Channels: ${fmt(c.nonCategory)} · Roles: ${fmt(r.total)}`,
        `Emojis: ${fmt(a.static + a.animated)} · Stickers: ${fmt(a.stickers)}`,
        `Verification: ${VERIFICATION[guild.verificationLevel] ?? "?"}`,
        guild.vanityURLCode ? `Invite: discord.gg/${guild.vanityURLCode}` : null
    ].filter(Boolean).join("\n");
}

// ───────────────────────── modal ─────────────────────────

function InsightsModal({ guild, modalProps }: { guild: Guild; modalProps: RenderModalProps; }) {
    const [tab, setTab] = useState(Tab.Overview);

    const tabs: [Tab, string][] = [
        [Tab.Overview, "Overview"],
        [Tab.Members, "Members"],
        [Tab.Channels, "Channels"],
        [Tab.Roles, "Roles"],
        [Tab.Assets, "Emojis & Stickers"],
        [Tab.Features, "Features"]
    ];

    return (
        <Modal
            {...modalProps}
            size="lg"
            title={guild.name}
            subtitle={guild.description || undefined}
            actions={[
                { text: "Copy summary", variant: "secondary", onClick: () => copyWithToast(buildSummary(guild), "Summary copied!") },
                { text: "Copy ID", variant: "secondary", onClick: () => copyWithToast(guild.id, "Server ID copied!") },
                { text: "Close", variant: "primary", onClick: modalProps.onClose }
            ]}
        >
            <TabBar type="top" look="brand" className={cl("tabs")} selectedItem={tab} onItemSelect={setTab}>
                {tabs.map(([id, label]) => (
                    <TabBar.Item key={id} id={id} className={cl("tab", { selected: tab === id })}>{label}</TabBar.Item>
                ))}
            </TabBar>

            <div className={cl("content")}>
                {tab === Tab.Overview && <OverviewTab guild={guild} />}
                {tab === Tab.Members && <MembersTab guild={guild} />}
                {tab === Tab.Channels && <ChannelsTab guild={guild} />}
                {tab === Tab.Roles && <RolesTab guild={guild} />}
                {tab === Tab.Assets && <AssetsTab guild={guild} />}
                {tab === Tab.Features && <FeaturesTab guild={guild} />}
            </div>
        </Modal>
    );
}
