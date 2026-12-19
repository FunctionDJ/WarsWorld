import { ok, type Result } from "neverthrow";
import type { BuildEvent } from "shared/events";
import {
	illegalActionError,
	type HooksStateError,
	type TileOutOfBoundsStateError,
} from "shared/match-logic/logic-errors";
import type { BuildAction } from "shared/schemas/action";
import type { UnitData } from "shared/schemas/unit-schemas";
import type { MatchWrapper } from "shared/wrappers/match";
import type { PlayerSlot } from "../../../schemas/player-slot";
import { unitPropertiesMap } from "../../game-constants/unit-properties";
import type { MainActionToEvent } from "../handler-types";

export const buildActionToEvent: MainActionToEvent<BuildAction> = (match, action) => {
	const player = match.getCurrentTurnPlayer();

	if (match.rules.bannedUnitTypes.includes(action.unitType)) {
		return illegalActionError("Trying to build a banned unit type");
	}

	if (match.rules.labUnitTypes.includes(action.unitType) && !player.hasLab()) {
		return illegalActionError(
			"Trying to build a unit type that requires a lab, but no lab is owned",
		);
	}

	// TODO discuss how we handle "existing unit types" for each version

	if (player.getUnits().length >= match.rules.unitCapPerPlayer) {
		return illegalActionError("Unit cap already reached");
	}

	const { cost, facility } = unitPropertiesMap[action.unitType];
	const effectiveCost = player.getHooks()?.buildCost?.(cost, match) ?? cost;

	if (effectiveCost > player.data.funds) {
		return illegalActionError("You don't have enough funds to build this unit");
	}

	if (match.getUnit(action.position, "dont-throw") !== undefined) {
		return illegalActionError("Can't build where there's a unit already");
	}

	return match
		.getTile(action.position)
		.andThen((tile) => player.withOwned(tile))
		.andThen((tile) => {
			const hachiScopLandUnit =
				facility === "base" &&
				player.data.coId.name === "hachi" &&
				player.data.COPowerState === "super-co-power";

			if (tile.type !== facility && (!hachiScopLandUnit || tile.type !== "city")) {
				return illegalActionError("You can't build this unit in this facility");
			}

			return ok({
				type: "build" as const,
				unitType: action.unitType,
				position: action.position,
			});
		});
};

const createUnitFromBuildEvent = (playerSlot: PlayerSlot, event: BuildEvent): UnitData => {
	const { unitType } = event;

	const unitProperties = unitPropertiesMap[unitType];

	const partialUnit = {
		playerSlot,
		position: event.position,
		fuel: unitProperties.initialFuel,
		hp: 100,
		isReady: false,
	} satisfies Partial<UnitData>;

	if ("initialAmmo" in unitProperties) {
		const partialUnitWithAmmo = {
			...partialUnit,
			ammo: unitProperties.initialAmmo,
		} satisfies Partial<UnitData>;

		switch (unitType) {
			case "artillery":
			case "mech":
			case "tank":
			case "missile":
			case "rocket":
			case "mediumTank":
			case "neoTank":
			case "megaTank":
			case "battleCopter":
			case "bomber":
			case "fighter":
			case "battleship":
			case "pipeRunner":
			case "antiAir": {
				return {
					type: unitType,
					...partialUnitWithAmmo,
				};
			}
			case "stealth":
			case "sub": {
				return {
					type: unitType,
					...partialUnitWithAmmo,
					hiddenByAbility: false,
				};
			}
			case "carrier":
			case "cruiser": {
				return {
					type: unitType,
					...partialUnitWithAmmo,
					loadedUnits: [undefined, undefined],
				};
			}
		}
	}

	switch (unitType) {
		case "infantry":
		case "recon":
		case "blackBomb": {
			return {
				type: unitType,
				...partialUnit,
			};
		}
		case "apc":
		case "transportCopter": {
			return {
				type: unitType,
				...partialUnit,
				loadedUnits: [undefined],
			};
		}
		case "blackBoat":
		case "lander": {
			return {
				type: unitType,
				...partialUnit,
				loadedUnits: [undefined, undefined],
			};
		}
		default: {
			// TODO only so that typescript doesn't error / break CI, but still a TODO
			throw new Error("TODO :)");
		}
	}
};

export const applyBuildEvent = (
	match: MatchWrapper,
	event: BuildEvent,
): Result<void, TileOutOfBoundsStateError | HooksStateError> => {
	const player = match.getCurrentTurnPlayer();

	player.data.funds -= unitPropertiesMap[event.unitType].cost;
	return player
		.addUnwrappedUnit(createUnitFromBuildEvent(player.data.slot, event))
		.map(() => void 0);
};
