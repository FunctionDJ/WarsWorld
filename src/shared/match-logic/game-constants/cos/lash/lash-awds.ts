import { ok } from "neverthrow";
import type { COProperties } from "../../../co";
import { getTerrainDefenseStars } from "../../terrain-properties";
import { lashAW2 } from "./lash-aw2";

export const lashAWDS: COProperties = {
	...lashAW2,
	gameVersion: "AWDS",
	dayToDay: {
		description: "Units gain 5% firepower per terrain star (air units don't get terrain stars).",
		hooks: {
			attack({ attacker }) {
				if (attacker.properties.facility === "airport") {
					return ok();
				}

				return attacker.getTile().map((tile) => 100 + 5 * getTerrainDefenseStars(tile.type));
			},
		},
	},
	powers: {
		...lashAW2.powers,
		superCOPower: {
			name: "Prime Tactics",
			stars: 7,
			description:
				"Terrain stars are doubled, and all terrain movement cost is reduced to 1 (doesn't apply in snow).",
			hooks: {
				terrainStars: (v) => ok(v * 2),
				movementCost: (_value, unit) => {
					if (unit.player.match.getCurrentWeather() !== "snow") {
						return ok(1);
					}

					return ok();
				},
				// needs a "redefinition" because bonus terrain stars is calculated after the firepower bonuses
				attack({ attacker }) {
					if (attacker.properties.facility === "airport") {
						return ok();
					}

					return attacker.getTile().map((tile) => 100 + 10 * getTerrainDefenseStars(tile.type));
				},
			},
		},
	},
};
