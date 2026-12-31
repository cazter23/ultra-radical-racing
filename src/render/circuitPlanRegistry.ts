// Strictly Node-safe registry of per-circuit city planning plugins.
// Each plugin hooks into `planNetworkCity` without importing Three.js or DOM globals.
import type { CityDecorator, DistrictPass } from '../track/route';
import type { Ctx, NetworkCityPlanOptions } from './cityPlanning';
import { applyArashiDistrictPass, pruneArashiProps } from './districtPasses/arashiPlan';
import { applyKazanDistrictPass, pruneKazanProps } from './districtPasses/kazanPlan';
import { applyKuroganeDistrictPass, pruneKuroganeProps } from './districtPasses/kuroganePlan';
import { applyMinatoDistrictPass, pruneMinatoProps } from './districtPasses/minatoPlan';
import { applySakuragiDistrictPass, pruneSakuragiProps } from './districtPasses/sakuragiPlan';
import { shinkaiDistrictPasses } from './districtPasses/shinkaiPlan';
import { applyTatsumiDistrictPass, pruneTatsumiProps } from './districtPasses/tatsumiPlan';
import { applyYotsubaDistrictPass, pruneYotsubaProps } from './districtPasses/yotsubaPlan';

export interface DistrictPassPipeline {
  readonly shoppingAt: (ctx: Ctx, x: number, z: number) => boolean;
  readonly rebuiltAt: (ctx: Ctx, x: number, z: number, radius: number) => DistrictPass | undefined;
  /** Capture pre-building occupancy and return the pass to run after the baseline street rows. */
  readonly prepare: (ctx: Ctx, options: NetworkCityPlanOptions) => ((dressStreets: () => void) => void) | undefined;
}

export interface CircuitPlanPlugin {
  readonly id: CityDecorator;
  /** Suppress guessed overheads/tunnels when the circuit authors its own infrastructure. */
  readonly skipGuessedInfra?: boolean;
  readonly applyDistrictPass?: (ctx: Ctx) => void;
  readonly districtPasses?: DistrictPassPipeline;
  readonly pruneProps?: (ctx: Ctx) => void;
}

export const CIRCUIT_PLAN_PLUGINS: Readonly<Record<CityDecorator, CircuitPlanPlugin>> = {
  'shinkai-bay': {
    id: 'shinkai-bay',
    districtPasses: shinkaiDistrictPasses,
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

export function getDistrictPassPipeline(plugin: CircuitPlanPlugin | undefined, hasAuthoredPasses: boolean) {
  // Explicit per-edge tags can reuse the original Shinkai passes on custom routes.
  return plugin?.districtPasses ?? (hasAuthoredPasses ? shinkaiDistrictPasses : undefined);
}
