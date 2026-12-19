import { ok, type Result } from "neverthrow";
import type { LaunchMissileEvent } from "shared/events";
import {
	illegalActionError,
	invalidStateError,
	type InvalidStateError,
} from "shared/match-logic/logic-errors";
import type { LaunchMissileAction } from "shared/schemas/action";
import type { Position } from "shared/schemas/position";
import type { MatchWrapper } from "shared/wrappers/match";
import type { SubActionToEvent } from "../../handler-types";

export const launchMissileActionToEvent: SubActionToEvent<LaunchMissileAction> = (
	match,
	action,
	fromPosition,
) => {
	const player = match.getCurrentTurnPlayer();
	const unit = match.getUnit(fromPosition);

	return player
		.withOwned(unit)
		.andThen(() => match.map.withInBounds(action.targetPosition))
		.andThen(() => match.getTile(fromPosition))
		.andThen((tile) => {
			if (tile.type !== "unusedSilo") {
				return illegalActionError("This tile is not a missile silo");
			}

			if (unit.data.type !== "infantry" && unit.data.type !== "mech") {
				return illegalActionError("Trying to launch a missile with a non valid unit type");
			}

			return ok(action);
		});
};

export const applyLaunchMissileEvent = (
	match: MatchWrapper,
	event: LaunchMissileEvent,
	fromPosition: Position,
): Result<void, InvalidStateError> =>
	match.getTile(fromPosition).andThen((tile) => {
		if (tile.type !== "unusedSilo") {
			return invalidStateError("This tile is not a missile silo");
		}

		// [missing-implementation] remove unusedSilo from match changeable/positionedTiles

		match.damageUntil1HPInRadius({
			radius: 2,
			visualHpAmount: 3,
			epicenter: event.targetPosition,
		});

		return ok();
	});
