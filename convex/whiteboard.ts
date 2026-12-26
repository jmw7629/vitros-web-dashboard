import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireCapability } from "./authGuard";
import { resolveServerIdentity } from "./roleIdentity";

/** The Whiteboard: each engineer's update for the day, one card per person per day. */

const status = v.union(v.literal("on_track"), v.literal("blocked"), v.literal("done"), v.literal("out"));
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

const entry = v.object({
  _id: v.id("whiteboardEntries"),
  day: v.string(),
  name: v.string(),
  initials: v.string(),
  focus: v.string(),
  units: v.array(v.string()),
  status,
  mine: v.boolean(),
  revision: v.number(),
  updatedAt: v.number(),
});

/** The client sends its local calendar day; accept only a day within a day of server time. */
function checkDay(day: string) {
  if (!DAY.test(day)) throw new ConvexError({ code: "INVALID_DAY", message: "Invalid day." });
  const t = Date.parse(`${day}T12:00:00Z`);
  if (Number.isNaN(t) || Math.abs(t - Date.now()) > 2 * DAY_MS) throw new ConvexError({ code: "INVALID_DAY", message: "Updates can only be posted for today." });
}

async function author(ctx: QueryCtx | MutationCtx, userId: Id<"users">) {
  const who = await resolveServerIdentity(ctx, userId);
  const name = who?.name?.trim() || (who?.role === "superuser" ? "Superuser" : "Engineer");
  const initials = name.split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).join("").slice(0, 4) || "?";
  return { name, initials };
}

export const today = query({
  args: { day: v.string() },
  returns: v.array(entry),
  handler: async (ctx, { day }) => {
    const userId = await requireCapability(ctx, "rem.read");
    if (!DAY.test(day)) return [];
    const rows = await ctx.db.query("whiteboardEntries").withIndex("by_day", (q) => q.eq("day", day)).take(200);
    return rows
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({ _id: r._id, day: r.day, name: r.name, initials: r.initials, focus: r.focus, units: r.units, status: r.status, mine: r.userId === userId, revision: r.revision, updatedAt: r.updatedAt }));
  },
});

export const post = mutation({
  args: { day: v.string(), focus: v.string(), units: v.array(v.string()), status, correlationId: v.string() },
  returns: v.object({ id: v.id("whiteboardEntries"), revision: v.number(), duplicate: v.boolean() }),
  handler: async (ctx, args) => {
    const userId = await requireCapability(ctx, "rem.write");
    checkDay(args.day);
    const focus = args.focus.trim();
    if (!focus && args.status !== "out") throw new ConvexError({ code: "EMPTY", message: "Say what you are working on today." });
    if (focus.length > 1000) throw new ConvexError({ code: "TOO_LONG", message: "Keep the update under 1000 characters." });
    const units = [...new Set(args.units.map((u) => u.trim().toUpperCase()).filter(Boolean))];
    if (units.length > 30 || units.some((u) => u.length > 40)) throw new ConvexError({ code: "TOO_MANY_UNITS", message: "List at most 30 units." });
    const correlationId = args.correlationId.trim();
    if (!correlationId || correlationId.length > 100) throw new ConvexError({ code: "INVALID_REQUEST", message: "Invalid request." });

    const prior = await ctx.db.query("whiteboardAudit").withIndex("by_correlationId", (q) => q.eq("correlationId", correlationId)).unique();
    if (prior) {
      if (prior.actor !== userId) throw new ConvexError({ code: "INVALID_REQUEST", message: "Invalid request." });
      return { id: prior.entryId, revision: prior.after.revision, duplicate: true };
    }

    const existing = await ctx.db.query("whiteboardEntries").withIndex("by_user_day", (q) => q.eq("userId", userId).eq("day", args.day)).unique();
    const { name, initials } = await author(ctx, userId);
    const now = Date.now();
    const snapshot = (d: Pick<Doc<"whiteboardEntries">, "focus" | "units" | "status" | "revision">) => ({ focus: d.focus, units: d.units, status: d.status, revision: d.revision });
    let id: Id<"whiteboardEntries">;
    let next: Pick<Doc<"whiteboardEntries">, "focus" | "units" | "status" | "revision">;
    if (existing) {
      next = { focus, units, status: args.status, revision: existing.revision + 1 };
      await ctx.db.patch(existing._id, { ...next, name, initials, updatedAt: now });
      id = existing._id;
    } else {
      next = { focus, units, status: args.status, revision: 1 };
      id = await ctx.db.insert("whiteboardEntries", { ...next, userId, day: args.day, name, initials, createdAt: now, updatedAt: now });
    }
    await ctx.db.insert("whiteboardAudit", { entryId: id, actor: userId, at: now, correlationId, before: existing ? snapshot(existing) : undefined, after: snapshot(next) });
    return { id, revision: next.revision, duplicate: false };
  },
});
