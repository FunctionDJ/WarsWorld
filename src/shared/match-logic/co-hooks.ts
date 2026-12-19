import { ok, type Result } from "neverthrow";
import type { MatchWrapper } from "shared/wrappers/match";
import type { Unit } from "shared/wrappers/unit";
import type { RO } from "shared/ww-readonly";
import {
	hooksStateError,
	type HooksStateError,
	type IllegalActionError,
	type InvalidStateError,
} from "./logic-errors";

export type CombatProperties = Readonly<{
	attacker: Unit;
	defender: Unit;
}>;

export type HookReturnValue = Result<
	number | undefined | void,
	InvalidStateError | IllegalActionError
>;

export interface Hooks {
	buildCost: (baseBuildCost: number, match: RO<MatchWrapper>) => number | undefined | void;
	movementCost: (baseMovementCost: number, unit: RO<Unit>) => HookReturnValue;
	movementPoints: (baseMovementPoints: number, unit: RO<Unit>) => HookReturnValue;

	attackRange: (baseRange: number, attacker: RO<Unit>) => number | undefined | void;

	terrainStars: (baseTerrainStars: number, combatProperties: CombatProperties) => HookReturnValue;

	attack: (combatProperties: CombatProperties) => HookReturnValue;
	defense: (combatProperties: CombatProperties) => HookReturnValue;

	maxGoodLuck: (combatProperties: CombatProperties) => HookReturnValue;
	maxBadLuck: (combatProperties: CombatProperties) => HookReturnValue;
}

export const hookResultOr = ({
	fallback,
	hookResult,
}: {
	fallback: number;
	// in this case we want to force users of this function to specify the hookResults property
	// eslint-disable-next-line no-restricted-syntax
	hookResult: HookReturnValue | undefined;
}): Result<number, HooksStateError> => {
	if (hookResult === undefined) {
		return ok(fallback);
	}

	return hookResult
		.map((modifiedValue) => modifiedValue ?? fallback)
		.mapErr((error) => hooksStateError(error).error);
};
