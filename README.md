# ServerInsights

A [Vencord](https://vencord.dev) plugin that shows a detailed view of any Discord server. It goes well beyond the built-in ServerInfo plugin.

Right-click a server icon (or open the server name dropdown) and pick **Server Insights**.

🇧🇷 [Leia em português](#português)

## Features

| Tab | What it shows |
|---|---|
| **Overview** | ID, owner, creation date and server age, vanity URL, locale, member and video limits. Boost level, boosts left to the next level, upload limit and voice bitrate. Security settings (verification, media filter, 2FA, NSFW level, AutoMod), with weak settings highlighted. Special channels and your own data (join date, nickname, roles, boosting). |
| **Members** | Total, online and offline counts, member cap usage, humans vs bots, boosters, timed-out members |
| **Channels** | Counts by type, channels hidden from @everyone, age-restricted channels, slowmode, use of the 500 channel limit |
| **Roles** | Count out of 250, bot and integration roles, booster role, admin and moderation roles, dangerous @everyone permissions |
| **Emojis & Stickers** | Bars showing used slots, emojis lost after boosts ran out, soundboard slots |
| **Features** | Every feature flag the server has |

The **Copy summary** button copies a Markdown summary you can paste in any chat. **Copy ID** copies the server ID.

### Settings

- **scanMembers**: count bots and humans among the members Discord has loaded.
- **showRawFeatures**: show raw flag names such as `ANIMATED_ICON` instead of friendly names.

> In big servers Discord only loads part of the member list, so the bot/human numbers are a sample.

## Installation

This is a third-party plugin, so Vencord has to be built from source ([official guide](https://docs.vencord.dev/installing/custom-plugins/)).

1. Install [Git](https://git-scm.com), [Node.js](https://nodejs.org) and pnpm (`npm i -g pnpm`).
2. Clone and set up Vencord:
   ```sh
   git clone https://github.com/Vendicated/Vencord
   cd Vencord
   pnpm install
   ```
3. Create the folder `Vencord/src/userplugins/` and put this repository's files in `Vencord/src/userplugins/serverInsights/`.
4. Build and inject:
   ```sh
   pnpm build
   pnpm inject
   ```
5. Restart Discord, then turn on **ServerInsights** under Settings → Vencord → Plugins.

To update, replace the files and run `pnpm build` again, then press Ctrl+R in Discord.

---

## Português

Plugin para o [Vencord](https://vencord.dev) que mostra informações detalhadas de qualquer servidor do Discord, muito além do plugin ServerInfo que já vem no Vencord.

Clique com o botão direito no ícone de um servidor (ou abra o menu com o nome do servidor) e escolha **Server Insights**.

**Abas:** Visão geral (Overview), Membros (Members), Canais (Channels), Cargos (Roles), Emojis e figurinhas (Emojis & Stickers) e Recursos (Features). Há também botões para copiar um resumo do servidor ou o ID.

### Instalação

Plugins de terceiros exigem o Vencord compilado a partir do código-fonte ([guia oficial](https://docs.vencord.dev/installing/custom-plugins/)).

1. Instale o [Git](https://git-scm.com), o [Node.js](https://nodejs.org) e o pnpm (`npm i -g pnpm`).
2. Baixe e prepare o Vencord:
   ```sh
   git clone https://github.com/Vendicated/Vencord
   cd Vencord
   pnpm install
   ```
3. Crie a pasta `Vencord/src/userplugins/` e coloque os arquivos deste repositório em `Vencord/src/userplugins/serverInsights/`.
4. Compile e instale no Discord:
   ```sh
   pnpm build
   pnpm inject
   ```
5. Reinicie o Discord e ative **ServerInsights** em Configurações → Vencord → Plugins.

---

Made by **lucas.vmm** with help from Claude Code. Licensed under [GPL-3.0](LICENSE).
