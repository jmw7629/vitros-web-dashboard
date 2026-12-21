import { ConvexError, v } from "convex/values";
import { action } from "./_generated/server";
import { requireCapability } from "./authGuard";
import { getSupabaseConfig } from "./supabaseGateway";

const component = v.object({
  partNumber: v.string(),
  description: v.string(),
  qtyRequired: v.number(),
  module: v.optional(v.string()),
  sourceLine: v.optional(v.string()),
});

const SAFE_ERRORS = ["Kit revision conflict", "Kit not found", "Kit idempotency conflict", "Invalid kit update"];

/** Replace a kit's component list. Audited in Supabase (before/after), idempotent by correlationId. */
export const replaceComponents = action({
  args: {
    kitId: v.string(),
    expectedRevision: v.string(),
    components: v.array(component),
    revision: v.string(),
    reason: v.string(),
    correlationId: v.string(),
  },
  returns: v.object({ duplicate: v.boolean(), kitId: v.string(), revision: v.string() }),
  handler: async (ctx, args) => {
    const actor = await requireCapability(ctx, "inventory.admin");
    if (!args.kitId.trim() || !args.revision.trim() || args.revision.trim() === args.expectedRevision.trim() || args.revision.length > 40 || !args.reason.trim() || args.reason.length > 500
      || !/^[A-Za-z0-9:._-]{1,180}$/.test(args.correlationId) || args.components.length < 1 || args.components.length > 500) {
      throw new ConvexError("Invalid kit update");
    }
    const components = args.components.map(c => {
      const partNumber = c.partNumber.trim().toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9._/-]{0,59}$/.test(partNumber) || !Number.isSafeInteger(c.qtyRequired) || c.qtyRequired <= 0
        || c.description.length > 200 || (c.module?.length ?? 0) > 80 || (c.sourceLine?.length ?? 0) > 120) {
        throw new ConvexError("Invalid kit update");
      }
      return { partNumber, description: c.description.trim(), qtyRequired: c.qtyRequired, ...(c.module ? { module: c.module.trim() } : {}), ...(c.sourceLine ? { sourceLine: c.sourceLine.trim() } : {}) };
    });
    const { url, serviceKey } = getSupabaseConfig();
    const response = await fetch(`${url}/rest/v1/rpc/replace_kit_components`, {
      method: "POST",
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_kit_id: args.kitId, p_expected_revision: args.expectedRevision, p_components: components, p_revision: args.revision.trim(), p_reason: args.reason.trim(), p_actor: String(actor), p_correlation_id: args.correlationId }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      const raw = await response.text();
      const match = SAFE_ERRORS.find(s => raw.includes(s));
      throw new ConvexError(match ? `${match}. Reload kits and try again.` : `Kit update failed (${response.status})`);
    }
    const result = await response.json() as { duplicate?: unknown; kitId?: unknown; revision?: unknown };
    return { duplicate: result.duplicate === true, kitId: String(result.kitId ?? args.kitId), revision: String(result.revision ?? args.revision) };
  },
});
