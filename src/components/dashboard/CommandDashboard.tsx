"use client";

import { useMemo } from "react";
import { AlertTriangle, ArrowLeftRight, Building2, Clock, Layers } from "lucide-react";
import { AiDecisionCard } from "@/components/dashboard/AiDecisionCard";
import { ExpirySummaryPanel } from "@/components/dashboard/ExpirySummaryPanel";
import { FacilityOverviewPanel } from "@/components/dashboard/FacilityOverviewPanel";
import { RedistributionPreviewPanel } from "@/components/dashboard/RedistributionPreviewPanel";
import { StockoutForecastPanel } from "@/components/dashboard/StockoutForecastPanel";
import { SupplyImpactPanel } from "@/components/dashboard/SupplyImpactPanel";
import type { ActiveTab } from "@/components/layout/HeaderBar";
import { KpiCard } from "@/components/shared/KpiCard";
import type { SupplyIntelligenceSnapshot } from "@/types/supply";

interface CommandDashboardProps {
  snapshot: SupplyIntelligenceSnapshot;
  selectedFacilityId: string;
  demandMultiplier: number;
  leadTimeExtraDays?: number;
  approvedTransferIds: string[];
  rejectedTransferIds: string[];
  onApproveTransfer: (id: string) => void;
  onRejectTransfer: (id: string) => void;
  onNavigate: (tab: ActiveTab) => void;
}

/**
 * Primary executive Command Dashboard combining top KPIs, predictive stockout
 * charts, facility overview, AI Decision Centre, FEFO expiry summary,
 * redistribution preview, and supply impact metrics.
 */
export function CommandDashboard({
  snapshot,
  selectedFacilityId,
  demandMultiplier,
  leadTimeExtraDays = 0,
  approvedTransferIds,
  rejectedTransferIds,
  onApproveTransfer,
  onRejectTransfer,
  onNavigate,
}: CommandDashboardProps) {
  const {
    displayKpis,
    approvedSet,
    rejectedSet,
    visibleAssessments,
    wastageExposure,
    visibleProposals,
    stockoutsMitigatedCount,
    procurementOnlyShortageCount,
    totalWastageUnitsPreventable,
  } = useMemo(() => {
    const approved = new Set(approvedTransferIds);
    const rejected = new Set(rejectedTransferIds);
    const isScoped = selectedFacilityId !== "all";

    const assessments = isScoped
      ? snapshot.stockoutAssessments.filter((a) => a.facilityId === selectedFacilityId)
      : snapshot.stockoutAssessments;

    const expiry = snapshot.expirySummaries
      .filter(
        (e) =>
          (!isScoped || e.facilityId === selectedFacilityId) &&
          (e.expiringWithin30DaysQuantity > 0 || e.expiredQuantity > 0),
      )
      .sort((a, b) => b.estimatedWastageQuantity - a.estimatedWastageQuantity);

    const proposals = isScoped
      ? snapshot.redistributionProposals.filter(
          (p) =>
            p.sourceFacilityId === selectedFacilityId ||
            p.destinationFacilityId === selectedFacilityId,
        )
      : snapshot.redistributionProposals;

    const activeProposals = proposals.filter((p) => !rejected.has(p.id));
    const mitigatedKeys = new Set(
      activeProposals
        .filter(
          (p) =>
            (p.recipientRiskBefore === "critical" || p.recipientRiskBefore === "high") &&
            (p.recipientRiskAfter === "moderate" || p.recipientRiskAfter === "healthy"),
        )
        .map((p) => `${p.destinationFacilityId}::${p.medicineId}`),
    );
    const mitigated = mitigatedKeys.size;

    const procurementKeys = new Set(
      snapshot.procurementRecommendations
        .filter((o) => !isScoped || o.facilityId === selectedFacilityId)
        .map((o) => `${o.facilityId}::${o.medicineId}`),
    );

    // Conservative count of critical/high lines still unresolved by active transfers that have an external PO
    let procurementOnlyCount = 0;
    for (const item of assessments) {
      if (item.riskLevel !== "critical" && item.riskLevel !== "high") continue;
      const key = `${item.facilityId}::${item.medicineId}`;
      if (!mitigatedKeys.has(key) && procurementKeys.has(key)) {
        procurementOnlyCount += 1;
      }
    }

    const wastageSaved = activeProposals.reduce((s, p) => s + p.wastagePreventedUnits, 0);

    let scopedKpis = snapshot.kpis;
    if (isScoped) {
      let criticalCount = 0;
      const riskMedicines = new Set<string>();
      for (const item of assessments) {
        if (item.riskLevel === "critical") {
          criticalCount += 1;
          riskMedicines.add(item.medicineId);
        } else if (item.riskLevel === "high") {
          riskMedicines.add(item.medicineId);
        }
      }

      const expMedicines = new Set<string>();
      let wastageUnits = 0;
      for (const item of expiry) {
        wastageUnits += item.estimatedWastageQuantity;
        expMedicines.add(item.medicineId);
      }

      let transferUnits = 0;
      let protectedValue = 0;
      for (const proposal of activeProposals) {
        transferUnits += proposal.recommendedQuantity;
        protectedValue += proposal.estimatedValueSavedUsd;
      }

      const procurementCount = snapshot.procurementRecommendations.filter(
        (o) => o.facilityId === selectedFacilityId,
      ).length;

      scopedKpis = {
        totalMedicinesTracked: assessments.length,
        facilitiesConnected: 1,
        medicinesAtStockoutRisk: riskMedicines.size,
        criticalStockoutCount: criticalCount,
        medicinesExpiringSoon: expMedicines.size,
        totalPotentialWastageUnits: wastageUnits,
        suggestedTransfersCount: activeProposals.length,
        totalTransferUnits: transferUnits,
        procurementOrdersRequired: procurementCount,
        estimatedValueProtectedUsd: Math.round(protectedValue * 100) / 100,
      };
    }

    return {
      displayKpis: scopedKpis,
      approvedSet: approved,
      rejectedSet: rejected,
      visibleAssessments: assessments,
      wastageExposure: expiry,
      visibleProposals: proposals,
      stockoutsMitigatedCount: mitigated,
      procurementOnlyShortageCount: procurementOnlyCount,
      totalWastageUnitsPreventable: wastageSaved,
    };
  }, [snapshot, selectedFacilityId, approvedTransferIds, rejectedTransferIds]);

  return (
    <div className="space-y-6">
      <section aria-label="Key Supply Chain Metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard
          label="Medicines Tracked"
          value={displayKpis.totalMedicinesTracked}
          subtext="Essential medicine lines monitored"
          icon={Layers}
          accent="blue"
        />
        <KpiCard
          label="Facilities Connected"
          value={displayKpis.facilitiesConnected}
          subtext={
            selectedFacilityId === "all"
              ? "Regional hospital & clinic network"
              : "Scoped to selected facility"
          }
          icon={Building2}
          accent="emerald"
        />
        <KpiCard
          label="At Stockout Risk"
          value={displayKpis.medicinesAtStockoutRisk}
          subtext={`${displayKpis.criticalStockoutCount} critical facility line(s) ≤3d`}
          icon={AlertTriangle}
          accent="red"
        />
        <KpiCard
          label="Expiring Soon"
          value={displayKpis.medicinesExpiringSoon}
          subtext={`${displayKpis.totalPotentialWastageUnits.toLocaleString()} units at wastage risk`}
          icon={Clock}
          accent="amber"
        />
        <KpiCard
          label="Suggested Transfers"
          value={displayKpis.suggestedTransfersCount}
          subtext={`${displayKpis.totalTransferUnits.toLocaleString()} units transferable safely`}
          icon={ArrowLeftRight}
          accent="purple"
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <StockoutForecastPanel
          medicines={snapshot.medicines}
          visibleAssessments={visibleAssessments}
          onNavigate={onNavigate}
        />
        <FacilityOverviewPanel
          facilityOverviews={snapshot.facilityOverviews}
          selectedFacilityId={selectedFacilityId}
        />
      </div>

      <AiDecisionCard
        scenarioId={snapshot.scenario.id}
        facilityId={selectedFacilityId}
        demandMultiplier={demandMultiplier}
        leadTimeExtraDays={leadTimeExtraDays}
        approvedTransferIds={approvedTransferIds}
        rejectedTransferIds={rejectedTransferIds}
        deterministicSummary={snapshot.deterministicSummary}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <ExpirySummaryPanel wastageExposure={wastageExposure} onNavigate={onNavigate} />
        <RedistributionPreviewPanel
          visibleProposals={visibleProposals}
          approvedSet={approvedSet}
          rejectedSet={rejectedSet}
          onApproveTransfer={onApproveTransfer}
          onRejectTransfer={onRejectTransfer}
          onNavigate={onNavigate}
        />
        <SupplyImpactPanel
          kpis={displayKpis}
          stockoutsMitigatedCount={stockoutsMitigatedCount}
          procurementOnlyShortageCount={procurementOnlyShortageCount}
          totalWastageUnitsPreventable={totalWastageUnitsPreventable}
          onNavigate={onNavigate}
        />
      </div>
    </div>
  );
}
