import { ok, Result } from "neverthrow";
import { unitPropertiesMap } from "shared/match-logic/game-constants/unit-properties";
import type {
	OutOfBoundsStateError,
	TileOutOfBoundsStateError,
} from "shared/match-logic/logic-errors";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";

export function applySenseiPowerSpawn(
	player: PlayerInMatchWrapper,
	unitType: "infantry" | "mech",
): Result<void, TileOutOfBoundsStateError | OutOfBoundsStateError> {
	const { match } = player;

	// we're not looping through match.changeableTiles because
	// sensei power spawns are supposed to start top left (0, 0), then go x+ (right), then y+ (down).
	// if we took changeableTiles we'd need to sort them by their position like this
	// which would be more code and processing.

	return Result.combine(
		match.map.allPositions().flatMap((position) => {
			if (player.getUnits().length >= match.rules.unitCapPerPlayer) {
				return ok();
			}

			return match.getTile(position).andThen((tile) => {
				if (
					tile.type !== "city" ||
					!player.owns(tile) ||
					match.getUnit(position, "dont-throw") !== undefined
				) {
					return ok();
				}

				const unitResult =
					unitType === "infantry"
						? player.addUnwrappedUnit({
								type: "infantry",
								position,
								isReady: true,
								hp: 90,
							})
						: player.addUnwrappedUnit({
								type: "mech",
								position,
								isReady: true,
								hp: 90,
								ammo: unitPropertiesMap.mech.initialAmmo,
							});

				return unitResult.map(() => void 0);
			});
		}),
	).map(() => void 0);
}
