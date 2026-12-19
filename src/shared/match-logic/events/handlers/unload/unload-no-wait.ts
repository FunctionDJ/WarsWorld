import { ok, type Result } from "neverthrow";
import type { UnloadNoWaitEvent } from "shared/events";
import {
	illegalActionError,
	unloadPositionError,
	type IllegalActionError,
	type InvalidStateError,
} from "shared/match-logic/logic-errors";
import type { UnloadNoWaitAction } from "shared/schemas/action";
import type { MatchWrapper } from "shared/wrappers/match";
import type { MainActionToEvent } from "../../handler-types";

export const unloadNoWaitActionToEvent: MainActionToEvent<UnloadNoWaitAction> = (
	match,
	action,
): Result<UnloadNoWaitEvent, IllegalActionError> => {
	const player = match.getCurrentTurnPlayer();

	if (player.getVersionProperties().unloadOnlyAfterMove) {
		return illegalActionError("This type of unload is illegal in this version/setting");
	}

	const transportUnit = match.getUnit(action.transportPosition);
	const unloadPosition = action.transportPosition.addDirection(action.unloads.direction);

	return player
		.withOwned(transportUnit)
		.andThen(() =>
			transportUnit
				.getLoadedUnit(action.unloads.slot)
				.mapErr(
					() => illegalActionError("Trying to unload from a unit that can't load units").error,
				),
		)
		.andThen((loadedUnit) =>
			loadedUnit
				.canMoveTo(unloadPosition)
				.mapErr(() => illegalActionError("Trying to unload to an invalid position").error),
		)
		.andThen((canMoveTo) => (canMoveTo ? ok(action) : unloadPositionError()));
};

export const applyUnloadNoWaitEvent = (
	match: MatchWrapper,
	event: UnloadNoWaitEvent,
): Result<void, InvalidStateError> => {
	const unit = match.getUnit(event.transportPosition);
	return unit.unload({ slot: event.unloads.slot, direction: event.unloads.direction });
};
