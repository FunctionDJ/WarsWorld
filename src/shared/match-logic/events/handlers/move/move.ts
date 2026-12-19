import { err, ok, type Result } from "neverthrow";
import type { MoveEventWithoutSubEvent, MoveEventWithSubEvent } from "shared/events";
import {
	illegalActionError,
	notOwnedStateError,
	outOfBoundsActionError,
	type IllegalActionError,
	type TileOutOfBoundsStateError,
	type WWError,
} from "shared/match-logic/logic-errors";
import type { MoveAction } from "shared/schemas/action";
import { Path } from "shared/schemas/path";
import {
	carrierLoadedUnitSchema,
	cruiserLoadedUnitSchema,
	landerLoadedUnitSchema,
} from "shared/schemas/unit-schemas";
import { throwIfUndefined } from "shared/throw-helper";
import type { MatchWrapper } from "shared/wrappers/match";
import type { RO } from "shared/ww-readonly";
import type { Unit } from "../../../../wrappers/unit";
import { loadUnitInto } from "./load-unit-into";

// we don't use MainActionToEvent here because MoveEvent is special
// because at this point we don't have the subEvent yet
// which MainActionToEvent requires.
export const moveActionToEvent = (
	match: RO<MatchWrapper>,
	action: MoveAction,
): Result<MoveEventWithoutSubEvent, WWError> => {
	if (action.path.len() === 0) {
		return illegalActionError("Move action path must have at least one position");
	}

	const unitPosition = action.path.at(0);
	const path = action.path.tail();
	const player = match.getCurrentTurnPlayer();
	const unit = match.getUnit(unitPosition);

	if (!player.owns(unit)) {
		return notOwnedStateError();
	}

	if (!unit.data.isReady) {
		return illegalActionError("Trying to move a waited unit");
	}

	const result: MoveEventWithoutSubEvent = {
		type: "move",
		path: new Path([]),
		trap: false,
	};

	// Unit is waiting in-place if it's path is only the starting tile
	if (action.path.len() === 1) {
		return ok({
			...result,
			path: new Path([unitPosition]),
		});
	}

	if (unit.getFuel() < path.len()) {
		// TODO isn't there AWDS weather or something that makes units burn >1 fuel per tile?
		return illegalActionError("Not enough fuel for this move");
	}

	for (let pathIndex = 0; pathIndex < action.path.len(); ++pathIndex) {
		const position = action.path.at(pathIndex);

		if (match.map.isOutOfBounds(position)) {
			return outOfBoundsActionError();
		}

		const moveCostResult = unit.getMovementCost(position);

		if (moveCostResult.isErr()) {
			return err(moveCostResult.error);
		}

		let moveCost = moveCostResult.value;

		// It costs 0 points to move out of starting tile, our path[0] is the starting tile so we should not count it for movement
		if (pathIndex === 0) {
			moveCost = 0;
		}

		const definedMoveCost = throwIfUndefined(moveCost, "Can't move to a desired position");

		if (result.path.contains(position)) {
			return illegalActionError("The given path passes through the same position twice");
		}

		const unitInPosition = match.getUnit(position, "dont-throw");

		if (unitInPosition !== undefined && unitInPosition.data.playerSlot !== unit.data.playerSlot) {
			result.trap = true;
			break;
		}

		const movementPointsResult = unit.getMovementPoints();

		if (movementPointsResult.isErr()) {
			return err(movementPointsResult.error);
		}

		if (definedMoveCost > movementPointsResult.value) {
			return illegalActionError("Using more move points than available");
		}

		if (
			pathIndex === action.path.len() - 1 &&
			unitInPosition?.data.playerSlot === unit.data.playerSlot
		) {
			return throwIfCantMoveIntoUnit(unit, unitInPosition).andThen(() => {
				if (unitInPosition.data.type === unit.data.type) {
					// join, calculate gained funds
					const newVisualHP = unit.getVisualHP() + unitInPosition.getVisualHP();

					if (newVisualHP > 10) {
						const buildCost = unit.getBuildCost();
						result.fundsGained = (buildCost / 10) * (newVisualHP - 10);
					}
				}

				return ok({
					...result,
					path: result.path.with(action.path.at(pathIndex)),
				});
			});
		}

		return ok({
			...result,
			path: result.path.with(action.path.at(pathIndex)),
		});
	}

	return ok(result);
};

export const throwIfCantMoveIntoUnit = (
	unit: RO<Unit>,
	unitInPosition: RO<Unit>,
): Result<void, IllegalActionError> => {
	if (unitInPosition.data.type === unit.data.type) {
		// trying to join (same unit type)
		// join logic: if neither unit has loaded units, and the unit at join destination is not 10 hp
		if (unitInPosition.getVisualHP() === 10) {
			return illegalActionError("Trying to join into a unit at full hp");
		}

		if ("loadedUnit" in unitInPosition.data && unitInPosition.data.loadedUnit !== undefined) {
			return illegalActionError("Trying to join into a unit that has a loaded unit");
		}

		if ("loadedUnit" in unit && unit.loadedUnit !== undefined) {
			return illegalActionError("Trying to join while having a unit loaded");
		}
	} else {
		// trying to load (different unit type)
		if (!("loadedUnit" in unitInPosition.data)) {
			return illegalActionError("Move action ending position is overlapping with an allied unit");
		}

		if (
			unitInPosition.data.loadedUnit !== undefined &&
			(!("loadedUnit2" in unitInPosition.data) || unitInPosition.data.loadedUnit2 !== undefined)
		) {
			return illegalActionError("Transport already occupied");
		}

		// check if unit can go into that transport
		switch (unitInPosition.data.type) {
			case "transportCopter":
			case "apc":
			case "blackBoat": {
				// TODO
				/**
				 * i bet there's a way to use some typescript magic
				 * to get the [transport]LoadedUnitSchema based on the transport type and
				 * short-cut this switch statement.
				 */

				if (!unit.isInfantryOrMech()) {
					return illegalActionError("Can't load non-soldier in apc / transport / black boat");
				}

				break;
			}
			case "lander": {
				if (!landerLoadedUnitSchema.safeParse(unit.data).success) {
					return illegalActionError("Can't load non-land unit to lander");
				}

				break;
			}
			case "cruiser": {
				if (!cruiserLoadedUnitSchema.safeParse(unit.data).success) {
					return illegalActionError("Can't load non-copter in cruiser");
				}

				break;
			}
			case "carrier": {
				if (!carrierLoadedUnitSchema.safeParse(unit.data).success) {
					return illegalActionError("Can't load non-air unit to carrier");
				}

				break;
			}
		}
	}

	return ok();
};

const getOneTileFuelCost = (match: RO<MatchWrapper>, unit: RO<Unit>): number => {
	const gameVersion = match.rules.gameVersion ?? unit.player.data.coId.version;

	if (
		gameVersion === "AWDS" &&
		match.getCurrentWeather() === "snow" &&
		unit.player.data.coId.name !== "olaf"
	) {
		return 2;
	}

	return 1;
};

export const applyMoveEvent = (
	match: MatchWrapper,
	event: RO<MoveEventWithoutSubEvent>,
): Result<void, WWError> => {
	// check if unit is moving or just standing still
	if (event.path.len() <= 1) {
		return ok();
	}

	const unit = match.getUnit(event.path.at(0));

	unit.data.isReady = false;

	// if unit was capturing, interrupt capture
	if ("currentCapturePoints" in unit.data) {
		// TODO tile storage
		unit.data.currentCapturePoints = undefined;
	}

	unit.drainFuel((event.path.len() - 1) * getOneTileFuelCost(match, unit));
	const unitAtDestination = match.getUnit(event.path.at("last"), "dont-throw");

	if (unitAtDestination === undefined) {
		// just walk lmao
		unit.data.position = event.path.at("last");
		return ok();
	}

	if (unit.data.type !== unitAtDestination.data.type) {
		// load
		loadUnitInto(unit.data, unitAtDestination.data);
		return unit.remove();
	}

	// join (hp, fuel, ammo, (keep capture points))

	unitAtDestination.setFuel(unit.getFuel() + unitAtDestination.getFuel());
	unit.player.data.funds += event.fundsGained ?? 0;

	const setHPResult = unitAtDestination.setHp(
		// yes, this "generates" hp, but it's how it works in game
		unit.getVisualHP() + unitAtDestination.getVisualHP() * 10,
	);

	if (setHPResult.isErr()) {
		return err(setHPResult.error);
	}

	unitAtDestination.setAmmo((unit.getAmmo() ?? 0) + (unitAtDestination.getAmmo() ?? 0));
	return unit.remove();
};

/**
 * Call this AFTER creating the sub event but BEFORE applying it
 */
export const updateMoveVision = (
	match: MatchWrapper,
	event: RO<MoveEventWithSubEvent>,
): Result<void, TileOutOfBoundsStateError> => {
	if (event.path.len() < 2) {
		// if didn't move no vision change
		return ok();
	}

	const movedUnit = match.getUnit(event.path.at("last"));

	movedUnit.data.position = event.path.at(0); // temporarily revert position
	const removeVisionResult = movedUnit.player.team.vision?.removeUnitVision(movedUnit); // remove vision from previous position

	if (removeVisionResult?.isErr() === true) {
		return err(removeVisionResult.error);
	}

	movedUnit.data.position = event.path.at("last"); // revert the reversion (xd)
	const addVisionResult = movedUnit.player.team.vision?.addUnitVision(movedUnit); // add vision from new position

	if (addVisionResult?.isErr() === true) {
		return err(addVisionResult.error);
	}

	return ok();

	/*
  Small side note: attack event works fine with this if the attacker dies, since
  vision works by having how many units see a particular tile, and when a unit dies
  it subtracts one from that counter. so attack event subtracts from final position,
  and then move event adds back (so in the end the unit lost vision from previous
  position, but didn't gain vision from new position (- +)
   */
};
