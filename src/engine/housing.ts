import type { HousingCosts, SimConfig, SimState } from "./types";

export function housingCosts(state: SimState, config: SimConfig): HousingCosts {
  return state.reviewedHousing ?? config.founder;
}
