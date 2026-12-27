/**
 * MCP tool registrations for the EmailAlias.io API.
 *
 * Each tool is a thin wrapper over the `emailalias` Node client. LLM-facing
 * descriptions are short and action-oriented — the LLM decides when to invoke
 * based on these, so precision matters more than prose.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Client } from "emailalias";
import { z } from "zod";

type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
};

function ok(value: unknown): ToolResult {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: "text", text }] };
}

function err(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

async function safeCall<T>(fn: () => Promise<T>): Promise<ToolResult> {
  try {
    const result = await fn();
    return ok(result ?? "OK");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return err(`EmailAlias API error: ${msg}`);
  }
}

export function registerTools(server: McpServer, client: Client) {
  // ── Aliases ────────────────────────────────────────────────────────────────
  server.tool(
    "list_aliases",
    "List all email aliases on the authenticated EmailAlias account. Returns id, alias_email, destination_email, active, label, emails_forwarded, emails_blocked.",
    {},
    async () => safeCall(() => client.listAliases()),
  );

  server.tool(
    "create_alias",
    "Create a new email alias. 'random' generates a short code; 'custom' uses custom_code; 'tagged' prepends a random code to a user-provided tag. destination_email must be the user's primary email OR a verified forwarding destination. display_name is Premium-only and shown as the sender on outbound mail.",
    {
      alias_type: z.enum(["random", "custom", "tagged"]).default("random"),
      label: z.string().optional().describe("Human-friendly label, e.g. 'Shopping'"),
      domain: z.string().optional().describe("Alias domain (defaults to the account's default)"),
      destination_email: z.string().email().optional(),
      custom_code: z.string().optional().describe("Required when alias_type='custom'"),
      tag: z.string().optional().describe("Required when alias_type='tagged'"),
      display_name: z.string().max(32).optional().describe("Premium-only sender label shown on outbound mail (e.g. 'Sam Carter'). Set on creation activates immediately."),
    },
    async (args) => safeCall(() => client.createAlias(args)),
  );

  server.tool(
    "update_alias",
    "Update an alias: toggle active (enable/disable) or rename its label. To change the sender display name, use update_alias_display_name (separate 24h-cooldown endpoint).",
    {
      alias_id: z.string().uuid(),
      active: z.boolean().optional(),
      label: z.string().optional(),
    },
    async ({ alias_id, ...patch }) => safeCall(() => client.updateAlias(alias_id, patch)),
  );

  server.tool(
    "update_alias_display_name",
    "Schedule a display-name change on an alias (Premium-only). Edits do NOT take effect immediately — the new value lands in display_name_pending and promotes 24h after the most recent edit. Editing again resets the clock. Capped at 3 edits per rolling 24h per alias. Pass display_name=null (or empty string) to clear; clearing follows the same cooldown. Brand-impersonation patterns (PayPal, Apple, banks, etc.) are rejected with 400.",
    {
      alias_id: z.string().uuid(),
      display_name: z.string().max(32).nullable().describe("New display name, or null to clear. Max 32 characters."),
    },
    async ({ alias_id, display_name }) =>
      safeCall(() => client.updateAliasDisplayName(alias_id, display_name)),
  );

  server.tool(
    "delete_alias",
    "Delete an alias. It moves to Recently deleted for 30 days, where restore_alias can bring it back with the same address; its email history is deleted immediately. Prefer update_alias with active=false if the user only wants to pause it.",
    { alias_id: z.string().uuid() },
    async ({ alias_id }) => safeCall(() => client.deleteAlias(alias_id).then(() => "deleted")),
  );

  server.tool(
    "list_available_domains",
    "List domains the user can create aliases on (system domains + their verified custom domains).",
    {},
    async () => safeCall(() => client.listAvailableDomains()),
  );

  // ── Custom domains ─────────────────────────────────────────────────────────
  server.tool(
    "list_domains",
    "List the user's custom domains with full detail: id, domain_name, verified, the SPF/DKIM/DMARC/MX/mail-from check flags, catch_all + catch_all_destination, alias_count, and auto_created_alias_count. Use this to get a domain's id before setting catch-all or disabling its auto-created aliases.",
    {},
    async () => safeCall(() => client.listDomains()),
  );

  server.tool(
    "add_domain",
    "Register a custom domain on the account. Returns the domain record including required_dns_records — the TXT/MX/SPF/DKIM/DMARC records the user must publish at their registrar before the domain can be verified. Does NOT verify it; call verify_domain after the DNS records propagate.",
    { domain_name: z.string().describe("The domain to add, e.g. 'example.com'.") },
    async ({ domain_name }) => safeCall(() => client.addDomain(domain_name)),
  );

  server.tool(
    "verify_domain",
    "Re-check a custom domain's DNS and mark it verified once the ownership TXT, MX, DKIM and DMARC records pass (SPF is reported but not required). Returns the updated verification flags. Run after adding the DNS records from add_domain (records can take minutes to hours to propagate).",
    { domain_id: z.string().uuid() },
    async ({ domain_id }) => safeCall(() => client.verifyDomain(domain_id)),
  );

  server.tool(
    "delete_domain",
    "Permanently remove a custom domain. This also deletes every alias on that domain and cannot be undone. Prefer disabling individual aliases if the user might want them back.",
    { domain_id: z.string().uuid() },
    async ({ domain_id }) => safeCall(() => client.deleteDomain(domain_id).then(() => "deleted")),
  );

  server.tool(
    "set_catch_all",
    "Enable or disable catch-all on a verified custom domain (Premium-only). With catch-all on, any address at the domain auto-creates an alias on its first inbound email — handy for giving out addresses on the fly. When enabling, destination must be the user's primary email or a verified forwarding destination (defaults to the primary email if omitted); that inbox receives every auto-created alias. Disabling clears the destination but leaves already-created aliases forwarding — use disable_catch_all_aliases to turn those off.",
    {
      domain_id: z.string().uuid(),
      catch_all: z.boolean(),
      destination: z.string().email().optional().describe("Required-ish when enabling: the inbox to forward catch-all mail to. Defaults to the account's primary email."),
    },
    async ({ domain_id, catch_all, destination }) =>
      safeCall(() => client.setCatchAll(domain_id, catch_all, destination)),
  );

  server.tool(
    "disable_catch_all_aliases",
    "Bulk-disable every active alias that catch-all auto-created on a domain. Sets them inactive (forwarding stops) without deleting them, and leaves hand-created aliases and the catch-all setting itself untouched. Idempotent — returns { disabled: <count> }. Use after turning catch-all off, or to stop a flood of auto-created aliases.",
    { domain_id: z.string().uuid() },
    async ({ domain_id }) => safeCall(() => client.disableCatchAllAliases(domain_id)),
  );

  // ── Forwarding destinations ───────────────────────────────────────────────
  server.tool(
    "list_destinations",
    "List the user's forwarding destinations (primary email plus verified extras). is_primary=true marks the account email.",
    {},
    async () => safeCall(() => client.listDestinations()),
  );

  server.tool(
    "add_destination",
    "Add a new forwarding destination. Triggers a verification email to that address; the destination is unusable until the recipient clicks the link. Premium feature.",
    { email: z.string().email() },
    async ({ email }) => safeCall(() => client.addDestination(email)),
  );

  server.tool(
    "delete_destination",
    "Remove a forwarding destination. Fails with 409 if any alias still forwards to it — reassign those aliases first.",
    { destination_id: z.string().uuid() },
    async ({ destination_id }) =>
      safeCall(() => client.deleteDestination(destination_id).then(() => "removed")),
  );

  server.tool(
    "resend_destination_verification",
    "Send a fresh verification email to a pending (unverified) forwarding destination. Use when the original link expired or was lost.",
    { destination_id: z.string().uuid() },
    async ({ destination_id }) =>
      safeCall(() => client.resendDestinationVerification(destination_id)),
  );

  // ── Send email ────────────────────────────────────────────────────────────
  server.tool(
    "send_email",
    "Send an email from one of the user's aliases (Premium). The recipient sees only the alias address and must be someone who has already emailed that alias (use list_alias_contacts to find valid recipients). From an alias on the user's own custom domain: needs Premium paid for at least 3 days. From an alias on the shared domain (email91.com): replies must be turned on for the account (automatic for new Premium accounts), Premium for at least 24 hours, an alias the user created at least 24 hours ago, the contact's last email within 30 days, and at most 10 replies a day. New accounts are limited to 10 emails a day at first.",
    {
      alias_id: z.string().uuid(),
      to_email: z.string().email(),
      subject: z.string(),
      body: z.string(),
      html_body: z.string().optional(),
    },
    async (args) => safeCall(() => client.sendEmail(args)),
  );

  // ── Analytics ─────────────────────────────────────────────────────────────
  server.tool(
    "get_dashboard_stats",
    "Account-wide counters: total aliases, active aliases, emails forwarded, emails blocked, exposure alerts.",
    {},
    async () => safeCall(() => client.getDashboardStats()),
  );

  server.tool(
    "list_email_logs",
    "Paginated email-forwarding log covering the last 90 days. Each item has sender, subject, direction, status, block_reason.",
    {
      page: z.number().int().positive().default(1),
      per_page: z.number().int().min(1).max(100).default(25),
    },
    async ({ page, per_page }) => safeCall(() => client.listLogs(page, per_page)),
  );

  server.tool(
    "list_exposure_events",
    "Suspicious-sender alerts scored against the user's aliases. Use this to identify risky senders and decide which aliases to disable.",
    {
      page: z.number().int().positive().default(1),
      per_page: z.number().int().min(1).max(100).default(25),
    },
    async ({ page, per_page }) => safeCall(() => client.listExposureEvents(page, per_page)),
  );

  // ── Recently deleted aliases and contacts ─────────────────────────────────
  server.tool(
    "list_deleted_aliases",
    "List recently deleted aliases that can still be restored, with deleted_at and expires_at (30 days after deletion).",
    {},
    async () => safeCall(() => client.listDeletedAliases()),
  );

  server.tool(
    "restore_alias",
    "Restore a recently deleted alias with its original address and settings. Use the id from list_deleted_aliases (not the old alias id).",
    { deleted_id: z.string().uuid() },
    async ({ deleted_id }) => safeCall(() => client.restoreAlias(deleted_id)),
  );

  server.tool(
    "list_alias_contacts",
    "List the addresses an alias can send to: people whose mail to that alias was forwarded, most recent first. Use before send_email.",
    {
      alias_id: z.string().uuid(),
      q: z.string().optional().describe("Filter by part of the address"),
      limit: z.number().int().min(1).max(50).default(20),
    },
    async ({ alias_id, q, limit }) => safeCall(() => client.listAliasContacts(alias_id, { q, limit })),
  );

  // ── Prefix rules (Premium) ────────────────────────────────────────────────
  server.tool(
    "list_domain_prefixes",
    "List prefix rules on a custom domain. A prefix rule like 'shop' makes mail to shop/anything@domain create an alias automatically on its first email.",
    { domain_id: z.string().uuid() },
    async ({ domain_id }) => safeCall(() => client.listDomainPrefixes(domain_id)),
  );

  server.tool(
    "add_domain_prefix",
    "Add a prefix rule to a verified custom domain (Premium). Mail to prefix/anything@domain (or prefix+anything@) creates an alias on its first email, forwarding to destination_email (the account email or a verified destination; defaults to the account email).",
    {
      domain_id: z.string().uuid(),
      prefix: z.string().min(1).max(32).describe("1-32 letters, numbers, dots, dashes or underscores"),
      destination_email: z.string().email().optional(),
    },
    async ({ domain_id, prefix, destination_email }) =>
      safeCall(() => client.addDomainPrefix(domain_id, { prefix, destination_email })),
  );

  server.tool(
    "delete_domain_prefix",
    "Delete a prefix rule. Aliases it already created keep working.",
    { domain_id: z.string().uuid(), prefix_id: z.string().uuid() },
    async ({ domain_id, prefix_id }) =>
      safeCall(() => client.deleteDomainPrefix(domain_id, prefix_id).then(() => "deleted")),
  );

  // ── Sender filters (Premium) ──────────────────────────────────────────────
  server.tool(
    "list_sender_filters",
    "List the user's allow list and block list of sender addresses and domains.",
    {},
    async () => safeCall(() => client.listSenderFilters()),
  );

  server.tool(
    "add_sender_filter",
    "Always allow or always block a sender email address or domain (Premium). Allowed senders skip the spam filter on every alias. A block applies to every alias, or to one alias when alias_id is given (allow entries can't be per alias).",
    {
      pattern: z.string().min(3).describe("An email address or a domain, e.g. 'spam@shop.com' or 'shop.com'"),
      list_type: z.enum(["allow", "block"]),
      alias_id: z.string().uuid().optional().describe("Block on this alias only"),
    },
    async (args) => safeCall(() => client.addSenderFilter(args)),
  );

  server.tool(
    "remove_sender_filter",
    "Remove an entry from the allow list or block list. Use the id from list_sender_filters.",
    { filter_id: z.string().uuid() },
    async ({ filter_id }) => safeCall(() => client.deleteSenderFilter(filter_id).then(() => "removed")),
  );

  // ── Mail rules (Premium) ──────────────────────────────────────────────────
  // Webhook signing secrets are left out of tool results: they belong in the
  // user's webhook receiver, not in a chat transcript.
  const hideSecret = <T extends { webhook_secret?: string }>(rule: T) => {
    const { webhook_secret: _secret, ...rest } = rule;
    return rest;
  };

  server.tool(
    "list_rules",
    "List the user's mail rules in the order they run, with their conditions, actions, how often each applied and the last webhook result.",
    {},
    async () => safeCall(async () => (await client.listRules()).map(hideSecret)),
  );

  server.tool(
    "create_rule",
    "Create a mail rule (Premium, up to 20). Conditions match sender, subject or alias with contains/equals/starts_with/ends_with (case-insensitive). Actions: block (drop the email), forward_to (deliver to the account email or a verified destination instead), subject_prefix (add up to 40 characters to the subject), webhook (POST a signed summary to an https URL; the signing secret is shown in the dashboard). Rules run top to bottom; the first block/forward_to/subject_prefix wins.",
    {
      name: z.string().min(1).max(100),
      match_mode: z.enum(["all", "any"]).default("all"),
      conditions: z
        .array(
          z.object({
            field: z.enum(["sender", "subject", "alias"]),
            op: z.enum(["contains", "equals", "starts_with", "ends_with"]),
            value: z.string().max(200),
          }),
        )
        .min(1)
        .max(5),
      actions: z
        .array(
          z.object({
            type: z.enum(["block", "forward_to", "subject_prefix", "webhook"]),
            value: z.string().max(500).default(""),
          }),
        )
        .min(1)
        .max(4),
    },
    async (args) => safeCall(async () => hideSecret(await client.createRule(args))),
  );

  server.tool(
    "set_rule_active",
    "Switch a mail rule on or off without deleting it.",
    { rule_id: z.string().uuid(), active: z.boolean() },
    async ({ rule_id, active }) => safeCall(async () => hideSecret(await client.updateRule(rule_id, { active }))),
  );

  server.tool(
    "delete_rule",
    "Delete a mail rule. This can't be undone; prefer set_rule_active with active=false if the user might want it back.",
    { rule_id: z.string().uuid() },
    async ({ rule_id }) => safeCall(() => client.deleteRule(rule_id).then(() => "deleted")),
  );

  server.tool(
    "test_rule_webhook",
    "Send a test event to each webhook URL on a rule and report each result (e.g. '200 OK').",
    { rule_id: z.string().uuid() },
    async ({ rule_id }) => safeCall(() => client.testRuleWebhook(rule_id)),
  );

  // ── Log actions ───────────────────────────────────────────────────────────
  server.tool(
    "get_email_log",
    "Get one email log entry with its block or failure reason, when a held copy expires, and the trackers removed. Use the id from list_email_logs.",
    { log_id: z.string().uuid() },
    async ({ log_id }) => safeCall(() => client.getLog(log_id)),
  );

  server.tool(
    "release_held_email",
    "Deliver an email that was blocked as spam and is still held (up to 15 days). Only the spam checks are skipped. Confirm with the user first: the email was flagged as spam.",
    { log_id: z.string().uuid() },
    async ({ log_id }) => safeCall(() => client.releaseHeldEmail(log_id)),
  );

  server.tool(
    "resend_failed_email",
    "Resend a forward that bounced or failed to the user's current inbox, from the copy kept when 'Keep a copy' is on (Premium, 3 days).",
    { log_id: z.string().uuid() },
    async ({ log_id }) => safeCall(() => client.resendFailedEmail(log_id)),
  );
}
