import { err, ok, type Result } from "neverthrow";
import {
	createPipeSeamUnitEquivalent,
	getBaseDamage,
} from "shared/match-logic/game-constants/base-damage";
import { unitPropertiesMap } from "shared/match-logic/game-constants/unit-properties";
import { getBaseMovementCost } from "shared/match-logic/movement-cost";
import { getWeatherSpecialMovement } from "shared/match-logic/weather";
import type { SubActionInput } from "shared/schemas/action";
import { Position } from "shared/schemas/position";
import type { UnitData } from "shared/schemas/unit-schemas";
import type { MatchWrapper } from "shared/wrappers/match";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import type { Unit } from "shared/wrappers/unit";
import {
	invalidStateError,
	type InvalidStateError,
	type TileOutOfBoundsStateError,
} from "../logic-errors";

export enum AvailableSubActions {
	Wait,
	Join,
	Load,
	Capture,
	Launch, // position handled after subaction selection
	Supply,
	Explode,
	Hide,
	Show,
	Unload, // unit to unload and position handled after subaction selection
	Repair, // unit to repair handled after subaction selection
	Attack, // unit to attack handled after subaction selection
	Delete, // has to be handled in a special way because it's not a subaction
}

export const getAvailableSubActions = (
	match: MatchWrapper,
	player: PlayerInMatchWrapper,
	unit: Unit,
	newPosition: Position,
	hasMoved: boolean,
): Result<Map<AvailableSubActions, SubActionInput | undefined>, InvalidStateError> => {
	const menuOptions: Map<AvailableSubActions, SubActionInput | undefined> = new Map<
		AvailableSubActions,
		SubActionInput | undefined
	>();

	const tileResult = match.getTile(newPosition);

	if (tileResult.isErr()) {
		return err(tileResult.error);
	}

	const tile = tileResult.value;

	// This grabs the neighboring units in the new position, units.getNeighboringUnits() gets them in the old position
	const neighbourPositions = newPosition.getNeighbours();

	const neighbourUnitsInNewPosition = match.units.filter((matchUnit) =>
		neighbourPositions.some((p) => matchUnit.data.position.isSame(p)),
	);

	// check for wait / join / load (move validity
	// already checked somewhere else)
	// if loading / joining, there is only one menu option
	if (
		match.getUnit(newPosition, "dont-throw") === undefined ||
		newPosition.isSame(unit.data.position)
	) {
		menuOptions.set(AvailableSubActions.Wait, { type: "wait" });
	} else if (match.getUnit(newPosition, "dont-throw")?.data.type === unit.data.type) {
		menuOptions.set(AvailableSubActions.Join, { type: "wait" });
		return ok(menuOptions);
	} else {
		menuOptions.set(AvailableSubActions.Load, { type: "wait" });
		return ok(menuOptions);
	}

	// check for attack, including pipeseams
	if (!unit.isTransport()) {
		let addAttackSubaction = false;

		const pipeSeamUnitEquivalent = createPipeSeamUnitEquivalent(unit);
		const canAttackPipeseams = getBaseDamage(unit, pipeSeamUnitEquivalent) !== undefined;

		if (unit.isIndirect() && !hasMoved) {
			const { properties } = unit;

			if (!("attackRange" in properties)) {
				return invalidStateError("Expected unit to have attack range");
			}

			for (let x = 0; x < match.map.width && !addAttackSubaction; x++) {
				for (let y = 0; y < match.map.height && !addAttackSubaction; y++) {
					const pos = new Position([x, y]);
					const distance = unit.data.position.getDistance(pos);

					if (distance <= properties.attackRange[1] && distance >= properties.attackRange[0]) {
						const tileResult2 = match.getTile(pos);

						if (tileResult2.isErr()) {
							return err(tileResult2.error);
						}

						const tile2 = tileResult2.value;

						if (canAttackPipeseams && !match.map.isOutOfBounds(pos) && tile2.type === "pipeSeam") {
							addAttackSubaction = true;
						}

						const attackableUnit = match.getUnit(pos, "dont-throw");

						if (
							attackableUnit &&
							attackableUnit.player.team !== unit.player.team &&
							getBaseDamage(unit, attackableUnit) !== undefined
						) {
							addAttackSubaction = true;
						}
					}
				}
			}
		} else {
			if (canAttackPipeseams) {
				for (const adjacentPos of newPosition.getNeighbours()) {
					if (addAttackSubaction) {
						break;
					}

					const tileResult2 = match.getTile(adjacentPos);

					if (tileResult2.isErr()) {
						return err(tileResult2.error);
					}

					const tile2 = tileResult2.value;

					if (!match.map.isOutOfBounds(adjacentPos) && tile2.type === "pipeSeam") {
						addAttackSubaction = true;
					}
				}
			}

			for (const adjacentUnit of neighbourUnitsInNewPosition) {
				if (addAttackSubaction) {
					break;
				}

				if (
					adjacentUnit.player.team !== unit.player.team &&
					getBaseDamage(unit, adjacentUnit) !== undefined
				) {
					addAttackSubaction = true;
				}
			}
		}

		if (addAttackSubaction) {
			// handled later
			menuOptions.set(AvailableSubActions.Attack, undefined);
		}
	}

	// check for capture / launch
	if (unit.isInfantryOrMech()) {
		if ("playerSlot" in tile && tile.playerSlot !== player.data.slot) {
			menuOptions.set(AvailableSubActions.Capture, { type: "ability" });
		}

		if (tile.type === "unusedSilo") {
			// handled later
			menuOptions.set(AvailableSubActions.Launch, undefined);
		}
	}

	// check for supply
	if (unit.data.type === "apc") {
		for (const adjacentUnit of neighbourUnitsInNewPosition) {
			if (adjacentUnit.player.data.id === unit.player.data.id) {
				menuOptions.set(AvailableSubActions.Supply, { type: "ability" });
				break;
			}
		}
	}

	// check for explode
	if (unit.data.type === "blackBomb") {
		menuOptions.set(AvailableSubActions.Explode, { type: "ability" });
	}

	menuOptions.set(unit.isHiddenByAbility() ? AvailableSubActions.Show : AvailableSubActions.Hide, {
		type: "ability",
	});

	// check for unload
	if (player.getVersionProperties().unloadOnlyAfterMove && unit.isTransport()) {
		if (tile.type === "pipeSeam") {
			return invalidStateError("Can't unload from pipe seam (this should be impossible)");
		}

		let addUnloadSubaction = false;

		const getAddUnloadSubaction = (
			passedUnit: Unit,
			loadedUnit: UnitData,
		): Result<boolean, TileOutOfBoundsStateError> => {
			const baseMovementCost = getBaseMovementCost(
				unitPropertiesMap[loadedUnit.type].movementType,
				getWeatherSpecialMovement(passedUnit.player),
				tile.type,
				match.rules.gameVersion ?? passedUnit.player.data.coId.version,
			);

			if (baseMovementCost === undefined) {
				return ok(false);
			}

			for (const adjacentPosition of newPosition.getNeighbours()) {
				if (match.map.isOutOfBounds(adjacentPosition)) {
					continue;
				}

				const adjacentTileResult = match.getTile(adjacentPosition);

				if (adjacentTileResult.isErr()) {
					return err(adjacentTileResult.error);
				}

				const adjacentTile = adjacentTileResult.value;

				if (adjacentTile.type === "pipeSeam") {
					continue;
				}

				const adjacentBaseMovementCost = getBaseMovementCost(
					unitPropertiesMap[loadedUnit.type].movementType,
					getWeatherSpecialMovement(passedUnit.player),
					adjacentTile.type,
					match.rules.gameVersion ?? passedUnit.player.data.coId.version,
				);

				if (adjacentBaseMovementCost !== undefined) {
					return ok(true);
				}
			}

			return ok(false);
		};

		if ("loadedUnits" in unit.data && unit.data.loadedUnits[0] !== undefined) {
			const addUnloadSubactionResult = getAddUnloadSubaction(unit, unit.data.loadedUnits[0]);

			if (addUnloadSubactionResult.isErr()) {
				return err(addUnloadSubactionResult.error);
			}

			addUnloadSubaction = addUnloadSubactionResult.value;
		}

		if (
			!addUnloadSubaction &&
			"loadedUnits" in unit.data &&
			unit.data.loadedUnits[1] !== undefined
		) {
			const addUnloadSubactionResult = getAddUnloadSubaction(unit, unit.data.loadedUnits[1]);

			if (addUnloadSubactionResult.isErr()) {
				return err(addUnloadSubactionResult.error);
			}

			addUnloadSubaction = addUnloadSubactionResult.value;
		}

		if (addUnloadSubaction) {
			menuOptions.set(AvailableSubActions.Unload, undefined); // handled later
		}
	}

	// check for repair
	if (unit.data.type === "blackBoat") {
		for (const adjacentUnit of neighbourUnitsInNewPosition) {
			if (adjacentUnit.player.data.id === unit.player.data.id) {
				// available directions handled later
				menuOptions.set(AvailableSubActions.Repair, undefined);
				break;
			}
		}
	}

	// check for delete (technically not a subaction)
	if (!hasMoved) {
		menuOptions.set(AvailableSubActions.Delete, undefined);
	}

	return ok(menuOptions);
};
