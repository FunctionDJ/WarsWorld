import { Result } from "neverthrow";
import type { COProperties } from "../../../co";

export const kindleAWDS: COProperties = {
	displayName: "Kindle",
	gameVersion: "AWDS",
	dayToDay: {
		description: "Units have +40% firepower on top of properties (air units included).",
		hooks: {
			attack: ({ attacker }) =>
				attacker.getTile().map((tile) => ("playerSlot" in tile ? 140 : undefined)),
		},
	},
	powers: {
		COPower: {
			name: "Urban Blight",
			description:
				"Units gain +40% more firepower on top of properties. Enemy units on top of a property lose 3 HP.",
			stars: 3,
			instantEffect(player) {
				const unitsAndTilesResult = Result.combine(
					player.team.getEnemyUnits().map((unit) => unit.getTile().map((tile) => ({ unit, tile }))),
				);

				return unitsAndTilesResult.map((unitsAndTiles) => {
					for (const { unit, tile } of unitsAndTiles) {
						if ("playerSlot" in tile) {
							unit.damageUntil1HP(3);
						}
					}
				});
			},
			hooks: {
				attack: ({ attacker }) =>
					attacker.getTile().map((tile) => ("playerSlot" in tile ? 180 : undefined)),
			},
		},
		superCOPower: {
			name: "High Society",
			description:
				"Units gain +80% more firepower on top of properties, and all units gain an additional +3% firepower per property owned.",
			stars: 6,
			hooks: {
				attack: ({ attacker }) => {
					let bonusFirepower = 0;

					for (const tile of attacker.player.match.changeableTiles) {
						if ("playerSlot" in tile && attacker.player.owns(tile)) {
							bonusFirepower += 3;
						}
					}

					// TODO some conflicting info: AWBW says SCOP is +130% (+bonus
					// AW fandom wiki says:
					// "Grants her Units an astounding 90% firepower boost when attacking on properties (from 140%),
					// making her firepower 230% on all property spaces" (+bonus)

					return attacker
						.getTile()
						.map((tile) => ("playerSlot" in tile ? 220 + bonusFirepower : 100 + bonusFirepower));
				},
			},
		},
	},
};
