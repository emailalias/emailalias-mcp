# @emailalias/mcp

MCP server for the [EmailAlias.io](https://emailalias.io) REST API. Lets you create, manage, and monitor email aliases from **Claude Desktop**, **Cursor**, **Zed**, **Cline**, and any other MCP-compatible AI assistant — in natural language.

> "Create a new alias for Substack, label it 'newsletter'"
> "Disable the amazon alias, I'm getting spam"
> "Show me aliases flagged for suspicious senders this week"

API access is a **Premium** feature. Generate an API key from **Settings → API Keys** in the dashboard.

## Install

### Claude Desktop

Edit your config file:

- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`
- **Linux:** `~/.config/Claude/claude_desktop_config.json`

Add the `emailalias` entry under `mcpServers`:

```json
{
  "mcpServers": {
    "emailalias": {
      "command": "npx",
      "args": ["-y", "@emailalias/mcp"],
      "env": {
        "EMAILALIAS_API_KEY": "ea_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
      }
    }
  }
}
```

Restart Claude Desktop. You should see a 🔌 plug icon confirming the server is connected.

### Cursor, Zed, Cline, and other MCP clients

Every MCP-compatible client accepts the same shape. Consult your client's docs for the exact config path, then use:

```
command: npx
args: -y @emailalias/mcp
env: EMAILALIAS_API_KEY=ea_live_...
```

### Global install (optional)

If you don't want `npx` to download the package on each launch:

```bash
npm install -g @emailalias/mcp
```

Then change `command` to `emailalias-mcp` and drop the `-y @emailalias/mcp` args.

## Configuration

| Env var | Required | Default | Notes |
|---|---|---|---|
| `EMAILALIAS_API_KEY` | ✅ | — | Premium-only. Starts with `ea_live_`. |
| `EMAILALIAS_BASE_URL` | ❌ | `https://emailalias.io` | Override for staging/self-host. |

## Available tools

| Tool | What it does |
|---|---|
| `list_aliases` | All aliases with forwarded/blocked counts |
| `create_alias` | Create a random / custom / tagged alias |
| `update_alias` | Toggle active, rename label |
| `update_alias_display_name` | Change the sender display name (Premium, 24h cooldown) |
| `delete_alias` | Delete an alias (restorable for 30 days) |
| `list_available_domains` | System + custom domains available |
| `list_domains` | Custom domains with verification + catch-all detail |
| `add_domain` | Register a custom domain (returns required DNS records) |
| `verify_domain` | Re-check DNS and mark the domain verified |
| `delete_domain` | Remove a custom domain (also deletes its aliases) |
| `set_catch_all` | Enable/disable catch-all on a custom domain (Premium) |
| `disable_catch_all_aliases` | Bulk-disable aliases catch-all auto-created |
| `list_destinations` | Primary + verified forwarding inboxes |
| `add_destination` | Register a new forwarding destination (triggers verify email) |
| `delete_destination` | Remove a destination (blocks if aliases still use it) |
| `resend_destination_verification` | Resend the verify email to a pending destination |
| `send_email` | Reply from an alias (your own domain, or email91.com when replies are on) to someone who emailed it (Premium) |
| `get_dashboard_stats` | Account-wide counters |
| `list_email_logs` | Paginated forwarding log (last 90 days) |
| `list_exposure_events` | Suspicious-sender alerts |
| `list_deleted_aliases` | Recently deleted aliases you can still restore |
| `restore_alias` | Restore a recently deleted alias |
| `list_alias_contacts` | Who an alias can send to |
| `list_domain_prefixes` | Prefix rules on a custom domain |
| `add_domain_prefix` | Add a prefix rule (Premium) |
| `delete_domain_prefix` | Delete a prefix rule |
| `list_sender_filters` | Allow list and block list |
| `add_sender_filter` | Allow or block a sender address or domain (Premium) |
| `remove_sender_filter` | Remove an allow or block entry |
| `list_rules` | Mail rules (webhook secrets are not shown) |
| `create_rule` | Create a mail rule (Premium) |
| `set_rule_active` | Switch a rule on or off |
| `delete_rule` | Delete a rule |
| `test_rule_webhook` | Send a test event to a rule's webhooks |
| `get_email_log` | One log entry with reasons and removed trackers |
| `release_held_email` | Deliver an email held as spam |
| `resend_failed_email` | Resend a failed forward from its kept copy |

## Example prompts (Claude Desktop)

```
Create an alias for signing up to Substack. Label it "newsletter".
```

```
Show me all aliases that have received zero emails in 30 days.
```

```
Disable every alias labelled "shopping" and list what you disabled.
```

```
What's my exposure alert count for this month?
```

## Development

```bash
git clone https://github.com/emailalias/emailalias-mcp.git
cd emailalias-mcp
npm install
npm run build

# Test against the MCP Inspector (installs on demand)
npx @modelcontextprotocol/inspector node dist/index.js
```

`EMAILALIAS_API_KEY` must be set in your shell for manual runs.

## Security notes

- **Your API key stays on your machine.** This server runs locally (stdio transport), invokes the EmailAlias API over HTTPS, and sends the key directly. No third party sees it.
- **Don't commit `claude_desktop_config.json`** — it contains your key. Treat it like `.env`.
- **Scope matters.** Any MCP tool your LLM decides to call executes against your live account. Review what the model proposes before approving destructive actions like `delete_alias`.

## Links

- API docs: <https://emailalias.io/documentation>
- EmailAlias.io: <https://emailalias.io>
- Model Context Protocol: <https://modelcontextprotocol.io>

## License

MIT
