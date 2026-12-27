import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireCapability } from "./authGuard";
import { resolveServerIdentity } from "./roleIdentity";
import { ZONE_KEYS } from "./workZones";

/**
 * Employee duties: the zones each person is trained on and their main duty. The Whiteboard opens
 * on the main duty; people can still choose any zone on the day.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const duty = v.object({ employeeId: v.string(), trainedZones: v.array(v.string()), mainZone: v.union(v.string(), v.null()), revision: v.number(), updatedAt: v.number() });

/** Every employee's duties, for the superuser's employee screen. */
export const list = query({
  args: {},
  returns: v.array(duty),
  handler: async (ctx) => {
    await requireCapability(ctx, "admin.users.manage");
    const rows = await ctx.db.query("employeeDuties").take(1000);
    return rows.map((r) => ({ employeeId: r.employeeId, trainedZones: r.trainedZones, mainZone: r.mainZone ?? null, revision: r.revision, updatedAt: r.updatedAt }));
  },
});

/** The signed-in engineer's own duties, or null for the superuser and for people with none set. */
export const mine = query({
  args: {},
  returns: v.union(duty, v.null()),
  handler: async (ctx) => {
    const userId = await requireCapability(ctx, "rem.read");
    const who = await resolveServerIdentity(ctx, userId);
    if (!who?.employeeId) return null;
    const r = await ctx.db.query("employeeDuties").withIndex("by_employee", (q) => q.eq("employeeId", who.employeeId!)).unique();
    return r ? { employeeId: r.employeeId, trainedZones: r.trainedZones, mainZone: r.mainZone ?? null, revision: r.revision, updatedAt: r.updatedAt } : null;
  },
});

export const set = mutation({
  args: { employeeId: v.string(), trainedZones: v.array(v.string()), mainZone: v.union(v.string(), v.null()), expectedRevision: v.number(), correlationId: v.string() },
  returns: v.object({ revision: v.number(), duplicate: v.boolean() }),
  handler: async (ctx, args) => {
    const actor = await requireCapability(ctx, "admin.users.manage");
    if (!UUID.test(args.employeeId)) throw new ConvexError({ code: "INVALID_EMPLOYEE", message: "Invalid employee." });
    const correlationId = args.correlationId.trim();
    if (!correlationId || correlationId.length > 100) throw new ConvexError({ code: "INVALID_REQUEST", message: "Invalid request." });
    const trainedZones = [...new Set(args.trainedZones)];
    if (trainedZones.some((z) => !ZONE_KEYS.has(z))) throw new ConvexError({ code: "INVALID_ZONE", message: "Unknown zone." });
    const mainZone = args.mainZone ?? undefined;
    if (mainZone !== undefined && !trainedZones.includes(mainZone)) {
      throw new ConvexError({ code: "MAIN_NOT_TRAINED", message: "The main duty must be one of the zones they are trained on." });
    }

    const prior = await ctx.db.query("employeeDutyAudit").withIndex("by_correlationId", (q) => q.eq("correlationId", correlationId)).unique();
    if (prior) {
      if (prior.actor !== actor || prior.employeeId !== args.employeeId) throw new ConvexError({ code: "INVALID_REQUEST", message: "Invalid request." });
      return { revision: prior.after.revision, duplicate: true };
    }

    const existing = await ctx.db.query("employeeDuties").withIndex("by_employee", (q) => q.eq("employeeId", args.employeeId)).unique();
    const current = existing?.revision ?? 0;
    if (args.expectedRevision !== current) {
      throw new ConvexError({ code: "REVISION_CONFLICT", message: "Someone else changed these duties. Reload and try again." });
    }
    const now = Date.now();
    const after = { trainedZones, mainZone, revision: current + 1 };
    if (existing) await ctx.db.patch(existing._id, { ...after, updatedAt: now, updatedBy: actor });
    else await ctx.db.insert("employeeDuties", { employeeId: args.employeeId, ...after, updatedAt: now, updatedBy: actor });
    await ctx.db.insert("employeeDutyAudit", {
      employeeId: args.employeeId, actor, at: now, correlationId,
      before: existing ? { trainedZones: existing.trainedZones, mainZone: existing.mainZone, revision: existing.revision } : undefined,
      after,
    });
    return { revision: after.revision, duplicate: false };
  },
});
