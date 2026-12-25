// Strictly Node-safe registry of per-circuit city planning plugins.
// Each plugin hooks into `planNetworkCity` without importing Three.js or DOM globals.
import type { CityDecorator } from '../track/route';
import type { Ctx } from './cityPlanning';
import { applyArashiDistrictPass, pruneArashiProps } from './districtPasses/arashiPlan';
import { applyKazanDistrictPass, pruneKazanProps } from './districtPasses/kazanPlan';
import { applyKuroganeDistrictPass, pruneKuroganeProps } from './districtPasses/kuroganePlan';
import { applyMinatoDistrictPass, pruneMinatoProps } from './districtPasses/minatoPlan';
import { applySakuragiDistrictPass, pruneSakuragiProps } from './districtPasses/sakuragiPlan';
import { applyTatsumiDistrictPass, pruneTatsumiProps } from './districtPasses/tatsumiPlan';
import { applyYotsubaDistrictPass, pruneYotsubaProps } from './districtPasses/yotsubaPlan';

export interface CircuitPlanPlugin {
  readonly id: CityDecorator;
  /** Suppress guessed overheads/tunnels when the circuit authors its own infrastructure. */
  readonly skipGuessedInfra?: boolean;
  readonly applyDistrictPass?: (ctx: Ctx) => void;
  readonly pruneProps?: (ctx: Ctx) => void;
}

export const CIRCUIT_PLAN_PLUGINS: Readonly<Record<CityDecorator, CircuitPlanPlugin>> = {
  // Shinkai Bay keeps its original `DISTRICT_PASSES` pipeline intact in `cityPlan.ts`.
  'shinkai-bay': {
    id: 'shinkai-bay',
  },
  'kurogane-ridge': {
    id: 'kurogane-ridge',
    skipGuessedInfra: true,
    applyDistrictPass: applyKuroganeDistrictPass,
    pruneProps: pruneKuroganeProps,
  },
  'minato-interchange': {
    id: 'minato-interchange',
    skipGuessedInfra: true,
    applyDistrictPass: applyMinatoDistrictPass,
    pruneProps: pruneMinatoProps,
  },
  'arashi-dam': {
    id: 'arashi-dam',
    skipGuessedInfra: true,
    applyDistrictPass: applyArashiDistrictPass,
    pruneProps: pruneArashiProps,
  },
  'yotsuba-metro': {
    id: 'yotsuba-metro',
    skipGuessedInfra: true,
    applyDistrictPass: applyYotsubaDistrictPass,
    pruneProps: pruneYotsubaProps,
  },
  'tatsumi-wangan': {
    id: 'tatsumi-wangan',
    applyDistrictPass: applyTatsumiDistrictPass,
    pruneProps: pruneTatsumiProps,
  },
  'sakuragi-canal': {
    id: 'sakuragi-canal',
    skipGuessedInfra: true,
    applyDistrictPass: applySakuragiDistrictPass,
    pruneProps: pruneSakuragiProps,
  },
  'kazan-steelworks': {
    id: 'kazan-steelworks',
    skipGuessedInfra: true,
    applyDistrictPass: applyKazanDistrictPass,
    pruneProps: pruneKazanProps,
  },
};

export function getCircuitPlanPlugin(id: CityDecorator | undefined): CircuitPlanPlugin | undefined {
  return id && Object.hasOwn(CIRCUIT_PLAN_PLUGINS, id) ? CIRCUIT_PLAN_PLUGINS[id] : undefined;
}
