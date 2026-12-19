import { ok } from "neverthrow";
import type { COProperties } from "../../../co";

export const samiAW1: COProperties = {
	displayName: "Sami",
	gameVersion: "AW1",
	dayToDay: {
		description:
			"Footsoldiers have +20% firepower and +10% defense, and capture at 1.5 times the normal rate (rounded down). Transport units have +1 movement point. Other direct units have -10% firepower.",
		hooks: {
			// capturing handled in ability event
			movementPoints: (points, unit) => {
				if (unit.isTransport()) {
					return ok(points + 1);
				}

				return ok();
			},
			attack: ({ attacker }) => {
				if (attacker.isInfantryOrMech()) {
					return ok(120);
				}

				if (!attacker.isIndirect()) {
					return ok(90);
				}

				return ok();
			},
			defense: ({ attacker }) => {
				if (attacker.isInfantryOrMech()) {
					return ok(110);
				}

				return ok();
			},
		},
	},
	powers: {
		COPower: {
			name: "Double Time",
			description:
				"Footsoldiers gain 1 movement, 20% firepower and 10% defense, and all terrain cost is reduced to 1 (only for footsoldiers).",
			stars: 2.5, // xdd
			hooks: {
				movementPoints: (points, unit) => {
					if (unit.isTransport()) {
						return ok(points + 1);
					}

					if (unit.isInfantryOrMech()) {
						return ok(points + 1);
					}

					return ok();
				},
				movementCost: (_value, unit) => {
					if (unit.isInfantryOrMech()) {
						return ok(1);
					}

					return ok();
				},
				attack: ({ attacker }) => {
					if (attacker.isInfantryOrMech()) {
						return ok(140);
					}

					if (!attacker.isIndirect()) {
						return ok(90);
					}

					return ok();
				},
				defense: ({ attacker }) => {
					if (attacker.isInfantryOrMech()) {
						return ok(120);
					}

					return ok();
				},
			},
		},
	},
};
