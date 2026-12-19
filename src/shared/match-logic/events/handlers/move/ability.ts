import { ok, Result } from "neverthrow";
import type { AbilityEvent } from "shared/events";
import {
	illegalActionError,
	invalidStateError,
	type TileOutOfBoundsStateError,
	type WWError,
} from "shared/match-logic/logic-errors";
import {
	tileWithHP,
	tileWithPlayerSlot,
	type TileHasNoHPStateError,
} from "shared/match-logic/tile-assertions";
import type { AbilityAction } from "shared/schemas/action";
import type { MatchWrapper } from "shared/wrappers/match";
import type { Unit } from "shared/wrappers/unit";
import type { ApplySubEvent, SubActionToEvent } from "../../handler-types";

// TODO infantry ability is missing missile / unusedSilo launch (!)
// the unusedSilo must be removed from the changeable/positionedTiles from the match after use
// and i don't know yet how the game's supposed to handle that the below tile becomes a usedSilo afterwards.

const willCaptureTile = (
	unit: Unit,
): Result<boolean, TileHasNoHPStateError | TileOutOfBoundsStateError> =>
	unit
		.getTile()
		.andThen(tileWithHP)
		.map((tile) => {
			if (unit.player.data.coId.name === "sami") {
				if (unit.player.data.COPowerState === "super-co-power") {
					return true;
				}

				return tile.hp - Math.floor(unit.getVisualHP() * 1.5) <= 0;
			}

			return tile.hp - unit.getVisualHP() <= 0;
		});

function infantryOrMechAbilityToEvent(
	match: MatchWrapper,
	unit: Unit,
): Result<AbilityEvent, WWError> {
	// TODO previously, this code checked if unit.player.owns(capturingTile) and if so, threw a "can't be captured" error
	// but it's removed. previous comment says that it's because at this point the tile is already captured (owned by unit.player)

	return unit
		.getTile()
		.andThen(tileWithPlayerSlot)
		.andThen((capturingTile) =>
			willCaptureTile(unit).map((willCapture) => ({ capturingTile, willCapture })),
		)
		.map(({ willCapture, capturingTile }) => {
			const basicEvent: AbilityEvent = {
				type: "ability",
			};

			// Will not capture property
			if (!willCapture) {
				return basicEvent;
			}

			const currentPlayerPropertiesBeforeCapture = match.changeableTiles.filter((tile) =>
				unit.player.owns(tile),
			);

			if (currentPlayerPropertiesBeforeCapture.length + 1 >= match.rules.captureLimit) {
				return {
					...basicEvent,
					eliminationReason: "property-goal-reached",
				};
			}

			const previousOwner = match.getPlayerBySlot(capturingTile.playerSlot, "dont-throw");

			if (previousOwner === undefined) {
				return basicEvent; // should only happen when capturing tiles owned by neutral (slot = -1)
			}

			const previousOwnerPropertiesBeforeCapture = match.changeableTiles.filter((tile) =>
				previousOwner.owns(tile),
			);

			const previousOwnerHasNoHQ = !previousOwnerPropertiesBeforeCapture.some(
				(tile) => tile.type === "hq",
			);

			const previousOwnerLabs = previousOwnerPropertiesBeforeCapture.filter(
				(tile) => tile.type === "lab",
			);

			const previousOwnerIsEliminated =
				capturingTile.type === "hq" ||
				(previousOwnerHasNoHQ && capturingTile.type === "lab" && previousOwnerLabs.length <= 1);

			if (previousOwnerIsEliminated) {
				return {
					...basicEvent,
					eliminationReason: "hq-or-labs-captured",
				};
			}

			return basicEvent;
		});
}

/* TODO transfer property ownership on HQ capture */

// Capture, APC supply, black bomb explosion, toggle stealth/sub hide.
export const abilityActionToEvent: SubActionToEvent<AbilityAction> = (
	match,
	action,
	fromPosition,
) => {
	const player = match.getCurrentTurnPlayer();
	const unit = match.getUnit(fromPosition);

	return player.withOwned(unit).andThen(() => {
		if (unit.isInfantryOrMech()) {
			return infantryOrMechAbilityToEvent(match, unit);
		}

		switch (unit.data.type) {
			case "apc":
			case "blackBomb":
			case "stealth":
			case "sub": {
				break;
			}
			default: {
				return illegalActionError("This unit does not have an ability");
			}
		}

		return ok(action);
	});
};

const eliminatePlayerByCapture = (capturingUnit: Unit): Result<void, WWError> =>
	capturingUnit
		.getTile()
		.andThen(tileWithPlayerSlot)
		.map((tile) => capturingUnit.player.match.getPlayerBySlot(tile.playerSlot))
		.andThrough((playerToEliminate) =>
			Result.combine(playerToEliminate.getUnits().map((unit) => unit.remove())),
		)
		.andTee((playerToEliminate) => {
			const newOwnerSlot = capturingUnit.data.playerSlot;

			for (const changeableTile of capturingUnit.player.match.changeableTiles) {
				if ("playerSlot" in changeableTile && playerToEliminate.owns(changeableTile)) {
					changeableTile.playerSlot = newOwnerSlot;
				}
			}

			playerToEliminate.data.status = "captured";
		})
		.andThen((playerToEliminate) =>
			playerToEliminate.getNextAlivePlayer().map((nextAlivePlayer) => {
				if (
					capturingUnit.player.match.playerToRemoveWeatherEffect?.data.id ===
					playerToEliminate.data.id
				) {
					capturingUnit.player.match.playerToRemoveWeatherEffect = nextAlivePlayer;
				}

				// TODO what happens with olaf snow and other CO powers?
			}),
		);

export const applyAbilityEvent: ApplySubEvent<AbilityEvent> = (match, event, fromPosition) => {
	const unit = match.getUnit(fromPosition);

	switch (unit.data.type) {
		case "infantry":
		case "mech": {
			// capture tile

			if (event.eliminationReason === "hq-or-labs-captured") {
				return eliminatePlayerByCapture(unit);
			}

			// [missing-implementation] capture is not processed for sonja opponents

			if (unit.data.hp === "sonja-hidden") {
				return ok();
			}

			return unit
				.getTile()
				.andThen(tileWithHP)
				.andThen((tile) => {
					// TODO: For some reason, if the unit completes the capture, this function will run twice, therefore, this check is necessary to stop that
					if (!("playerSlot" in tile) || unit.player.owns(tile)) {
						tile.hp = 20;
						return ok();
					}

					let captureComplete: boolean;

					if (unit.player.data.coId.name === "sami") {
						if (unit.player.data.COPowerState === "super-co-power") {
							captureComplete = true; // insta capture
						} else {
							// capture at 1.5x rate, rounded down
							tile.hp -= Math.floor(unit.getVisualHP() * 1.5);
							captureComplete = tile.hp <= 0;
						}
					} else {
						tile.hp -= unit.getVisualHP();
						captureComplete = tile.hp <= 0;
					}

					if (!captureComplete) {
						return ok();
					}

					return tileWithPlayerSlot(tile).map((tileWithSlot) => {
						// finished capturing
						tileWithSlot.hp = 20;

						match
							.getPlayerBySlot(tileWithSlot.playerSlot)
							.team.vision?.removeOwnedProperty(unit.data.position);

						tileWithSlot.playerSlot = unit.data.playerSlot;
						unit.player.team.vision?.addOwnedProperty(unit.data.position);
					});
				});
		}
		case "apc": {
			for (const neighbour of unit.getNeighbouringUnits().filter((u) => unit.player.owns(u))) {
				neighbour.resupply();
			}

			return ok();
		}
		case "blackBomb": {
			match.damageUntil1HPInRadius({
				radius: 3,
				visualHpAmount: 5,
				epicenter: unit.data.position,
			});
			return unit.remove();
		}
		case "stealth":
		case "sub": {
			// toggle hide
			unit.data.hiddenByAbility = !unit.data.hiddenByAbility;
			return ok();
		}
	}

	return invalidStateError("This unit does not have an ability");
};
