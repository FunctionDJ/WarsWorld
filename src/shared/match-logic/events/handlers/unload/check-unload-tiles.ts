import { Result } from "neverthrow";
import type { WWError } from "shared/match-logic/logic-errors";
import type { Position } from "shared/schemas/position";
import type { Unit } from "shared/wrappers/unit";

export const getUnloadablePositions = (
	transportUnit: Unit,
	unitToUnload: Unit,
	newTransportUnitLocation?: Position,
): Result<Position[], WWError> => {
	const transportPosition = newTransportUnitLocation ?? transportUnit.data.position;
	const { map } = transportUnit.player.match;

	// canMoveTo also checks if unit can move to transportPosition
	// (AW logic: lander can only unload unit on harbor, not sea next to plains)
	return Result.combine(
		transportPosition
			.getNeighbours()
			.filter((position) => !map.isOutOfBounds(position))
			.map((position) =>
				unitToUnload.canMoveTo(position).map((canUnloadToPosition) =>
					canUnloadToPosition ? position : undefined,
				),
			),
	).map((positionsOrUndefined) =>
		positionsOrUndefined.filter(
			(position): position is Position => position !== undefined,
		),
	);
};
