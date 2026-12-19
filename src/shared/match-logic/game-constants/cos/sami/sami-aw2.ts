import { ok } from "neverthrow";
import type { COProperties } from "../../../co";

export const samiAW2: COProperties = {
	displayName: "Sami",
	gameVersion: "AW2",
	dayToDay: {
		description:
			"Footsoldiers have +30% firepower and capture at 1.5 times the normal rate (rounded down). Transport units have +1 movement point. Other direct units have -10% firepower.",
		hooks: {
			movementPoints: (points, unit) => {
				if (unit.isTransport()) {
					return ok(points + 1);
				}

				return ok();
			},
			attack: ({ attacker }) => {
				if (attacker.isInfantryOrMech()) {
					return ok(130);
				}

				if (!attacker.isIndirect()) {
					return ok(90);
				}

				return ok();
			},
		},
	},
	powers: {
		COPower: {
			name: "Double Time",
			description: "Footsoldiers gain 1 movement and +20% firepower.",
			stars: 3,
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
				attack: ({ attacker }) => {
					if (attacker.isInfantryOrMech()) {
						return ok(150);
					}

					if (!attacker.isIndirect()) {
						return ok(90);
					}

					return ok();
				},
			},
		},
		superCOPower: {
			name: "Victory March",
			description:
				"Footsoldiers gain 2 movement, +50% firepower and the ability to capture instantly.",
			stars: 8,
			hooks: {
				// capturing handled in abiltiy event
				movementPoints: (points, unit) => {
					if (unit.isTransport()) {
						return ok(points + 1);
					}

					if (unit.isInfantryOrMech()) {
						return ok(points + 2);
					}

					return ok();
				},
				attack: ({ attacker }) => {
					if (attacker.isInfantryOrMech()) {
						return ok(180);
					}

					if (!attacker.isIndirect()) {
						return ok(90);
					}

					return ok();
				},
			},
		},
	},
};
