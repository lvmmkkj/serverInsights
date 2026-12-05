/*
 * ServerInsights, a Vencord plugin
 * Copyright (c) 2026 lucas.vmm
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

export const settings = definePluginSettings({
    scanMembers: {
        type: OptionType.BOOLEAN,
        description: "Count bots/humans from the members Discord has already loaded (cached). Can be slow in huge servers.",
        default: true
    },
    showRawFeatures: {
        type: OptionType.BOOLEAN,
        description: "Show the raw feature flag names (e.g. ANIMATED_ICON) instead of friendly names.",
        default: false
    }
});
