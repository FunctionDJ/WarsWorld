import { ok } from "neverthrow";
import { arrayAtOrThrow } from "shared/array-utilities";
import { illegalActionError } from "shared/match-logic/logic-errors";
import type { COProperties } from "../../../co";
import { getRandomMeteorPosition } from "./get-meteor-position";

export const sturmAW2: COProperties = {
	displayName: "Sturm",
	gameVersion: "AW2",
	dayToDay: {
		description:
			"Units have +20% firepower and +20% defense. All terrain movement cost is reduced to 1 (doesn't apply in snow).",
		hooks: {
			movementCost: (_value, unit) => {
				if (unit.player.match.getCurrentWeather() !== "snow") {
					return ok(1);
				}

				return ok();
			},
			attack: () => ok(120),
			defense: () => ok(120),
		},
	},
	powers: {
		superCOPower: {
			name: "Meteor Strike",
			description:
				"Units gain an additional +20% firepower and +20% defense. Deals 8 HP of damage to all units at a distance less or equal than 2 from the chosen position, centered on a unit. The meteor prioritises the most unit value in damages (allied units are dealt damage as well, and contribute negatively to the unit value calculation).",
			stars: 10,
			calculatePositions: (player) => [getRandomMeteorPosition(player, 8, false)],
			instantEffect(player, positions) {
				if (positions?.length !== 1) {
					return illegalActionError("Did not get exactly 1 meteor position");
				}

				player.match.damageUntil1HPInRadius({
					radius: 2,
					visualHpAmount: 8,
					epicenter: arrayAtOrThrow(positions, 0),
				});

				return ok();
			},
			hooks: {
				attack: () => ok(140),
				defense: () => ok(140),
			},
		},
	},
};
