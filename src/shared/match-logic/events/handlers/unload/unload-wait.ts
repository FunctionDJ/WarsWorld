import { ok, type Result } from "neverthrow";
import { arrayAtOrThrow } from "shared/array-utilities";
import type { UnloadWaitEvent } from "shared/events";
import {
	illegalActionError,
	invalidStateError,
	notOwnedStateError,
	outOfBoundsActionError,
	unloadPositionError,
	type InvalidStateError,
} from "shared/match-logic/logic-errors";
import type { UnloadWaitAction } from "shared/schemas/action";
import type { Position } from "shared/schemas/position";
import { throwIfUndefined } from "shared/throw-helper";
import type { MatchWrapper } from "shared/wrappers/match";
import type { SubActionToEvent } from "../../handler-types";

export const unloadWaitActionToEvent: SubActionToEvent<UnloadWaitAction> = (
	match,
	action,
	fromPosition,
) => {
	const player = match.getCurrentTurnPlayer();

	if (!player.getVersionProperties().unloadOnlyAfterMove) {
		return illegalActionError("This type of unload is illegal in this version/setting");
	}

	const transportUnit = match.getUnit(fromPosition);

	if (!player.owns(transportUnit)) {
		return notOwnedStateError();
	}

	if (action.unloads.length === 0) {
		return illegalActionError("No unit specified to unload");
	}

	if (!("loadedUnits" in transportUnit.data)) {
		return illegalActionError("Trying to unload from a unit that can't load units");
	}

	if (transportUnit.data.loadedUnits.every((u) => u === undefined)) {
		return illegalActionError("Transport has no loaded units");
	}

	const unloadPosition = fromPosition.addDirection(arrayAtOrThrow(action.unloads, 0).direction);

	if (match.map.isOutOfBounds(unloadPosition)) {
		return outOfBoundsActionError();
	}

	const modifiedUnloads = [...action.unloads];

	if (action.unloads.length === 1) {
		const { isSecondUnit } = arrayAtOrThrow(action.unloads, 0);

		return transportUnit
			.getLoadedUnit(isSecondUnit ? 2 : 1)
			.andThen((loadedUnit) => loadedUnit.canMoveTo(unloadPosition))
			.andThen((canMoveTo) =>
				canMoveTo ? ok({ ...action, unloads: modifiedUnloads }) : unloadPositionError(),
			);
	} else if (action.unloads.length === 2) {
		if (transportUnit.data.loadedUnits.length === 1) {
			return illegalActionError("Tried to unload 2 units, but only one can be put in a transport");
		}

		if (transportUnit.data.loadedUnits[1] === undefined) {
			return illegalActionError("Transport doesn't currently have a 2nd loaded unit");
		}

		if (
			arrayAtOrThrow(action.unloads, 0).direction === arrayAtOrThrow(action.unloads, 1).direction
		) {
			return illegalActionError("Trying to unload both units in the same direction");
		}

		if (
			arrayAtOrThrow(action.unloads, 0).isSecondUnit ===
			arrayAtOrThrow(action.unloads, 1).isSecondUnit
		) {
			return illegalActionError("Trying to unload the same unit twice");
		}

		if (arrayAtOrThrow(action.unloads, 0).isSecondUnit) {
			modifiedUnloads[0] = arrayAtOrThrow(action.unloads, 1);
			modifiedUnloads[1] = arrayAtOrThrow(action.unloads, 0);
		}

		const unloadPosition2 = fromPosition.addDirection(arrayAtOrThrow(modifiedUnloads, 1).direction);

		return match.map
			.withInBounds(unloadPosition2)
			.andThen(() => transportUnit.getLoadedUnit(1))
			.andThen((loadedUnit) => loadedUnit.canMoveTo(unloadPosition2))
			.andThen((canMoveTo) =>
				canMoveTo ? ok({ ...action, unloads: modifiedUnloads }) : unloadPositionError(),
			);
	} else {
		return illegalActionError("Trying to unload more than 2 units");
	}
};

export const applyUnloadWaitEvent = (
	match: MatchWrapper,
	event: UnloadWaitEvent,
	transportPosition: Position,
): Result<void, InvalidStateError> => {
	const unit = match.getUnit(transportPosition);

	if (!("loadedUnits" in unit.data)) {
		return invalidStateError("Unit is not transport");
	}

	if (event.unloads.length === 1) {
		if (arrayAtOrThrow(event.unloads, 0).isSecondUnit && unit.data.loadedUnits.length === 2) {
			const { loadedUnits } = unit.data; // fixate type for TS

			return unit.player
				.addUnwrappedUnit({
					...throwIfUndefined(unit.data.loadedUnits[1]),
					position: transportPosition.addDirection(arrayAtOrThrow(event.unloads, 1).direction),
				})
				.map(() => {
					loadedUnits[1] = undefined;
				});
		} else if (!arrayAtOrThrow(event.unloads, 0).isSecondUnit && unit.isTransport()) {
			const { loadedUnits } = unit.data; // fixate type for TS

			return unit.player
				.addUnwrappedUnit({
					...throwIfUndefined(unit.data.loadedUnits[0]),
					position: transportPosition.addDirection(arrayAtOrThrow(event.unloads, 0).direction),
				})
				.map(() => {
					if (loadedUnits.length === 2) {
						// destructuring here would cause big type issues (complicated), the lint rule can't know
						// eslint-disable-next-line @typescript-eslint/prefer-destructuring
						loadedUnits[0] = loadedUnits[1];
						loadedUnits[1] = undefined;
					} else {
						loadedUnits[0] = undefined;
					}
				});
		}
	}

	// unload all. unloads[0] refers to 1st unit, unloads[1] refers to 2nd unit
	if (event.unloads.length === 2 && unit.data.loadedUnits.length === 2) {
		const { data } = unit; // fixate type for TS
		const { loadedUnits } = unit.data; // fixate type for TS

		return unit.player
			.addUnwrappedUnit({
				...throwIfUndefined(unit.data.loadedUnits[0]),
				position: transportPosition.addDirection(arrayAtOrThrow(event.unloads, 0).direction),
			})
			.andThen(() =>
				unit.player.addUnwrappedUnit({
					...throwIfUndefined(loadedUnits[1]),
					position: transportPosition.addDirection(arrayAtOrThrow(event.unloads, 1).direction),
				}),
			)
			.map(() => {
				data.loadedUnits = [undefined, undefined];
			});
	}

	return ok();
};
