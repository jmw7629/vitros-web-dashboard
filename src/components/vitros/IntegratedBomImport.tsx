import { useState } from "react";
import { useConfig } from "../../hooks/useConfig";
import { useConvexData } from "../../hooks/useConvexData";
import { BomImportDialog } from "./BomImportDialog";
import { KitBomImportDialog } from "./KitBomImportDialog";
import { WebCard, theme } from "./SharedComponents";

/**
 * Handles an Integrated BOM chosen on the REM import screen: opens the stocking-plan
 * review, then the kit review, with the file already loaded. Inventory data only.
 */
export function IntegratedBomImport({ file }: { file: File }) {
  const inventory = useConvexData();
  const { get } = useConfig();
  const [step, setStep] = useState<"stock" | "kits" | null>("stock");
  const button = "flex-1 min-h-11 px-4 py-2.5 rounded-xl text-sm font-bold text-white";

  return (
    <>
      <WebCard className="p-4 space-y-3">
        <div role="status">
          <h3 className="text-sm font-bold" style={{ color: theme.textPrimary }}>Integrated BOM recognized</h3>
          <p className="text-sm mt-1" style={{ color: theme.textSecondary }}>
            {file.name} updates the stocking plan and the kits. Review and apply each one. REM production data comes from the Production Plan workbook.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <button type="button" onClick={() => setStep("stock")} className={button} style={{ backgroundColor: "#6366f1" }}>1. Stocking plan</button>
          <button type="button" onClick={() => setStep("kits")} className={button} style={{ backgroundColor: "#6366f1" }}>2. Kits</button>
        </div>
      </WebCard>
      {step === "stock" && (
        <BomImportDialog initialFile={file} parts={inventory.parts} defaultPartType={get<string>("defaults.partType") ?? "Required"} createPart={inventory.createPart} onDone={() => inventory.refresh()} onClose={() => setStep(null)} />
      )}
      {step === "kits" && (
        <KitBomImportDialog initialFile={file} kits={inventory.kits} onDone={() => inventory.refresh()} onClose={() => setStep(null)} />
      )}
    </>
  );
}
