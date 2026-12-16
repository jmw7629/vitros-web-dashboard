// Email intake reports: queries and mutations (default runtime).
// A report is an AI-read draft of a scanned ISI or DHR form. People review and edit it,
// then submit it (see emailIntakeActions.submitReport), then archive it together with
// the original file.
import { v } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireCapability } from "./authGuard";

export const MAX_LINES = 300;
const MAX_TEXT = 200;

const lineInput = v.object({
  lineNo: v.number(),
  partNumber: v.string(),
  description: v.string(),
  qty: v.number(),
  page: v.optional(v.string()),
  confidence: v.optional(v.number()),
});

function clean(value: string | undefined, max = MAX_TEXT): string {
  return (value ?? "").trim().slice(0, max);
}

function summary(doc: Doc<"emailIntakeDocuments">) {
  const { history: _history, ...rest } = doc;
  return {
    ...rest,
    lineCount: doc.lines.length,
    totalQty: doc.lines.reduce((sum, l) => sum + l.qty, 0),
  };
}

export const list = query({
  args: { view: v.union(v.literal("open"), v.literal("archived")) },
  handler: async (ctx, { view }) => {
    await requireCapability(ctx, "inventory.read");
    const statuses = view === "archived"
      ? (["archived"] as const)
      : (["received", "extracting", "ready", "failed", "submitted"] as const);
    const rows: Doc<"emailIntakeDocuments">[] = [];
    for (const status of statuses) {
      rows.push(...await ctx.db.query("emailIntakeDocuments")
        .withIndex("by_status_receivedAt", (q) => q.eq("status", status))
        .order("desc").take(200));
    }
    rows.sort((a, b) => b.receivedAt - a.receivedAt);
    return rows.map(summary);
  },
});

export const get = query({
  args: { id: v.id("emailIntakeDocuments") },
  handler: async (ctx, { id }) => {
    await requireCapability(ctx, "inventory.read");
    const doc = await ctx.db.get(id);
    if (!doc) return null;
    return { ...doc, fileUrl: await ctx.storage.getUrl(doc.fileId) };
  },
});

/** Reviewer edits: header fields and the full line table. Only while the draft is open. */
export const saveReport = mutation({
  args: {
    id: v.id("emailIntakeDocuments"),
    documentRef: v.string(),
    poNumber: v.optional(v.string()),
    instrumentSn: v.optional(v.string()),
    woNumber: v.optional(v.string()),
    lines: v.array(lineInput),
  },
  handler: async (ctx, args) => {
    const actor = await requireCapability(ctx, "inventory.write");
    const doc = await ctx.db.get(args.id);
    if (!doc) throw new Error("Report not found");
    if (doc.status !== "ready" && doc.status !== "failed") throw new Error("Only an open report can be edited");
    if (args.lines.length > MAX_LINES) throw new Error(`A report can have at most ${MAX_LINES} lines`);
    const before = new Map(doc.lines.map((l) => [l.lineNo, l]));
    const lines = args.lines.map((l, i) => {
      if (!Number.isInteger(l.qty) || l.qty < 0) throw new Error(`Line ${i + 1}: quantity must be a whole number`);
      const partNumber = clean(l.partNumber, 80);
      const prior = before.get(l.lineNo);
      const edited = !prior || prior.edited || prior.partNumber !== partNumber || prior.qty !== l.qty;
      return {
        lineNo: i + 1,
        partNumber,
        description: clean(l.description),
        qty: l.qty,
        page: l.page ? clean(l.page, 50) : undefined,
        confidence: edited ? undefined : l.confidence,
        edited,
      };
    });
    await ctx.db.patch(args.id, {
      documentRef: clean(args.documentRef) || doc.documentRef,
      poNumber: clean(args.poNumber) || undefined,
      instrumentSn: clean(args.instrumentSn) || undefined,
      woNumber: clean(args.woNumber) || undefined,
      lines,
      status: "ready",
      updatedAt: Date.now(),
      history: [...doc.history, { at: Date.now(), actor: String(actor), action: "edited", detail: `${lines.length} lines` }],
    });
  },
});

export const archive = mutation({
  args: { id: v.id("emailIntakeDocuments") },
  handler: async (ctx, { id }) => {
    const actor = await requireCapability(ctx, "inventory.write");
    const doc = await ctx.db.get(id);
    if (!doc) throw new Error("Report not found");
    if (doc.status === "archived") return;
    if (doc.status === "extracting") throw new Error("Wait for the AI read to finish before archiving");
    const now = Date.now();
    await ctx.db.patch(id, {
      status: "archived", archivedAt: now, updatedAt: now,
      history: [...doc.history, { at: now, actor: String(actor), action: "archived", detail: `from ${doc.status}` }],
    });
  },
});

export const unarchive = mutation({
  args: { id: v.id("emailIntakeDocuments") },
  handler: async (ctx, { id }) => {
    const actor = await requireCapability(ctx, "inventory.write");
    const doc = await ctx.db.get(id);
    if (!doc || doc.status !== "archived") throw new Error("Report is not archived");
    const now = Date.now();
    const status = doc.submittedAt ? "submitted" : doc.lines.length ? "ready" : "received";
    await ctx.db.patch(id, {
      status, archivedAt: undefined, updatedAt: now,
      history: [...doc.history, { at: now, actor: String(actor), action: "restored" }],
    });
  },
});

// ---- internal helpers used by actions ----

export const internalGet = internalQuery({
  args: { id: v.id("emailIntakeDocuments") },
  handler: (ctx, { id }) => ctx.db.get(id),
});

export const recordInbound = internalMutation({
  args: {
    kind: v.union(v.literal("isi"), v.literal("dhr"), v.literal("prod")),
    resendEmailId: v.string(),
    attachmentKey: v.string(),
    fromAddress: v.string(),
    subject: v.string(),
    receivedAt: v.number(),
    fileId: v.id("_storage"),
    filename: v.string(),
    contentType: v.string(),
  },
  handler: async (ctx, args): Promise<Id<"emailIntakeDocuments"> | null> => {
    const existing = await ctx.db.query("emailIntakeDocuments")
      .withIndex("by_attachmentKey", (q) => q.eq("attachmentKey", args.attachmentKey)).first();
    if (existing) {
      // Webhook retry: keep the first copy, drop the duplicate upload.
      await ctx.storage.delete(args.fileId);
      return null;
    }
    const now = Date.now();
    return await ctx.db.insert("emailIntakeDocuments", {
      ...args,
      fromAddress: clean(args.fromAddress),
      subject: clean(args.subject),
      filename: clean(args.filename, 120),
      status: "received",
      documentRef: clean(args.subject) || clean(args.filename, 120),
      lines: [],
      history: [{ at: now, actor: "email", action: "received", detail: clean(args.fromAddress) }],
      updatedAt: now,
    });
  },
});

export const setExtracting = internalMutation({
  args: { id: v.id("emailIntakeDocuments"), actor: v.string() },
  handler: async (ctx, { id, actor }) => {
    const doc = await ctx.db.get(id);
    if (!doc) throw new Error("Report not found");
    if (doc.kind === "prod") throw new Error("Production workbooks are read by the REM importer");
    if (doc.status !== "received" && doc.status !== "failed" && doc.status !== "ready")
      throw new Error("This report can no longer be re-read");
    await ctx.db.patch(id, { status: "extracting", error: undefined, updatedAt: Date.now() });
    return doc;
  },
});

export const applyExtraction = internalMutation({
  args: {
    id: v.id("emailIntakeDocuments"),
    actor: v.string(),
    ok: v.boolean(),
    error: v.optional(v.string()),
    aiModel: v.optional(v.string()),
    documentRef: v.optional(v.string()),
    poNumber: v.optional(v.string()),
    instrumentSn: v.optional(v.string()),
    woNumber: v.optional(v.string()),
    lines: v.array(lineInput),
  },
  handler: async (ctx, a) => {
    const doc = await ctx.db.get(a.id);
    if (!doc) return;
    const now = Date.now();
    if (!a.ok) {
      await ctx.db.patch(a.id, {
        status: "failed", error: a.error, updatedAt: now,
        history: [...doc.history, { at: now, actor: a.actor, action: "ai_failed", detail: a.error }],
      });
      return;
    }
    await ctx.db.patch(a.id, {
      status: "ready",
      aiModel: a.aiModel,
      documentRef: clean(a.documentRef) || doc.documentRef,
      poNumber: clean(a.poNumber) || undefined,
      instrumentSn: clean(a.instrumentSn) || undefined,
      woNumber: clean(a.woNumber) || undefined,
      lines: a.lines.slice(0, MAX_LINES).map((l, i) => ({
        lineNo: i + 1, partNumber: clean(l.partNumber, 80), description: clean(l.description),
        qty: l.qty, page: l.page ? clean(l.page, 50) : undefined, confidence: l.confidence, edited: false,
      })),
      updatedAt: now,
      history: [...doc.history, { at: now, actor: a.actor, action: "ai_read", detail: `${a.lines.length} lines` }],
    });
  },
});

export const beginSubmit = internalMutation({
  args: { id: v.id("emailIntakeDocuments") },
  handler: async (ctx, { id }) => {
    const doc = await ctx.db.get(id);
    if (!doc) throw new Error("Report not found");
    if (doc.kind === "prod") throw new Error("Production workbooks are applied through the REM importer");
    if (doc.status !== "ready" && doc.status !== "submitted") throw new Error("Report is not ready to submit");
    if (!doc.lines.length) throw new Error("Report has no lines");
    if (doc.kind === "dhr" && !doc.instrumentSn) throw new Error("Instrument serial number is required for a DHR");
    return doc;
  },
});

export const recordLinePosted = internalMutation({
  args: { id: v.id("emailIntakeDocuments"), lineNo: v.number(), error: v.optional(v.string()) },
  handler: async (ctx, { id, lineNo, error }) => {
    const doc = await ctx.db.get(id);
    if (!doc) return;
    await ctx.db.patch(id, {
      lines: doc.lines.map((l) => l.lineNo !== lineNo ? l
        : error ? { ...l, postError: error } : { ...l, postedAt: Date.now(), postError: undefined }),
      updatedAt: Date.now(),
    });
  },
});

export const finishSubmit = internalMutation({
  args: { id: v.id("emailIntakeDocuments"), actor: v.string() },
  handler: async (ctx, { id, actor }) => {
    const doc = await ctx.db.get(id);
    if (!doc) return { posted: 0, failed: 0 };
    const posted = doc.lines.filter((l) => l.postedAt).length;
    const failed = doc.lines.length - posted;
    const now = Date.now();
    await ctx.db.patch(id, {
      status: failed ? "ready" : "submitted",
      submittedBy: failed ? doc.submittedBy : actor,
      submittedAt: failed ? doc.submittedAt : now,
      updatedAt: now,
      history: [...doc.history, { at: now, actor, action: failed ? "submit_partial" : "submitted", detail: `${posted} posted, ${failed} failed` }],
    });
    return { posted, failed };
  },
});

/** Called by the REM importer after it applies an emailed production workbook. */
export const markProductionApplied = mutation({
  args: { id: v.id("emailIntakeDocuments"), fileHash: v.string(), summary: v.string() },
  handler: async (ctx, { id, fileHash, summary }) => {
    const actor = await requireCapability(ctx, "rem.write");
    const doc = await ctx.db.get(id);
    if (!doc || doc.kind !== "prod") throw new Error("Production workbook not found");
    const now = Date.now();
    await ctx.db.patch(id, {
      status: "submitted", submittedBy: String(actor), submittedAt: now, updatedAt: now,
      history: [...doc.history, { at: now, actor: String(actor), action: "applied_to_rem", detail: `${clean(summary)} · ${fileHash.slice(0, 12)}` }],
    });
  },
});
