import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireCapability } from "./authGuard";
import { resolveServerIdentity } from "./roleIdentity";
import { ZONE_KEYS } from "./workZones";

/**
 * The Whiteboard: each engineer's card for the day, one per person per day: the zone they are
 * working in, the unit(s), an AM post and a PM post, and whether they are on track or blocked.
 */

// "done" and "out" are only read from cards saved before they were retired; new saves use the two below.
const status = v.union(v.literal("on_track"), v.literal("blocked"), v.literal("done"), v.literal("out"));
const postStatus = v.union(v.literal("on_track"), v.literal("blocked"));
const POST_MAX = 1000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

const entry = v.object({
  _id: v.id("whiteboardEntries"),
  day: v.string(),
  name: v.string(),
  initials: v.string(),
  zone: v.string(),
  amPost: v.string(),
  pmPost: v.string(),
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
      .map((r) => ({ _id: r._id, day: r.day, name: r.name, initials: r.initials, zone: r.zone ?? "", amPost: r.amPost ?? r.focus, pmPost: r.pmPost ?? "", units: r.units, status: r.status, mine: r.userId === userId, revision: r.revision, updatedAt: r.updatedAt }));
  },
});

export const post = mutation({
  args: { day: v.string(), zone: v.string(), amPost: v.string(), pmPost: v.string(), units: v.array(v.string()), status: postStatus, correlationId: v.string() },
  returns: v.object({ id: v.id("whiteboardEntries"), revision: v.number(), duplicate: v.boolean() }),
  handler: async (ctx, args) => {
    const userId = await requireCapability(ctx, "rem.write");
    checkDay(args.day);
    const zone = args.zone.trim();
    const amPost = args.amPost.trim();
    const pmPost = args.pmPost.trim();
    if (!ZONE_KEYS.has(zone)) throw new ConvexError({ code: "NO_ZONE", message: "Choose where you are working today." });
    if (!amPost && !pmPost) throw new ConvexError({ code: "EMPTY", message: "Write your AM or PM post." });
    if (amPost.length > POST_MAX || pmPost.length > POST_MAX) throw new ConvexError({ code: "TOO_LONG", message: `Keep each post under ${POST_MAX} characters.` });
    // Kept for older readers of the card: the latest post is the card's summary line.
    const focus = pmPost || amPost;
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
    type Fields = Pick<Doc<"whiteboardEntries">, "focus" | "zone" | "amPost" | "pmPost" | "units" | "status" | "revision">;
    const snapshot = (d: Fields) => ({ focus: d.focus, zone: d.zone, amPost: d.amPost, pmPost: d.pmPost, units: d.units, status: d.status, revision: d.revision });
    let id: Id<"whiteboardEntries">;
    let next: Fields;
    if (existing) {
      next = { focus, zone, amPost, pmPost, units, status: args.status, revision: existing.revision + 1 };
      await ctx.db.patch(existing._id, { ...next, name, initials, updatedAt: now });
      id = existing._id;
    } else {
      next = { focus, zone, amPost, pmPost, units, status: args.status, revision: 1 };
      id = await ctx.db.insert("whiteboardEntries", { ...next, userId, day: args.day, name, initials, createdAt: now, updatedAt: now });
    }
    await ctx.db.insert("whiteboardAudit", { entryId: id, actor: userId, at: now, correlationId, before: existing ? snapshot(existing) : undefined, after: snapshot(next) });
    return { id, revision: next.revision, duplicate: false };
  },
});
