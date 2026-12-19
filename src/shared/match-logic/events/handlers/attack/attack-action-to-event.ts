import { err, type Result } from "neverthrow";
import type { AttackEvent } from "shared/events";
import { calculateEngagementOutcome } from "shared/match-logic/calculate-damage";
import {
	createPipeSeamUnitEquivalent,
	getBaseDamage,
} from "shared/match-logic/game-constants/base-damage";
import {
	illegalActionError,
	notOwnedStateError,
	outOfRangeError,
	type IllegalActionError,
	type InvalidStateError,
} from "shared/match-logic/logic-errors";
import type { AttackAction } from "shared/schemas/action";
import type { LuckRoll } from "shared/schemas/co";
import { throwIfUndefined } from "shared/throw-helper";
import type { SubActionToEvent } from "../../handler-types";
import { getEliminationReason } from "./get-elimination-reason";

type ParametersForAttackActionToEvent = [
	...Parameters<SubActionToEvent<AttackAction>>,
	unitHasMoved: boolean,
	attackerLuck: LuckRoll,
	defenderLuck: LuckRoll,
];

export const attackActionToEvent: (
	...parameters: ParametersForAttackActionToEvent
) => Result<AttackEvent, IllegalActionError | InvalidStateError> = (
	match,
	action,
	fromPosition,
	unitHasMoved, // for indirects not attacking and shooting
	attackerLuck,
	defenderLuck,
) => {
	const player = match.getCurrentTurnPlayer();

	const attacker = match.getUnit(fromPosition);

	if (!player.owns(attacker)) {
		return notOwnedStateError();
	}

	const attackRangeResult = attacker.getAttackRange();

	if (attackRangeResult.isErr()) {
		return err(attackRangeResult.error);
	}

	const attackRange = attackRangeResult.value;

	// check if unit is in range

	if (attackRange.minRange > 1 && unitHasMoved) {
		return illegalActionError("Trying to move and attack with an indirect unit");
	}

	const attackDistance = fromPosition.getDistance(action.defenderPosition);

	if (attackRange.minRange > attackDistance || attackDistance > attackRange.maxRange) {
		return outOfRangeError();
	}

	const defender = match.getUnit(action.defenderPosition, "dont-throw");

	if (defender === undefined) {
		return match
			.getTile(action.defenderPosition)
			.andThen((attackedTile) => {
				if (attackedTile.type !== "pipeSeam") {
					return illegalActionError("No unit found in target location to attack");
				}

				const pipeSeamUnitEquivalent = createPipeSeamUnitEquivalent(
					attacker,
					action.defenderPosition,
					attackedTile.hp,
				);

				throwIfUndefined(
					getBaseDamage(attacker, pipeSeamUnitEquivalent),
					"Unit cannot attack specified pipeseam",
				);

				return calculateEngagementOutcome(
					attacker,
					pipeSeamUnitEquivalent,
					{ goodLuck: 0, badLuck: 0 },
					{ goodLuck: 0, badLuck: 0 },
				);
			})
			.map(
				(engagementOutcome): AttackEvent => ({
					...action,
					defenderHP: Math.max(0, engagementOutcome.defenderHP),
				}),
			);
	}

	if (defender.player.team.index === player.team.index) {
		return illegalActionError("The target unit is from your own team");
	}

	// TODO
	// i think we need to make this check a lot earlier.
	// maybe just use team.vision to see if the targeted position is visible.
	// the way this code reads right now could expose info to players if the target position has a unit or not.

	const canSeeUnitAtPositionResult = attacker.player.team.canSeeUnitAtPosition(
		defender.data.position,
	);

	if (canSeeUnitAtPositionResult.isErr()) {
		return err(canSeeUnitAtPositionResult.error);
	}

	if (!canSeeUnitAtPositionResult.value) {
		return illegalActionError("The target unit is not in vision");
	}

	throwIfUndefined(
		getBaseDamage(attacker, defender),
		"This unit cannot attack specified enemy unit",
	);

	// sonja scop exception (she attacks first when attacked)
	if (
		defender.player.data.coId.name === "sonja" &&
		defender.player.data.COPowerState === "super-co-power"
	) {
		// "defender" is sonja unit with scop, "attacker" is unit that attacked sonja unit
		return calculateEngagementOutcome(defender, attacker, defenderLuck, attackerLuck).map(
			(engagementOutcome) => {
				// that means sonja scop unit killed attacker, so they couldn't "counterattack" the sonja unit
				// therefore, sonja unit (defender) remains untouched
				engagementOutcome.attackerHP ??= defender.getHPOr100();
				// note: this `defender.getHPOr100()` might be confusing to readers.
				// the architecture requires us to have this `100` fallback value, but it effectively doesn't get used by any client running this code.
				// they'll keep using the "sonja-hidden" special hp value and handle it accordingly.

				return {
					...action,
					defenderHP: Math.max(0, engagementOutcome.attackerHP),
					attackerHP: Math.max(0, engagementOutcome.defenderHP),
					eliminationReason: getEliminationReason({
						attacker: attacker.player, // TODO not sure if this is the correct way around...
						defender: defender.player,
						attackerHP: Math.max(0, engagementOutcome.defenderHP),
						defenderHP: Math.max(0, engagementOutcome.attackerHP),
					}),
				};
			},
		);
	}

	return calculateEngagementOutcome(attacker, defender, attackerLuck, defenderLuck).map(
		(engagementOutcome) => ({
			...action,
			defenderHP: Math.max(0, engagementOutcome.defenderHP),
			attackerHP:
				engagementOutcome.attackerHP === undefined
					? undefined
					: Math.max(0, engagementOutcome.attackerHP),
			eliminationReason: getEliminationReason({
				attacker: attacker.player,
				defender: defender.player,
				attackerHP:
					engagementOutcome.attackerHP === undefined
						? undefined
						: Math.max(0, engagementOutcome.attackerHP),
				defenderHP: Math.max(0, engagementOutcome.defenderHP),
			}),
		}),
	);
};
