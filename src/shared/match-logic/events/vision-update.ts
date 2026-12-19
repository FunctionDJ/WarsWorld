import { err, ok, Result } from "neverthrow";
import type { Position } from "shared/schemas/position";
import type { PositionedTile } from "shared/schemas/tile";
import type { UnitData } from "shared/schemas/unit-schemas";
import type { EmittableEvent } from "../../events";
import type { MatchWrapper } from "../../wrappers/match";
import type { TileOutOfBoundsStateError } from "../logic-errors";

const pushDiscovered = ({
	match,
	position,
	discoveredUnits,
	discoveredProperties,
}: {
	match: MatchWrapper;
	position: Position;
	discoveredUnits: UnitData[];
	discoveredProperties: PositionedTile[];
}): Result<void, TileOutOfBoundsStateError> => {
	const unit = match.getUnit(position, "dont-throw");

	if (unit !== undefined) {
		discoveredUnits.push(unit.data);
	}

	return match.getTile(position).map((tile) => {
		if ("playerSlot" in tile) {
			discoveredProperties.push({
				...tile,
				position: position,
			});
		}
	});
};

export const fillDiscoveredUnitsAndProperties = (
	match: MatchWrapper,
	emittableEvents: readonly (EmittableEvent | undefined)[],
): Result<void, TileOutOfBoundsStateError> => {
	// emittableEvents.length = math.teams.length + 1, since it has "no team" in the end
	for (const [index, team] of match.teams.entries()) {
		const emittableEvent = emittableEvents[index]; // have to save it in a variable cause typescript is too dumb

		if (emittableEvent === undefined) {
			continue;
		}

		// [improvement] this condition can be thinned out more (for example, only update sonja's own team,
		//  or pass turn only when cop deactivates or weather changes
		//  AND more importantly, skip if no fog of war (in previous turn (?))
		const recalculateVision =
			emittableEvent.type === "matchStart" ||
			emittableEvent.type === "passTurn" ||
			(emittableEvent.type === "coPower" &&
				(match.getCurrentTurnPlayer().data.coId.name === "sonja" ||
					match.getCurrentTurnPlayer().data.coId.name === "drake"));

		if (recalculateVision) {
			const enemyUnitsInVisionResult = team.getEnemyUnitsInVision();

			if (enemyUnitsInVisionResult.isErr()) {
				return err(enemyUnitsInVisionResult.error);
			}

			emittableEvent.discoveredUnits = enemyUnitsInVisionResult.value.map((u) => u.data);
			return ok();
		}

		if (team.vision === undefined) {
			// no fog of war
			return ok();
		}

		const discoveredUnits: UnitData[] = [];
		const discoveredProperties: PositionedTile[] = [];

		const pushDiscoveredResult = Result.combine(
			team.vision.getDiscoveredPositionsAndClear().map((position) =>
				pushDiscovered({
					match,
					position,
					discoveredUnits,
					discoveredProperties,
				}),
			),
		);

		if (pushDiscoveredResult.isErr()) {
			return err(pushDiscoveredResult.error);
		}

		// unused in backend, useful in frontend. Must flush so the array doesn't get too big.
		team.vision.getUndiscoveredPositionsAndClear();

		if (discoveredUnits.length > 0) {
			emittableEvent.discoveredUnits = discoveredUnits;
		}

		if (discoveredProperties.length > 0) {
			emittableEvent.discoveredProperties = discoveredProperties;
		}
	}

	return ok();

	// [missing-implementation] handle player-eliminated changing properties clientside
};
