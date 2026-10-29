import { z } from 'zod';
import type { Tool } from './tools.js';

export const SETUP_TOPICS = [
  'studio_plugin',
  'place_scan',
  'roblox_studio_mcp',
  'shiplua_mcp',
  'shiplua_cli',
  'analytics_sdk',
  'roblox_analytics',
] as const;
export type SetupTopic = (typeof SETUP_TOPICS)[number];

/** Where Studio loads local plugins from; the installers write to the same folders. */
export const PLUGIN_FOLDERS = {
  windows: '%LOCALAPPDATA%\\Roblox\\Plugins',
  mac: '~/Documents/Roblox/Plugins',
};

/** Official Roblox docs for the MCP server built into Studio. */
export const ROBLOX_STUDIO_MCP_DOCS = 'https://create.roblox.com/docs/studio/mcp';

/** Links and commands for installing the Studio plugin from this deployment. */
export function pluginInstall(appUrl: string) {
  const download = `${appUrl}/studio/ShipLua.rbxmx`;
  return {
    download,
    windowsTroubleshooting:
      'Windows Security blocked the install? This can be a false positive. Keep Windows Security enabled. Check Protection history for the detection name, update security definitions, and retry the official download. If it is still blocked, stop and contact shipLua support with the detection name.',
    windows: `irm ${appUrl}/studio/install.ps1 -OutFile $env:TEMP\\shiplua-plugin-install.ps1\npowershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-plugin-install.ps1`,
    mac: `curl -fsSL ${appUrl}/studio/install.sh | sh`,
    folders: PLUGIN_FOLDERS,
    /** A prompt a member can give their own coding agent (Claude Code, Codex, Cursor). */
    agentPrompt: `Install the shipLua Roblox Studio plugin for me: download ${download} and save it as ShipLua.rbxmx in Roblox Studio's local Plugins folder (${PLUGIN_FOLDERS.windows} on Windows, ${PLUGIN_FOLDERS.mac} on macOS; create the folder if it is missing). Do not open the file in Studio. Then tell me to restart Roblox Studio and press Connect in the shipLua panel.`,
  };
}

/**
 * How to set up what an answer needs, with this deployment's real links: the Studio plugin, a
 * place scan, Roblox's own Studio MCP, shipLua MCP for a member's agent, the SDK and Roblox
 * analytics. Static guidance; it reads nothing about the studio beyond its address.
 */
export function setupHelpTool(appUrl: string): Tool {
  return {
    name: 'get_setup_help',
    title: 'Setup help',
    description: `Real links, download files and steps for setting things up, so you never invent a URL: the shipLua Studio plugin (download file, installers, a prompt the member's own agent can run to install it), scanning a place so shipLua can read its scripts, Roblox's official Studio MCP, connecting a member's own agent to shipLua MCP, the shipLua CLI (shiplua-mcp lets their agent work in the open Studio place with approval; shiplua update), the shipLua analytics SDK, and connecting Roblox analytics. Topics: ${SETUP_TOPICS.join(', ')}. Pass projectId for links into that game.`,
    input: z
      .object({
        topic: z.enum(SETUP_TOPICS),
        projectId: z.string().uuid().optional(),
      })
      .strict(),
    action: 'project.read',
    run: (caller, args) => {
      const { topic, projectId } = args as { topic: SetupTopic; projectId?: string };
      const app = `${appUrl}/app/${caller.ctx.org.slug}`;
      const game = projectId ? `${app}/experiences/${projectId}` : `${app}/experiences`;
      const plugin = pluginInstall(appUrl);
      const guide: Record<SetupTopic, Record<string, unknown>> = {
        studio_plugin: {
          title: 'Install the shipLua Studio plugin',
          download: plugin.download,
          commands: { windows: plugin.windows, mac: plugin.mac },
          windowsTroubleshooting: plugin.windowsTroubleshooting,
          pluginsFolder: plugin.folders,
          letYourAgentInstallIt: plugin.agentPrompt,
          steps: [
            'Download the file into the Plugins folder, or run the installer steps. Do not open the file in Studio or drag it into a place: that adds it as a model.',
            'Close every Studio window and open Studio again.',
            'Open the place, press Connect in the shipLua panel (Plugins tab), allow HTTP requests, and approve the code in the browser.',
          ],
          settings: `${app}/settings?tab=studio`,
        },
        place_scan: {
          title: 'Let shipLua read the place',
          steps: [
            'Open the right place in Studio with the shipLua plugin connected. The panel says which experience its checks go to; if it is another game, press Connect again, or turn on "Auto-connect to the game I open" in Settings › Studio.',
            'Press "Check this place" in the shipLua panel. shipLua checks the scripts with Guardian and notes what the code shows for the playbook questions (selling items, random rewards, saved progression).',
            'Without Studio: upload an exported .rbxlx or a Rojo project on the game’s Reviews page.',
          ],
          reviews: `${game}${projectId ? '/reviews' : ''}`,
          playbook: projectId ? `${game}/playbook` : null,
          studioSettings: `${app}/settings?tab=studio`,
          note: 'shipLua’s own AI cannot open Studio. It reads what a scan stored; a member’s own agent with Roblox Studio MCP can read the open place directly.',
        },
        roblox_studio_mcp: {
          title: 'Roblox’s own Studio MCP',
          docs: ROBLOX_STUDIO_MCP_DOCS,
          steps: [
            'Roblox Studio has an MCP server built in that runs locally. Follow Roblox’s guide to connect it to an AI app on the same computer (for example Claude Desktop, Claude Code or Cursor).',
            'Add shipLua MCP to the same app (topic shiplua_mcp). The agent can then read the open place with Roblox’s tools and send shipLua suggestions, such as playbook answers, which wait for a member.',
          ],
          note: 'It runs on the member’s computer, so shipLua’s own AI cannot use it.',
        },
        shiplua_mcp: {
          title: 'Connect your own agent to shipLua',
          page: `${app}/operations`,
          docs: `${appUrl}/docs/ai-tools`,
          steps: [
            'Create a personal token on the Operations page and pick your agent (Claude Code, Codex, Cursor or VS Code); copy the one command or config it shows.',
            'Ask the agent to call get_studio to check it works.',
          ],
        },
        shiplua_cli: {
          title: 'Install the shipLua CLI',
          docs: `${appUrl}/docs/ai-setup`,
          commands: {
            windowsTroubleshooting:
              'Windows Security blocked the install? This can be a false positive. Keep Windows Security enabled. Check Protection history for the detection name, update security definitions, and retry the official download. If it is still blocked, stop and contact shipLua support with the detection name.',
            windows: `irm ${appUrl}/cli/install.ps1 -OutFile $env:TEMP\\shiplua-install.ps1\npowershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-install.ps1`,
            mac: `curl -fsSL ${appUrl}/cli/install.sh | sh`,
          },
          steps: [
            'Install it (Node.js 20 or newer), then add shiplua-mcp to the AI tool, e.g. "claude mcp add shiplua-studio -- shiplua-mcp" or "codex mcp add shiplua-studio -- shiplua-mcp".',
            'In Studio: shipLua panel › Agent › Connect AI tools, and enter the code the CLI shows. Every change waits for approval in the panel unless the member picks another mode.',
            'In a Rojo or Argon project folder, "shiplua setup funnel" sets up funnel tracking in the files; "shiplua update" updates the SDK and the CLI.',
          ],
        },
        analytics_sdk: {
          title: 'Install the shipLua analytics SDK',
          docs: `${appUrl}/docs/install-sdk`,
          page: projectId ? `${game}/integration` : game,
        },
        roblox_analytics: {
          title: 'Connect Roblox analytics',
          docs: `${appUrl}/docs/connect-roblox`,
          page: projectId ? `${game}/settings` : game,
        },
      };
      return Promise.resolve({ topic, ...guide[topic] });
    },
  };
}
