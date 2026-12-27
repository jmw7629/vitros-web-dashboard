import {enterpriseTables} from "./enterpriseUploadSchema";
import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {aiSettingsValidator,aiModelValidator,aiPurposeValidator} from "./aiContract";

const users = defineTable({
  employeeId: v.optional(v.string()),
  name: v.optional(v.string()),
  image: v.optional(v.string()),
  email: v.optional(v.string()),
  emailVerificationTime: v.optional(v.number()),
  phone: v.optional(v.string()),
  phoneVerificationTime: v.optional(v.number()),
  isAnonymous: v.optional(v.boolean()),
  role: v.optional(
    v.union(
      v.literal("superuser"),
      v.literal("engineer"),
      v.literal("viewer"),
    ),
  ),
})
  .index("email", ["email"])
  .index("phone", ["phone"]);

export default defineSchema({
  ...enterpriseTables,
  ...authTables,
  users,

  roleSignInLimits: defineTable({
    key: v.literal("superuser"),
    windowStartedAt: v.number(),
    sequence: v.number(),
    reservations: v.array(v.string()),
  }).index("by_key", ["key"]),

  // Fail-closed authorization barrier for the cross-store employee lifecycle.
  // Supabase owns active status; pending/blocked here can only restrict access.
  employeeAccessBarriers: defineTable({
    employeeId: v.string(), blocked: v.boolean(),
    pendingOperation: v.optional(v.id("employeeAccessOperations")),
  }).index("by_employeeId", ["employeeId"]),
  employeeAccessOperations: defineTable({
    employeeId: v.string(), correlationId: v.string(), requestKey: v.string(),
    previousMissing: v.optional(v.boolean()), previousBlocked: v.boolean(), expectedVersion: v.number(), inFlight: v.number(),
    status: v.union(v.literal("pending"), v.literal("completed"), v.literal("rejected")),
    startedAt: v.number(), finishedAt: v.optional(v.number()),
    confirmedVersion: v.optional(v.number()), confirmedActive: v.optional(v.boolean()),
  }).index("by_correlationId", ["correlationId"]),

  // Payload-free cross-client invalidation for Supabase-backed authoritative data.
  // Business rows and actor details never enter this table.
  realtimeSignals: defineTable({
    key: v.string(),
    version: v.number(),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  // AI controls and usage metadata only; API keys and document/prompt content are never stored here.
  aiSettings: defineTable({key:v.literal("zen"),value:aiSettingsValidator,version:v.number(),updatedAt:v.number(),updatedBy:v.id("users")}).index("by_key",["key"]),
  aiCatalog: defineTable({key:v.literal("zen"),models:v.array(aiModelValidator),fetchedAt:v.number()}).index("by_key",["key"]),
  aiSettingsAudit: defineTable({version:v.number(),actor:v.id("users"),createdAt:v.number(),correlationId:v.string(),request:v.string(),reason:v.string(),previous:aiSettingsValidator,value:aiSettingsValidator}).index("by_correlationId",["correlationId"]).index("by_createdAt",["createdAt"]),
  aiUsageDaily: defineTable({day:v.string(),requests:v.number(),succeeded:v.number(),failed:v.number(),inputTokens:v.number(),outputTokens:v.number()}).index("by_day",["day"]),
  aiRequests: defineTable({actor:v.id("users"),purpose:aiPurposeValidator,model:v.string(),settingsVersion:v.number(),status:v.union(v.literal("running"),v.literal("succeeded"),v.literal("failed")),startedAt:v.number(),finishedAt:v.optional(v.number()),day:v.string(),inputTokens:v.optional(v.number()),outputTokens:v.optional(v.number()),errorCode:v.optional(v.string())}).index("by_startedAt",["startedAt"]),

  // ============ INVENTORY MODULE ============
  // NOTE: Production data is now in Supabase. This schema is kept for
  // backward compatibility with the dev Convex instance only.

  parts: defineTable({
    partNumber: v.string(),
    description: v.string(),
    type: v.string(),
    qoh: v.number(),
    // Support both old (min/max) and new (minQty/maxQty) field names
    minQty: v.optional(v.number()),
    maxQty: v.optional(v.number()),
    min: v.optional(v.number()),
    max: v.optional(v.number()),
    onPlan: v.optional(v.boolean()),
    binLocation: v.optional(v.string()),
    module: v.optional(v.string()),
    lastActivity: v.optional(v.number()),
    status: v.optional(v.string()),
    abcClass: v.optional(v.string()),
    usageScore: v.optional(v.number()),
    daysInStock: v.optional(v.number()),
    unitCost: v.optional(v.number()),
  }).index("by_partNumber", ["partNumber"])
    .index("by_type", ["type"]),

  transactions: defineTable({
    partNumber: v.string(),
    mode: v.string(),
    qty: v.optional(v.number()),
    quantity: v.optional(v.number()),
    qtyBefore: v.optional(v.number()),
    qtyAfter: v.optional(v.number()),
    description: v.optional(v.string()),
    user: v.optional(v.string()),
    archived: v.optional(v.boolean()),
    timestamp: v.union(v.number(), v.string()),
    sapStatus: v.optional(v.string()),
  }).index("by_partNumber", ["partNumber"])
    .index("by_timestamp", ["timestamp"])
    .index("by_sapStatus", ["sapStatus"]),

  kits: defineTable({
    kitId: v.string(),
    name: v.string(),
    basePartNumber: v.optional(v.string()),
    type: v.optional(v.string()),
    revision: v.optional(v.string()),
    totalComponents: v.optional(v.number()),
    components: v.array(v.any()),
  }).index("by_kitId", ["kitId"]),

  whiteboardEntries: defineTable({
    userId: v.id("users"),
    day: v.string(),
    name: v.string(),
    initials: v.string(),
    focus: v.string(),
    zone: v.optional(v.string()),
    amPost: v.optional(v.string()),
    pmPost: v.optional(v.string()),
    units: v.array(v.string()),
    status: v.union(v.literal("on_track"), v.literal("blocked"), v.literal("done"), v.literal("out")),
    revision: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_day", ["day"]).index("by_user_day", ["userId", "day"]),

  whiteboardAudit: defineTable({
    entryId: v.id("whiteboardEntries"),
    actor: v.id("users"),
    at: v.number(),
    correlationId: v.string(),
    before: v.optional(v.object({ focus: v.string(), zone: v.optional(v.string()), amPost: v.optional(v.string()), pmPost: v.optional(v.string()), units: v.array(v.string()), status: v.string(), revision: v.number() })),
    after: v.object({ focus: v.string(), zone: v.optional(v.string()), amPost: v.optional(v.string()), pmPost: v.optional(v.string()), units: v.array(v.string()), status: v.string(), revision: v.number() }),
  }).index("by_correlationId", ["correlationId"]).index("by_entry", ["entryId"]),

  // Zones each employee is trained on and their main duty. Keyed by the convex_employees UUID.
  employeeDuties: defineTable({
    employeeId: v.string(),
    trainedZones: v.array(v.string()),
    mainZone: v.optional(v.string()),
    revision: v.number(),
    updatedAt: v.number(),
    updatedBy: v.id("users"),
  }).index("by_employee", ["employeeId"]),

  employeeDutyAudit: defineTable({
    employeeId: v.string(),
    actor: v.id("users"),
    at: v.number(),
    correlationId: v.string(),
    before: v.optional(v.object({ trainedZones: v.array(v.string()), mainZone: v.optional(v.string()), revision: v.number() })),
    after: v.object({ trainedZones: v.array(v.string()), mainZone: v.optional(v.string()), revision: v.number() }),
  }).index("by_correlationId", ["correlationId"]).index("by_employee", ["employeeId"]),

  employees: defineTable({
    name: v.string(),
    initials: v.string(),
    active: v.optional(v.boolean()),
    createdAt: v.optional(v.number()),
    version: v.number(),
    updatedAt: v.number(),
    role: v.optional(v.string()),
  }).index("by_initials", ["initials"]),

  cycleSchedules: defineTable({
    name: v.string(),
    frequency: v.string(),
    assignedTo: v.string(),
    nextDue: v.number(),
    status: v.string(),
    parts: v.array(v.string()),
    countType: v.optional(v.string()),
    createdAt: v.optional(v.number()),
  }).index("by_status", ["status"])
    .index("by_nextDue", ["nextDue"]),

  cycleResults: defineTable({
    scheduleId: v.string(),
    timestamp: v.number(),
    countedBy: v.string(),
    results: v.array(v.object({
      partNumber: v.string(),
      systemQty: v.number(),
      countedQty: v.number(),
      variance: v.number(),
      wipEntries: v.optional(v.array(v.object({ sn: v.string(), qty: v.number() }))),
      incomingQty: v.optional(v.number()),
    })),
    status: v.string(),
    sortMode: v.optional(v.string()),
    wipSerials: v.optional(v.array(v.string())),
  }).index("by_scheduleId", ["scheduleId"])
    .index("by_timestamp", ["timestamp"]),

  dhrFolders: defineTable({
    instrumentSN: v.string(),
    woNumber: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
    scanIds: v.array(v.string()),
    lines: v.array(v.object({
      id: v.string(),
      partNumber: v.string(),
      description: v.string(),
      qty: v.number(),
      category: v.string(),
      consumed: v.boolean(),
      section: v.string(),
      sectionLabel: v.string(),
      confidence: v.number(),
      matchStatus: v.string(),
      isEditing: v.boolean(),
      scanId: v.optional(v.string()),
      addedAt: v.optional(v.number()),
    })),
    sentToWip: v.boolean(),
    wipScheduleId: v.optional(v.string()),
    wipScheduleName: v.optional(v.string()),
    wipSentAt: v.optional(v.number()),
  }).index("by_instrumentSN", ["instrumentSN"]),

  incomingBatches: defineTable({
    batchId: v.string(),
    status: v.string(),
    items: v.array(v.any()),
    createdAt: v.union(v.string(), v.number()),
    committedAt: v.optional(v.union(v.string(), v.number())),
  }).index("by_status", ["status"]),

  // ============ REM TRACKER MODULE ============

  remAnalyzers: defineTable({
    serialNumber: v.string(),
    analyzerType: v.optional(v.string()),
    type: v.optional(v.string()),
    stage: v.optional(v.string()),
    progress: v.optional(v.number()),
    status: v.optional(v.string()),
    yearNumber: v.optional(v.string()),
    productionOrder: v.optional(v.string()),
    currentStage: v.optional(v.string()),
    overallPct: v.optional(v.number()),
    procurementPct: v.optional(v.number()),
    cleaningPct: v.optional(v.number()),
    servicePct: v.optional(v.number()),
    serviceCell: v.optional(v.string()),
    finalLinePct: v.optional(v.number()),
    releaseTestingPct: v.optional(v.number()),
    packagingPct: v.optional(v.number()),
    sapReleasePct: v.optional(v.number()),
    qaReleasePct: v.optional(v.number()),
    currentPct: v.optional(v.number()),
    slaDays: v.optional(v.number()),
    daysInStage: v.optional(v.number()),
    daysElapsed: v.optional(v.number()),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
    doneWeek: v.optional(v.string()),
    isComplete: v.optional(v.boolean()),
    installDate: v.optional(v.string()),
    installCountry: v.optional(v.string()),
    installStatus: v.optional(v.string()),
    installCost: v.optional(v.number()),
    fpyPercentage: v.optional(v.number()),
    releaseFPY: v.optional(v.number()),
    fieldStatus: v.optional(v.string()),
    country: v.optional(v.string()),
    fpy: v.optional(v.number()),
  }).index("by_serialNumber", ["serialNumber"]),

  lvccItems: defineTable({
    serialNumber: v.optional(v.string()),
    itemId: v.optional(v.string()),
    itemType: v.optional(v.string()),
    category: v.optional(v.string()),
    batchNumber: v.optional(v.string()),
    quantity: v.optional(v.number()),
    currentStage: v.optional(v.string()),
    buildPct: v.optional(v.number()),
    testPct: v.optional(v.number()),
    packagingPct: v.optional(v.number()),
    sapReleasePct: v.optional(v.number()),
    qaReleasePct: v.optional(v.number()),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
    isComplete: v.optional(v.boolean()),
    status: v.optional(v.string()),
    progress: v.optional(v.number()),
  }),

  annualTargets: defineTable({
    type: v.string(),
    target: v.number(),
    completed: v.number(),
  }).index("by_type", ["type"]),

  staffMembers: defineTable({
    name: v.string(),
    role: v.string(),
    fte: v.optional(v.number()),
    certifications: v.optional(v.any()),
    skills: v.optional(v.any()),
    isLead: v.optional(v.boolean()),
    inTraining: v.optional(v.boolean()),
  }),

  weeklyNotes: defineTable({
    weekNumber: v.optional(v.number()),
    weekStart: v.optional(v.string()),
    quarter: v.optional(v.string()),
    notes: v.optional(v.array(v.object({
      product: v.string(),
      content: v.string(),
    }))),
  }),

  appSettings: defineTable({
    key: v.string(),
    value: v.string(),
  }).index("by_key", ["key"]),

  // ============ CONFIGURATION MANAGEMENT ============
  // NOTE: configDrafts was reshaped (explicit draft identity/owner/revision,
  // published base revision preserved) and configVersions/configImportReceipts
  // were added in the 2026-09-14 correction pass. These tables have never been
  // deployed to production; any development rows from the rejected first
  // pass must be cleared before the next push.

  configPublished: defineTable({
    key: v.string(),
    value: v.any(),
    version: v.number(),
    publishedAt: v.number(),
    publishedBy: v.string(),
  }).index("by_key", ["key"]),

  configDrafts: defineTable({
    key: v.string(),
    value: v.any(),
    /** Published version the draft was based on (preserved, never reset). */
    baseVersion: v.number(),
    /** Monotonically increasing per-draft revision (optimistic concurrency). */
    revision: v.number(),
    /** Server-resolved owning user id. */
    owner: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_key", ["key"])
    .index("by_owner", ["owner"]),

  /** Immutable published-value snapshots indexed by (key, version). */
  configVersions: defineTable({
    key: v.string(),
    version: v.number(),
    value: v.any(),
    publishedAt: v.number(),
    publishedBy: v.string(),
  }).index("by_key_and_version", ["key", "version"]),

  configAuditLog: defineTable({
    key: v.string(),
    action: v.union(
      v.literal("create"),
      v.literal("update"),
      v.literal("delete"),
      v.literal("rollback"),
      v.literal("publish"),
      v.literal("import"),
    ),
    previousValue: v.optional(v.any()),
    newValue: v.optional(v.any()),
    actor: v.string(),
    capability: v.string(),
    timestamp: v.number(),
    correlationId: v.string(),
    reason: v.optional(v.string()),
  }).index("by_key", ["key"])
    .index("by_timestamp", ["timestamp"])
    .index("by_correlationId", ["correlationId"]),

  /** Bounded idempotency receipts for atomic config imports. */
  configImportReceipts: defineTable({
    correlationId: v.string(),
    payloadDigest: v.string(),
    result: v.any(),
    appliedAt: v.number(),
    actor: v.string(),
  }).index("by_correlationId", ["correlationId"])
    .index("by_appliedAt", ["appliedAt"]),
  // Scanned forms that arrive by email (ISI = incoming stock intake, DHR = device
  // history record). The AI-read lines are a draft: a person reviews and edits the
  // report, then submits it, which posts each line through the inventory ledger RPC.
  emailIntakeDocuments: defineTable({
    kind: v.union(v.literal("isi"), v.literal("dhr"), v.literal("prod")),
    status: v.union(
      v.literal("received"), v.literal("extracting"), v.literal("ready"),
      v.literal("failed"), v.literal("submitted"), v.literal("archived"),
    ),
    resendEmailId: v.string(),
    attachmentKey: v.string(),
    fromAddress: v.string(),
    subject: v.string(),
    receivedAt: v.number(),
    fileId: v.id("_storage"),
    filename: v.string(),
    contentType: v.string(),
    documentRef: v.string(),
    poNumber: v.optional(v.string()),
    instrumentSn: v.optional(v.string()),
    woNumber: v.optional(v.string()),
    lines: v.array(v.object({
      lineNo: v.number(),
      partNumber: v.string(),
      description: v.string(),
      qty: v.number(),
      page: v.optional(v.string()),
      confidence: v.optional(v.number()),
      edited: v.boolean(),
      postedAt: v.optional(v.number()),
      postError: v.optional(v.string()),
    })),
    error: v.optional(v.string()),
    aiModel: v.optional(v.string()),
    history: v.array(v.object({ at: v.number(), actor: v.string(), action: v.string(), detail: v.optional(v.string()) })),
    submittedBy: v.optional(v.string()),
    submittedAt: v.optional(v.number()),
    archivedAt: v.optional(v.number()),
    updatedAt: v.number(),
  }).index("by_attachmentKey", ["attachmentKey"])
    .index("by_status_receivedAt", ["status", "receivedAt"]),
});
