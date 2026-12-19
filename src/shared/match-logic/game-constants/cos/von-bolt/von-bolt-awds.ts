import { ok } from "neverthrow";
import { arrayAtOrThrow } from "shared/array-utilities";
import { illegalActionError } from "shared/match-logic/logic-errors";
import type { COProperties } from "../../../co";
import { getMissilePositions } from "../rachel/get-missile-positions";

export const vonBoltAWDS: COProperties = {
	displayName: "Von Bolt",
	gameVersion: "AWDS",
	dayToDay: {
		description: "Units have +10% firepower and defense.",
		hooks: {
			attack: () => ok(110),
			defense: () => ok(110),
		},
	},
	powers: {
		superCOPower: {
			name: "Ex Machina",
			description:
				"Creates a lightning bolt that strikes a position and deals 3 HP of damage and immobilizes all units at distance 2 or less from the center. The strike position is decided randomly between most HP or most value in damages, subtracting own units hp/value.",
			stars: 10,
			calculatePositions: (player) => {
				// vb and rachel share missile position calculations. vb can either get the hp or the value position (random).
				const missilePositions = getMissilePositions(player);
				return [arrayAtOrThrow(missilePositions, Math.floor(Math.random() * 2) + 1)];
			},
			instantEffect(player, positions) {
				if (positions?.length !== 1) {
					return illegalActionError("Did not get exactly 1 bolt position");
				}

				for (const unit of player.team.getEnemyUnits()) {
					if (unit.data.position.getDistance(arrayAtOrThrow(positions, 0)) <= 2) {
						unit.data.isReady = false;
						unit.damageUntil1HP(3);
					}
				}

				return ok();
			},
		},
	},
};
