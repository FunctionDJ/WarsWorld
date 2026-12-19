import { ok } from "neverthrow";
import type { COProperties } from "../../../co";

export const jessAWDS: COProperties = {
	displayName: "Jess",
	gameVersion: "AWDS",
	dayToDay: {
		description: "Ground vehicles have +20% firepower. Air and naval units have -10% firepower.",
		hooks: {
			attack: ({ attacker }) => {
				if (attacker.properties.facility === "base" && !attacker.isInfantryOrMech()) {
					return ok(120);
				}

				return ok(90);
			},
		},
	},
	powers: {
		COPower: {
			name: "Turbo Charge",
			description:
				"Supplies all units (fuel and ammo). Ground vehicles gain +20% firepower and +1 movement.",
			stars: 3,
			instantEffect(player) {
				for (const unit of player.getUnits()) {
					unit.resupply();
				}

				return ok();
			},
			hooks: {
				attack: ({ attacker }) => {
					if (attacker.properties.facility === "base" && !attacker.isInfantryOrMech()) {
						return ok(140);
					}

					return ok(90);
				},
				movementPoints: (points, unit) => {
					if (unit.properties.facility === "base" && !unit.isInfantryOrMech()) {
						return ok(points + 1);
					}

					return ok();
				},
			},
		},
		superCOPower: {
			name: "Overdrive",
			description:
				"Supplies all units (fuel and ammo). Ground vehicles gain +40% firepower and +2 movement.",
			stars: 6,
			instantEffect(player) {
				for (const unit of player.getUnits()) {
					unit.resupply();
				}

				return ok();
			},
			hooks: {
				attack: ({ attacker }) => {
					if (attacker.properties.facility === "base" && !attacker.isInfantryOrMech()) {
						return ok(160);
					}

					return ok(90);
				},
				movementPoints: (points, unit) => {
					if (unit.properties.facility === "base" && !unit.isInfantryOrMech()) {
						return ok(points + 2);
					}

					return ok();
				},
			},
		},
	},
};
