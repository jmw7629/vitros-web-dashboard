import * as XLSX from "xlsx";

export type AnalyzerImportRow = {
  serialNumber: string;
  analyzerType: string;
  productionOrder?: number;
  cleaningPct: number | null;
  servicePct: number | null;
  finalLinePct: number | null;
  releaseTestingPct: number | null;
  packagingPct: number | null;
};

export type TrackerWeeklyImportRow = {
  sourceKey: string;
  year: number;
  product: string;
  quarter: string;
  weekNumber: number;
  weekStart?: string;
  plan: number;
  actual?: number;
  quarterPlan?: number;
  quarterActual?: number;
  totalPlan?: number;
  totalActual?: number;
  weeklyForecast?: number;
  accumulatedForecast?: number;
};

export type BuildPlanImportRow = {
  sourceKey: string;
  year: number;
  quarter: string;
  weekNumber: number;
  weekStart?: string;
  data: Record<string, unknown>;
};

export type StaffImportRow = {
  sourceKey: string;
  year: number;
  wwid: string;
  name: string;
  role?: string;
  started?: string;
  completeAfter?: string;
  fte?: number;
  trainingUntil?: string;
  skills: Record<string, string>;
  certifications: Record<string, string>;
  comment?: string;
};

export type WeeklyNoteImportRow = {
  sourceKey: string;
  year: number;
  weekStart?: string;
  weekNumber: number;
  quarter: string;
  notes: {
    vitros?: string;
    vision?: string;
    lvccElectrometer?: string;
    lvccIrWash?: string;
  };
};

export type TargetImportRow = {
  sourceKey: string;
  year: number;
  targetType: string;
  targetValue: number;
  actualValue: number;
  data: Record<string, unknown>;
};

export type AuthoritativeRemImportPreview = {
  fileName: string;
  fileHash: string;
  planYear: number;
  sourceSheet: string;
  sourceWeek?: number;
  analyzers: AnalyzerImportRow[];
  trackerWeekly: TrackerWeeklyImportRow[];
  buildPlan: BuildPlanImportRow[];
  staff: StaffImportRow[];
  weeklyNotes: WeeklyNoteImportRow[];
  targets: TargetImportRow[];
  skippedRows: number;
  warnings: string[];
  recognizedSheets: string[];
  importedSheets: string[];
  unimportedSheets: string[];
};

const normalize = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();

function optionalText(value: unknown, max = 500): string | undefined {
  const text = String(value ?? "").trim();
  if (!text) return undefined;
  return text.slice(0, max);
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || String(value).trim() === "";
}

function numberValue(value: unknown, context?: string): number | undefined {
  if (isBlank(value)) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) {
    const preview = JSON.stringify(String(value).slice(0, 120));
    if (context) throw new Error(`${context}: malformed numeric value ${preview} — expected a finite number`);
    return undefined; // Week discovery skips non-data labels such as totals.
  }
  return n;
}

function nonNegative(value: unknown, field: string, max = 1_000_000): number | undefined {
  const n = numberValue(value, field);
  if (n === undefined) return undefined;
  if (n < 0 || n > max) throw new Error(`${field} is outside the supported range`);
  return n;
}

function percent(value: unknown, field?: string): number | null {
  if (isBlank(value)) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    const label = field ? `${field}: ` : "";
    throw new Error(`${label}Invalid progress value: ${String(value).slice(0, 120)}`);
  }
  const scaled = n <= 1.000001 ? n * 100 : n;
  if (scaled > 100.0001) throw new Error(`Progress exceeds 100%: ${String(value).slice(0, 120)}`);
  return Math.round(Math.min(100, scaled) * 1000) / 1000;
}

function ensureFormulaCache(sheet: XLSX.WorkSheet, sheetName: string, r: number, c: number, field: string): void {
  if (c < 0) return; // Optional columns can be absent from the source sheet.
  const address = XLSX.utils.encode_cell({ r, c });
  const cell = (sheet as unknown as Record<string, XLSX.CellObject>)[address] as XLSX.CellObject | undefined;
  if (!cell) return;
  if (cell.t === "e") {
    const detail = (cell as unknown as { w?: string }).w ?? String(cell.v ?? "#ERR");
    const errorKind = cell.f == null ? "Excel error value" : "formula error cached value";
    const recovery = cell.f == null
      ? "correct the Excel error value, then recalculate/save workbook before import"
      : String(cell.f).includes("#REF!")
      ? "correct broken formula references, then recalculate/save workbook before import"
      : "recalculate/save workbook before import";
    throw new Error(`${field} at ${sheetName}!${address} has ${errorKind} ${JSON.stringify(detail.slice(0, 120))} — ${recovery}`);
  }
  if (cell.f == null) return;
  if (cell.v === undefined || cell.v === null) {
    throw new Error(`${field} at ${sheetName}!${address} has formula without cached value — open and recalculate/save workbook before import`);
  }
  if (cell.t === "z") {
    throw new Error(`${field} at ${sheetName}!${address} has formula without cached value (empty) — recalculate workbook before import`);
  }
}

function analyzerTypeFromSerial(serial: string) {
  if (serial.startsWith("3600")) return "3600";
  if (serial.startsWith("5600")) return "5600";
  if (serial.startsWith("7600")) return "7600";
  throw new Error(`Unsupported VITROS analyzer serial ${serial}`);
}

function toIsoDate(value: unknown): string | undefined {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "number" && Number.isFinite(value)) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed?.y && parsed?.m && parsed?.d) {
      return `${String(parsed.y).padStart(4, "0")}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
  }
  const text = optionalText(value, 40);
  if (!text) return undefined;
  const parsed = new Date(text);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : text;
}

function quarterFromWeek(week: number) {
  if (week <= 13) return "Q1";
  if (week <= 26) return "Q2";
  if (week <= 39) return "Q3";
  return "Q4";
}

function canonicalProduct(value: unknown): string | undefined {
  const n = normalize(value).replace(/\s*[-–—]\s*/g, "-");
  if (!n) return undefined;
  if (n === "vitros") return "VITROS";
  if (n === "vision") return "VISION";
  if (n.includes("lvcc") && n.includes("electrometer")) return "LVCC_ELECTROMETER";
  if (n.includes("lvcc") && (n.includes("ir wash") || n.endsWith("-ir"))) return "LVCC_IR_WASH";
  return undefined;
}

function matrix(sheet: XLSX.WorkSheet) {
  const end = XLSX.utils.decode_range(sheet["!ref"] ?? "A1").e;
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1, raw: true, defval: null, range: { s: { r: 0, c: 0 }, e: end },
  });
}

function inferPlanYear(workbook: XLSX.WorkBook) {
  for (const name of workbook.SheetNames) {
    const match = normalize(name).match(/^(20\d{2}) summary$/);
    if (match) return Number(match[1]);
  }
  // The summary tab can be renamed or missing. Accept other internal evidence only when
  // it is unanimous: a year in a summary tab name, then "2026 Q1" style pivot labels.
  const only = (years: Set<number>) => (years.size === 1 ? [...years][0] : undefined);
  const named = new Set<number>();
  const quarters = new Set<number>();
  for (const name of workbook.SheetNames) {
    const label = normalize(name);
    const year = label.includes("summary") ? label.match(/(?:^|\D)(20\d{2})(?:\D|$)/) : null;
    if (year) named.add(Number(year[1]));
    if (!label.includes("summary")) continue;
    for (const row of matrix(workbook.Sheets[name])) {
      for (const cell of row) {
        const quarter = normalize(cell).match(/^(20\d{2}) q[1-4]$/);
        if (quarter) quarters.add(Number(quarter[1]));
      }
    }
  }
  const inferred = named.size ? only(named) : only(quarters);
  if (inferred) return inferred;
  throw new Error("REM workbook year could not be established from its internal summary sheet");
}

function wipLabel(value: unknown) {
  const label = normalize(value);
  return ({"productionorder":"production order", "serial number":"wip", "serial":"wip", "cleaning":"clean", "service/repair":"service", "final line":"fl", "release / clean":"release/clean", "release testing":"release/clean", "packaging":"pack", "this week":"this wk"} as Record<string,string>)[label] ?? label;
}
function wipHeader(row: unknown[]) {
  const cells = row.map(wipLabel);
  return ["production order", "wip", "clean", "service", "fl", "release/clean", "pack"].every(label => cells.includes(label));
}
function latestVitrosWip(workbook: XLSX.WorkBook) {
  const candidates = workbook.SheetNames.flatMap(name => {
    if (!matrix(workbook.Sheets[name]).slice(0,100).some(wipHeader)) return [];
    const match = normalize(name).match(/(?:wk|week)\s*(\d{1,2})(?:\D|$)/);
    const week = match ? Number(match[1]) : undefined;
    if (week !== undefined && (week < 1 || week > 53)) return [];
    return [{name, week}];
  });
  const dated = candidates.filter(x => x.week !== undefined).sort((a,b) => b.week! - a.week!);
  if (dated.length) {
    if (dated.filter(x => x.week === dated[0].week).length > 1) throw new Error("Ambiguous latest REM WIP worksheet");
    return dated[0];
  }
  if (candidates.length !== 1) throw new Error(candidates.length ? "Ambiguous REM WIP worksheet" : "REM VITROS WIP sheet was not found");
  return candidates[0];
}

function parseAnalyzers(sheet: XLSX.WorkSheet, sheetName: string) {
  const rows = matrix(sheet);
  const headerIndex = rows.findIndex(wipHeader);
  if (headerIndex < 0) throw new Error("REM WIP headers were not found");

  const header = rows[headerIndex].map(wipLabel);
  const productionOrderCol = header.indexOf("production order");
  const serialCol = header.indexOf("wip");
  // Some workbooks have an FL operator column before the FL progress group.
  // The second header row identifies the current-week numeric progress column.
  const subheader = (rows[headerIndex + 1] ?? []).map(wipLabel);
  const stageColumn = (label: string) => {
    const matches = header.flatMap((value, index) => value === label ? [index] : []);
    const current = matches.filter(index => subheader[index] === "this wk");
    if (current.length === 1) return current[0];
    if (matches.length === 1) return matches[0];
    throw new Error(`Ambiguous ${label} progress column in ${sheetName}`);
  };
  const cleanCol = stageColumn("clean");
  const serviceCol = stageColumn("service");
  const finalLineCol = stageColumn("fl");
  const releaseCol = stageColumn("release/clean");
  const packCol = stageColumn("pack");

  const analyzers: AnalyzerImportRow[] = [];
  const serials = new Set<string>();
  let skippedRows = 0;
  const warnings: string[] = [];

  for (let r = headerIndex + 2; r < rows.length; r++) {
    const row = rows[r];
    const serialAddr = XLSX.utils.encode_cell({ r, c: serialCol });
    const serialField = `WIP serial at ${sheetName}!${serialAddr}`;
    ensureFormulaCache(sheet, sheetName, r, serialCol, serialField);
    const serial = String(row[serialCol] ?? "").trim().toUpperCase();
    if (!serial) continue;
    if (!/^\d{8}$/.test(serial)) {
      skippedRows += 1;
      continue;
    }
    const poAddr = XLSX.utils.encode_cell({ r, c: productionOrderCol });
    const poField = `Analyzer ${serial} production order at ${sheetName}!${poAddr}`;
    ensureFormulaCache(sheet, sheetName, r, productionOrderCol, poField);
    const rawPO = row[productionOrderCol];
    if (rawPO === "SCRAP") {
      skippedRows += 1;
      warnings.push(`${sheetName}!${poAddr}: excluded analyzer explicitly marked SCRAP in Production Order.`);
      continue;
    }
    const productionOrder = numberValue(rawPO, poField);
    if (productionOrder !== undefined && productionOrder < 0) {
      skippedRows += 1;
      continue;
    }

    if (serials.has(serial)) throw new Error(`Duplicate WIP serial found in workbook: ${serial}`);
    serials.add(serial);
    const pctField = (col: number, label: string) => `${label} for ${serial} at ${sheetName}!${XLSX.utils.encode_cell({ r, c: col })}`;
    const progressAt = (col: number, label: string) => {
      try {
        ensureFormulaCache(sheet, sheetName, r, col, pctField(col, label));
        return percent(row[col], pctField(col, label));
      } catch (error) {
        warnings.push(`${pctField(col, label)}: unavailable progress left unreported (${error instanceof Error ? error.message : "invalid value"}).`);
        return null;
      }
    };

    analyzers.push({
      serialNumber: serial,
      analyzerType: analyzerTypeFromSerial(serial),
      ...(productionOrder === undefined ? {} : {productionOrder}),
      cleaningPct: progressAt(cleanCol, "CleaningPct"),
      servicePct: progressAt(serviceCol, "ServicePct"),
      finalLinePct: progressAt(finalLineCol, "FinalLinePct"),
      releaseTestingPct: progressAt(releaseCol, "ReleasePct"),
      packagingPct: progressAt(packCol, "PackPct"),
    });
  }

  if (analyzers.length < 5) throw new Error(`Only ${analyzers.length} valid analyzer rows were found; import stopped safely.`);
  if (analyzers.length > 250) throw new Error("REM workbook exceeds the 250-analyzer import safety limit");
  return { analyzers, skippedRows, warnings };
}

function parseTracker(sheet: XLSX.WorkSheet, sheetName: string, year: number, warnings: string[]) {
  const rows = matrix(sheet);
  const headerIndex = rows.findIndex((row) => row.filter((value) => normalize(value) === "product").length >= 4);
  if (headerIndex < 0) throw new Error("REM Tracker product groups were not found");
  const header = rows[headerIndex].map(normalize);
  const starts = header.flatMap((value, index) => value === "product" ? [index] : []);
  if (starts.length < 4) throw new Error("REM Tracker is missing expected product groups");

  const trackerWeekly: TrackerWeeklyImportRow[] = [];
  const seen = new Set<string>();

  for (let groupIndex = 0; groupIndex < starts.length; groupIndex += 1) {
    const start = starts[groupIndex];
    const end = starts[groupIndex + 1] ?? header.length;
    const local = (label: string) => {
      const absolute = header.findIndex((value, index) => index >= start && index < end && value === label);
      return absolute >= 0 ? absolute : undefined;
    };
    const cols = {
      product: start,
      quarter: local("quarter"),
      week: local("week"),
      date: local("date"),
      plan: local("plan"),
      actual: local("actuals"),
      quarterPlan: local("quarter plan"),
      quarterActual: local("quarter actual"),
      totalPlan: local("total plan"),
      totalActual: local("total actuals"),
      weeklyForecast: local("wkly fc"),
      accumulatedForecast: local("accumulate fc"),
    };
    if (cols.week === undefined || cols.plan === undefined) continue;

    for (let r = headerIndex + 1; r < rows.length; r++) {
      const row = rows[r];
      if (cols.product >= 0) {
        const prodAddr = XLSX.utils.encode_cell({ r, c: cols.product });
        const prodField = `Tracker product at ${sheetName}!${prodAddr}`;
        ensureFormulaCache(sheet, sheetName, r, cols.product, prodField);
      }
      const product = canonicalProduct(row[cols.product]);
      if (!product) continue;
      const weekAddr = XLSX.utils.encode_cell({ r, c: cols.week });
      const weekField = `${product} week at ${sheetName}!${weekAddr}`;
      ensureFormulaCache(sheet, sheetName, r, cols.week, weekField);
      // Lenient discovery: footer/total labels are skipped, not rejected as malformed
      const week = numberValue(row[cols.week]);
      if (week === undefined || !Number.isInteger(week) || week < 1 || week > 53) continue;
      const planAddr = XLSX.utils.encode_cell({ r, c: cols.plan });
      const planField = `${product} week ${week} plan at ${sheetName}!${planAddr}`;
      ensureFormulaCache(sheet, sheetName, r, cols.plan, planField);
      const plan = nonNegative(row[cols.plan], planField, 100_000);
      if (plan === undefined) continue;
      const sourceKey = `${year}:tracker:${product}:${week}`;
      if (seen.has(sourceKey)) throw new Error(`Duplicate REM Tracker row: ${sourceKey}`);
      seen.add(sourceKey);
      if (cols.quarter !== undefined && cols.quarter >= 0) {
        const qAddr = XLSX.utils.encode_cell({ r, c: cols.quarter });
        ensureFormulaCache(sheet, sheetName, r, cols.quarter, `${product} quarter at ${sheetName}!${qAddr}`);
      }
      if (cols.date !== undefined && cols.date >= 0) {
        const dAddr = XLSX.utils.encode_cell({ r, c: cols.date });
        ensureFormulaCache(sheet, sheetName, r, cols.date, `Tracker date at ${sheetName}!${dAddr}`);
      }
      const rawQuarter = cols.quarter === undefined ? undefined : optionalText(row[cols.quarter], 8)?.toUpperCase();
      const quarter = rawQuarter && /^Q[1-4]$/.test(rawQuarter) ? rawQuarter : quarterFromWeek(week);
      const readNonNeg = (col: number | undefined, label: string, max: number) => {
        if (col === undefined) return undefined;
        const addr = XLSX.utils.encode_cell({ r, c: col });
        const field = `${sourceKey} ${label} at ${sheetName}!${addr}`;
        ensureFormulaCache(sheet, sheetName, r, col, field);
        return nonNegative(row[col], field, max);
      };
      // Actuals and forecasts are optional: a broken cell is left unreported and shown in the
      // preview, the same as analyzer progress, instead of blocking the whole workbook. Plan stays
      // required and still stops the import.
      // Only an Excel error cell is downgraded; out-of-range or non-numeric values still stop the import.
      const readOptional = (col: number | undefined, label: string, max: number) => {
        if (col === undefined) return undefined;
        const addr = XLSX.utils.encode_cell({ r, c: col });
        try {
          ensureFormulaCache(sheet, sheetName, r, col, `${sourceKey} ${label} at ${sheetName}!${addr}`);
        } catch (error) {
          warnings.push(`Tracker ${product} week ${week} ${label}: left unreported (${error instanceof Error ? error.message : "invalid value"}).`);
          return undefined;
        }
        return readNonNeg(col, label, max);
      };
      trackerWeekly.push({
        sourceKey,
        year,
        product,
        quarter,
        weekNumber: week,
        weekStart: cols.date === undefined ? undefined : toIsoDate(row[cols.date]),
        plan,
        actual: readOptional(cols.actual, "actual", 100_000),
        quarterPlan: readOptional(cols.quarterPlan, "quarterPlan", 1_000_000),
        quarterActual: readOptional(cols.quarterActual, "quarterActual", 1_000_000),
        totalPlan: readOptional(cols.totalPlan, "totalPlan", 1_000_000),
        totalActual: readOptional(cols.totalActual, "totalActual", 1_000_000),
        weeklyForecast: readOptional(cols.weeklyForecast, "weeklyForecast", 100_000),
        accumulatedForecast: readOptional(cols.accumulatedForecast, "accumulatedForecast", 1_000_000),
      });
    }
  }

  if (trackerWeekly.length < 40) throw new Error("REM Tracker did not contain enough authoritative weekly rows");

  const totals = new Map<string, { plan: number; actual: number; actualWeeks: number }>();
  for (const row of trackerWeekly) {
    const current = totals.get(row.product) ?? { plan: 0, actual: 0, actualWeeks: 0 };
    current.plan += row.plan;
    if (row.actual !== undefined) {
      current.actual += row.actual;
      current.actualWeeks += 1;
    }
    totals.set(row.product, current);
  }
  const targets: TargetImportRow[] = Array.from(totals.entries()).map(([product, values]) => ({
    sourceKey: `${year}:target:${product}`,
    year,
    targetType: `${product}_ANNUAL_PLAN`,
    targetValue: values.plan,
    actualValue: values.actual,
    data: { product, actualWeeks: values.actualWeeks, source: "Tracker" },
  }));
  return { trackerWeekly, targets };
}

function parseBuildPlan(sheet: XLSX.WorkSheet, sheetName: string, year: number) {
  const rows = matrix(sheet);
  const headerIndex = rows.findIndex((row) => {
    const cells = row.map(normalize);
    return cells.includes("week") && cells.includes("3600") && cells.includes("5600") && cells.includes("7600") && cells.includes("head count");
  });
  if (headerIndex < 0) throw new Error("REM Build Plan headers were not found");

  const headings = rows[headerIndex].map(normalize);
  const mapping: Record<string, [string, number?]> = {
    B:["week"], D:["3600",0], E:["5600",0], F:["7600",0], G:["vision",0], H:["electrometer",0], I:["ir",0], J:["total"],
    K:["meets"], L:["exceeds"], M:["capacity"], N:["cap delta"], O:["head count"], P:["onboarding"], Q:["in-training (50%)"], R:["holidays"], S:["pto days"],
    U:["3600",1], V:["5600",1], W:["7600",1], X:["vs plan",0], Y:["qtd cumulative vs plan",0], Z:["wip mon"], AA:["clean"], AB:["service",0], AC:["final"], AD:["release"], AE:["pack",0], AF:["qc"], AG:["fg waiting to ship",0],
    AI:["vision",1], AJ:["vs plan",1], AK:["qtd cumulative vs plan",1], AL:["service",1], AM:["final line"], AN:["pack",1], AO:["fg waiting to ship",1],
    AQ:["electrometer",1], AR:["elec vs plan"], AS:["qtd cumulative vs plan",2], AT:["vs fc",0], AU:["ir",1], AV:["ir vs plan"], AW:["qtd cumulative vs plan",3], AX:["vs fc",1], AY:["elec wip"], AZ:["ir wip"], BA:["fg waiting to ship",2],
    BF:["3600",2], BG:["5600",2], BH:["7600",2], BI:["vision",2], BJ:["lvcc"],
  };
  const groupTitles = (rows[headerIndex - 1] ?? []).map(normalize);
  const deliveryStart = groupTitles.findIndex(label => label === "delivery");
  const actualStart = groupTitles.findIndex(label => /prod.*actual/.test(label));
  const planningStart = groupTitles.findIndex(label => /fte hours.*planning/.test(label));
  const groupStarts = [deliveryStart, actualStart, planningStart].filter(index => index >= 0).sort((a,b)=>a-b);
  const groupOf: Record<string, number> = Object.fromEntries([
    ...["D","E","F","G","H","I","J"].map(key=>[key,deliveryStart]),
    ...["U","V","W","AI","AQ","AU"].map(key=>[key,actualStart]),
    ...["BF","BG","BH","BI","BJ"].map(key=>[key,planningStart]),
  ]);
  const canonical = (label: string) => label.replace(/\s*\(j\d+p?\)/g, "").replace(/[\\]+$/, "").trim();
  const col = (letters: string) => {
    const week = headings.indexOf("week");
    if (letters === "A") return headings.includes("quarter") ? headings.indexOf("quarter") : week - 1;
    if (letters === "C") return headings.includes("date") ? headings.indexOf("date") : week + 1;
    const spec = mapping[letters];
    if (!spec) return -1;
    const matches = headings.flatMap((label,index) => canonical(label) === spec[0] ? [index] : []);
    const start = groupOf[letters];
    if (start !== undefined && start >= 0) {
      const end = groupStarts.find(index => index > start) ?? headings.length;
      const inGroup = matches.filter(index => index >= start && index < end);
      if (inGroup.length > 1) throw new Error(`Ambiguous Build Plan ${spec[0]} in ${sheetName}`);
      return inGroup[0] ?? -1;
    }
    return matches[spec[1] ?? 0] ?? -1;
  };
  const buildPlan: BuildPlanImportRow[] = [];
  const seen = new Set<string>();

  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    const weekColIdx = col("B");
    const weekAddr = XLSX.utils.encode_cell({ r, c: weekColIdx });
    const weekField = `Build Plan week at ${sheetName}!${weekAddr}`;
    ensureFormulaCache(sheet, sheetName, r, weekColIdx, weekField);
    const week = numberValue(row[weekColIdx]);
    if (week === undefined || !Number.isInteger(week) || week < 1 || week > 53) continue;
    ensureFormulaCache(sheet, sheetName, r, col("A"), "Build Plan quarter");
    ensureFormulaCache(sheet, sheetName, r, col("C"), "Build Plan date");
    const quarterRaw = optionalText(row[col("A")], 8)?.toUpperCase();
    const quarter = quarterRaw && /^Q[1-4]$/.test(quarterRaw) ? quarterRaw : quarterFromWeek(week);
    const sourceKey = `${year}:build-plan:${week}`;
    if (seen.has(sourceKey)) throw new Error(`Duplicate REM Build Plan week: ${week}`);
    seen.add(sourceKey);
    const nAt = (letters: string, label: string, max = 1_000_000) => {
      const c = col(letters);
      if (c < 0) return undefined;
      const addr = XLSX.utils.encode_cell({ r, c });
      const field = `${label} at ${sheetName}!${addr}`;
      ensureFormulaCache(sheet, sheetName, r, c, field);
      return nonNegative(row[c], field, max);
    };
    const signedAt = (letters: string, label: string) => {
      const c = col(letters);
      if (c < 0) return undefined;
      const addr = XLSX.utils.encode_cell({ r, c });
      const field = `${label} at ${sheetName}!${addr}`;
      ensureFormulaCache(sheet, sheetName, r, c, field);
      return numberValue(row[c], field);
    };
    const data: Record<string, unknown> = {
      sourceKey,
      year,
      quarter,
      weekNumber: week,
      weekStart: toIsoDate(row[col("C")]),
      delivery: {
        analyzer3600: nAt("D", `${sourceKey} delivery 3600`, 10_000),
        analyzer5600: nAt("E", `${sourceKey} delivery 5600`, 10_000),
        analyzer7600: nAt("F", `${sourceKey} delivery 7600`, 10_000),
        vision: nAt("G", `${sourceKey} delivery VISION`, 10_000),
        electrometer: nAt("H", `${sourceKey} delivery electrometer`, 10_000),
        irWash: nAt("I", `${sourceKey} delivery IR`, 10_000),
        total: nAt("J", `${sourceKey} delivery total`, 50_000),
      },
      capacity: {
        meets: nAt("K", `${sourceKey} meets`, 100_000),
        exceeds: nAt("L", `${sourceKey} exceeds`, 100_000),
        capacity: nAt("M", `${sourceKey} capacity`, 100_000),
        delta: signedAt("N", `${sourceKey} delta`),
        headCount: nAt("O", `${sourceKey} headcount`, 1_000),
        onboarding: nAt("P", `${sourceKey} onboarding`, 1_000),
        inTraining: nAt("Q", `${sourceKey} in-training`, 1_000),
        holidays: nAt("R", `${sourceKey} holidays`, 1_000),
        ptoDays: nAt("S", `${sourceKey} PTO`, 10_000),
      },
      actuals: {
        analyzer3600: nAt("U", `${sourceKey} actual 3600`, 10_000),
        analyzer5600: nAt("V", `${sourceKey} actual 5600`, 10_000),
        analyzer7600: nAt("W", `${sourceKey} actual 7600`, 10_000),
        vitrosVsPlan: signedAt("X", `${sourceKey} vitrosVsPlan`),
        vitrosQuarterDelta: signedAt("Y", `${sourceKey} vitrosQuarterDelta`),
        vitrosWipMonday: nAt("Z", `${sourceKey} VITROS WIP`, 100_000),
        clean: nAt("AA", `${sourceKey} clean`, 100_000),
        service: nAt("AB", `${sourceKey} service`, 100_000),
        finalLine: nAt("AC", `${sourceKey} final`, 100_000),
        release: nAt("AD", `${sourceKey} release`, 100_000),
        pack: nAt("AE", `${sourceKey} pack`, 100_000),
        qc: nAt("AF", `${sourceKey} QC`, 100_000),
        finishedGoods: nAt("AG", `${sourceKey} FG`, 100_000),
        vision: nAt("AI", `${sourceKey} VISION`, 10_000),
        visionVsPlan: signedAt("AJ", `${sourceKey} visionVsPlan`),
        visionQuarterDelta: signedAt("AK", `${sourceKey} visionQuarterDelta`),
        visionService: nAt("AL", `${sourceKey} VISION service`, 100_000),
        visionFinalLine: nAt("AM", `${sourceKey} VISION final`, 100_000),
        visionPack: nAt("AN", `${sourceKey} VISION pack`, 100_000),
        visionFinishedGoods: nAt("AO", `${sourceKey} VISION FG`, 100_000),
        electrometer: nAt("AQ", `${sourceKey} electrometer`, 10_000),
        electrometerVsPlan: signedAt("AR", `${sourceKey} electrometerVsPlan`),
        electrometerQuarterDelta: signedAt("AS", `${sourceKey} electrometerQuarterDelta`),
        electrometerVsForecast: signedAt("AT", `${sourceKey} electrometerVsForecast`),
        irWash: nAt("AU", `${sourceKey} IR`, 10_000),
        irVsPlan: signedAt("AV", `${sourceKey} irVsPlan`),
        irQuarterDelta: signedAt("AW", `${sourceKey} irQuarterDelta`),
        irVsForecast: signedAt("AX", `${sourceKey} irVsForecast`),
        electrometerWip: nAt("AY", `${sourceKey} electrometer WIP`, 100_000),
        irWip: nAt("AZ", `${sourceKey} IR WIP`, 100_000),
        lvccFinishedGoods: nAt("BA", `${sourceKey} LVCC FG`, 100_000),
      },
      planningHours: {
        analyzer3600: nAt("BF", `${sourceKey} planning 3600`, 1_000),
        analyzer5600: nAt("BG", `${sourceKey} planning 5600`, 1_000),
        analyzer7600: nAt("BH", `${sourceKey} planning 7600`, 1_000),
        vision: nAt("BI", `${sourceKey} planning VISION`, 1_000),
        lvcc: nAt("BJ", `${sourceKey} planning LVCC`, 1_000),
      },
    };
    buildPlan.push({ sourceKey, year, quarter, weekNumber: week, weekStart: toIsoDate(row[col("C")]), data });
  }
  if (buildPlan.length < 20) throw new Error("REM Build Plan did not contain enough authoritative weekly rows");
  return buildPlan;
}

function parseStaff(sheet: XLSX.WorkSheet, sheetName: string, year: number) {
  const rows = matrix(sheet);
  const headerIndex = rows.findIndex((row) => {
    const cells = row.map(normalize);
    return cells.includes("wwid") && cells.includes("name") && cells.includes("role") && cells.includes("fte") && cells.includes("cleaning") && cells.includes("dhr");
  });
  if (headerIndex < 0) throw new Error("REM Staff headers were not found");
  const header = rows[headerIndex].map(normalize);
  const idx = (label: string) => header.indexOf(normalize(label));
  const staff: StaffImportRow[] = [];
  const seen = new Set<string>();
  const skillLabels = ["Cleaning", "Service", "Final Line", "Release/Clean", "Pack", "Troubleshoot", "DHR", "SOF/Parts", "VISION", "LVCC"];

  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    ensureFormulaCache(sheet, sheetName, r, idx("WWID"), "Staff WWID");
    ensureFormulaCache(sheet, sheetName, r, idx("Name"), "Staff name");
    const wwid = String(row[idx("WWID")] ?? "").trim();
    const name = optionalText(row[idx("Name")], 160);
    if (!wwid || !/^\d{6,12}$/.test(wwid) || !name) continue;
    for (const label of [...skillLabels, "Role", "Started", "Complete after", "Training Unitl", "Comment", "Required/Optional", "FE online", "FE Classroom"]) {
      ensureFormulaCache(sheet, sheetName, r, idx(label), `Staff ${label}`);
    }
    const sourceKey = `${year}:staff:${wwid}`;
    if (seen.has(sourceKey)) throw new Error(`Duplicate REM staff WWID: ${wwid}`);
    seen.add(sourceKey);
    const skills: Record<string, string> = {};
    for (const label of skillLabels) {
      const value = optionalText(row[idx(label)], 80);
      if (value) skills[label] = value;
    }
    const certifications: Record<string, string> = {};
    for (const [key, label] of [["requiredOptional", "Required/Optional"], ["feOnline", "FE online"], ["feClassroom", "FE Classroom"]] as const) {
      const value = optionalText(row[idx(label)], 300);
      if (value) certifications[key] = value;
    }
    const fteCol = idx("FTE");
    if (fteCol >= 0) {
      const fteField = `${sourceKey} FTE at ${sheetName}!${XLSX.utils.encode_cell({ r, c: fteCol })}`;
      ensureFormulaCache(sheet, sheetName, r, fteCol, fteField);
    }
    staff.push({
      sourceKey,
      year,
      wwid,
      name,
      role: optionalText(row[idx("Role")], 120),
      started: optionalText(row[idx("Started")], 80) ?? toIsoDate(row[idx("Started")]),
      completeAfter: toIsoDate(row[idx("Complete after")]) ?? optionalText(row[idx("Complete after")], 80),
      fte: fteCol >= 0 ? nonNegative(row[fteCol], `${sourceKey} FTE at ${sheetName}!${XLSX.utils.encode_cell({ r, c: fteCol })}`, 5) : undefined,
      trainingUntil: optionalText(row[idx("Training Unitl")], 80),
      skills,
      certifications,
      comment: optionalText(row[idx("Comment")], 1_000),
    });
  }
  if (staff.length < 5) throw new Error("REM Staff sheet did not contain enough recognized people");
  return staff;
}

function parseWeeklyNotes(sheet: XLSX.WorkSheet, sheetName: string, year: number) {
  const rows = matrix(sheet);
  const headerIndex = rows.findIndex((row) => row.some((value) => normalize(value) === "week"));
  if (headerIndex < 0) throw new Error("REM Notes week column was not found");
  const header = rows[headerIndex].map(normalize);
  const weekCol = header.indexOf("week");
  const productHeaders = header.some(x => canonicalProduct(x)) ? header : (rows[headerIndex - 1] ?? []).map(normalize);
  const productCol = (product: string) => productHeaders.findIndex(label => canonicalProduct(label) === product);
  const quarterCol = header.includes("quarter") ? header.indexOf("quarter") : weekCol - 1;
  const dateCol = header.includes("date") ? header.indexOf("date") : weekCol + 1;
  const columns = [quarterCol,dateCol,productCol("VITROS"),productCol("VISION"),productCol("LVCC_ELECTROMETER"),productCol("LVCC_IR_WASH")];
  const weeklyNotes: WeeklyNoteImportRow[] = [];
  const seen = new Set<string>();

  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    const weekField = `Notes week at ${sheetName}!${XLSX.utils.encode_cell({ r, c: weekCol })}`;
    ensureFormulaCache(sheet, sheetName, r, weekCol, weekField);
    const week = numberValue(row[weekCol]);
    if (week === undefined || !Number.isInteger(week) || week < 1 || week > 53) continue;
    for (const c of columns) {
      ensureFormulaCache(sheet, sheetName, r, c, "Weekly note");
    }
    const quarterRaw = optionalText(row[quarterCol], 8)?.toUpperCase();
    const quarter = quarterRaw && /^Q[1-4]$/.test(quarterRaw) ? quarterRaw : quarterFromWeek(week);
    const notes = {
      vitros: optionalText(row[productCol("VITROS")], 10_000),
      vision: optionalText(row[productCol("VISION")], 10_000),
      lvccElectrometer: optionalText(row[productCol("LVCC_ELECTROMETER")], 10_000),
      lvccIrWash: optionalText(row[productCol("LVCC_IR_WASH")], 10_000),
    };
    if (!Object.values(notes).some(Boolean)) continue;
    const sourceKey = `${year}:notes:${week}`;
    if (seen.has(sourceKey)) throw new Error(`Duplicate REM Notes week: ${week}`);
    seen.add(sourceKey);
    weeklyNotes.push({ sourceKey, year, weekStart: toIsoDate(row[dateCol]), weekNumber: week, quarter, notes });
  }
  return weeklyNotes;
}

export function parseAuthoritativeRemWorkbook(
  fileName: string,
  fileHash: string,
  workbook: XLSX.WorkBook,
): AuthoritativeRemImportPreview {
  const resolve = (name: string, signature: (row: unknown[]) => boolean) => {
    const named = workbook.SheetNames.filter(n => normalize(n) === name);
    if (named.length === 1 && matrix(workbook.Sheets[named[0]]).slice(0,100).some(signature)) return named[0];
    const matches = workbook.SheetNames.filter(n => matrix(workbook.Sheets[n]).slice(0,100).some(signature));
    if (matches.length !== 1) throw new Error(`REM ${name}: ${matches.length ? "ambiguous worksheet role" : "required internal headers missing"}`);
    return matches[0];
  };
  const has = (row: unknown[], labels: string[]) => labels.every(label => row.map(normalize).includes(label));
  const planYear = inferPlanYear(workbook);
  const wip = latestVitrosWip(workbook);
  const trackerSheet = resolve("tracker", row => row.filter(x => normalize(x) === "product").length >= 4);
  const buildPlanSheet = resolve("build plan", row => has(row,["week","3600","5600","7600","head count"]));
  const staffSheet = resolve("staff", row => has(row,["wwid","name","role","fte","cleaning","dhr"]));
  const notesSheet = resolve("notes - issues", row => has(row,["week"]) && !has(row,["product"]) && !has(row,["3600"]) && !has(row,["total"]) && row.filter(x => !isBlank(x)).length <= 8);
  const importedSheets = [trackerSheet, buildPlanSheet, staffSheet, notesSheet, wip.name];
  const recognizedSheets = [...importedSheets];
  const unimportedSheets = workbook.SheetNames.filter((name) => !importedSheets.includes(name));

  const { analyzers, skippedRows, warnings } = parseAnalyzers(workbook.Sheets[wip.name], wip.name);
  const { trackerWeekly, targets } = parseTracker(workbook.Sheets[trackerSheet], trackerSheet, planYear, warnings);
  const buildPlan = parseBuildPlan(workbook.Sheets[buildPlanSheet], buildPlanSheet, planYear);
  const staff = parseStaff(workbook.Sheets[staffSheet], staffSheet, planYear);
  const weeklyNotes = parseWeeklyNotes(workbook.Sheets[notesSheet], notesSheet, planYear);

  return {
    fileName,
    fileHash,
    planYear,
    sourceSheet: wip.name,
    sourceWeek: wip.week,
    analyzers,
    trackerWeekly,
    buildPlan,
    staff,
    weeklyNotes,
    targets,
    skippedRows,
    warnings,
    recognizedSheets,
    importedSheets,
    unimportedSheets,
  };
}
