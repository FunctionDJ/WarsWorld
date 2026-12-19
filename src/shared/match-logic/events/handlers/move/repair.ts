import { ok } from "neverthrow";
import type { RepairEvent } from "shared/events";
import { illegalActionError } from "shared/match-logic/logic-errors";
import type { RepairAction } from "shared/schemas/action";
import type { Position } from "shared/schemas/position";
import type { MatchWrapper } from "shared/wrappers/match";
import type { SubActionToEvent } from "../../handler-types";

export const repairActionToEvent: SubActionToEvent<RepairAction> = (
	match,
	action,
	fromPosition,
) => {
	const player = match.getCurrentTurnPlayer();
	const unit = match.getUnit(fromPosition);

	return player
		.withOwned(unit)
		.andThen(() => {
			// TESTED: if trying to repair but no funds, unit will get resupplied but not repaired

			if (unit.data.type !== "blackBoat") {
				return illegalActionError("Trying to repair with a unit that is not a black boat");
			}

			return ok(fromPosition.addDirection(action.direction));
		})
		.andThen((repairPosition) => match.map.withInBounds(repairPosition))
		.andThen((repairPosition) => player.withOwned(match.getUnit(repairPosition)))
		.map(() => action);
};

export const applyRepairEvent = (
	match: MatchWrapper,
	event: RepairEvent,
	fromPosition: Position,
): void => {
	const player = match.getCurrentTurnPlayer();
	const repairedUnit = match.getUnit(fromPosition.addDirection(event.direction));
	repairedUnit.resupply();

	// heal for free if visual hp is 10
	if (repairedUnit.getVisualHP() === 10) {
		repairedUnit.heal(0);
	} else {
		// check if enough funds for heal, and heal if it's the case
		const repairCost = repairedUnit.getBuildCost() / 10;

		if (repairCost <= player.data.funds) {
			repairedUnit.heal(1);
			player.data.funds -= repairCost;
		}
	}
};
