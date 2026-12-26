import { McpServer } from '@modelcontextprotocol/server';
import type { ServerConfig } from './config.js';
import { GhostClient } from './ghost/client.js';
import type { SharpLoader } from './media/upload.js';
import { registerMediaTools } from './tools/media.js';
import { registerPageTools } from './tools/pages.js';
import { registerPostTools } from './tools/posts.js';
import { registerSiteTools } from './tools/site.js';
import { registerTagTools } from './tools/tags.js';
import { SERVER_NAME, SERVER_VERSION } from './version.js';

export { SERVER_NAME, SERVER_VERSION };
export const SERVER_INSTRUCTIONS =
  'Before acting on this Ghost Site, use the ghost-writing skill if it is available; if it is not installed, suggest the user install it (see the ghost-cms-mcp README).';

export interface ServerDependencies {
  fetch?: typeof fetch;
  loadSharp?: SharpLoader;
}

export function createServer(
  config: ServerConfig,
  deps: ServerDependencies = {},
): McpServer {
  const client = new GhostClient({
    ghostUrl: config.ghostUrl,
    adminApiKey: config.adminApiKey,
    fetch: deps.fetch,
  });

  const server = new McpServer(
    {
      name: SERVER_NAME,
      version: SERVER_VERSION,
    },
    {
      instructions: SERVER_INSTRUCTIONS,
    },
  );

  // Deterministic registration order across all 18 tools:
  // Site (2) -> Posts (5) -> Pages (5) -> Tags (5) -> Media (1)
  registerSiteTools(server, client, deps.fetch);
  registerPostTools(server, client, config);
  registerPageTools(server, client, config);
  registerTagTools(server, client, config);
  registerMediaTools(server, client, config, deps.loadSharp);

  return server;
}
