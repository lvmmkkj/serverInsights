/*
 * ServerInsights, a Vencord plugin
 * Copyright (c) 2026 lucas.vmm
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import definePlugin from "@utils/types";
import { Guild } from "@vencord/discord-types";
import { Menu } from "@webpack/common";

import { openInsightsModal } from "./InsightsModal";
import { settings } from "./settings";

// ✏️ Put your own name and Discord user ID here (Settings > Advanced > Developer Mode, then right click yourself > Copy User ID).
export const AUTHOR = { name: "lucas.vmm", id: 418195992605884427n };

const patch: NavContextMenuPatchCallback = (children, { guild }: { guild?: Guild; }) => {
    if (!guild) return;

    const item = (
        <Menu.MenuItem
            id="vc-server-insights"
            label="Server Insights"
            action={() => openInsightsModal(guild)}
        />
    );

    const group = findGroupChildrenByChildId("privacy", children);
    if (group) group.push(item);
    else children.push(item);
};

export default definePlugin({
    name: "ServerInsights",
    description: "Detailed server info: members, channels, roles, emoji/sticker slots, boost perks, security settings, features and more.",
    tags: ["Servers", "Utility"],
    authors: [AUTHOR],
    searchTerms: ["guild", "info", "server info", "stats", "statistics"],
    settings,

    contextMenus: {
        "guild-context": patch,
        "guild-header-popout": patch
    }
});
