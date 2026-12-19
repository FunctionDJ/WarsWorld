import { ok } from "neverthrow";
import type { COProperties } from "../../../co";

export const eagleAW2: COProperties = {
	displayName: "Eagle",
	gameVersion: "AW2",
	dayToDay: {
		description:
			"Air units have +15% firepower and +10% defense, and consume -2 fuel per day. Naval units have -30% firepower.",
		hooks: {
			attack({ attacker }) {
				switch (attacker.properties.facility) {
					case "airport": {
						return ok(115);
					}
					case "port": {
						return ok(70);
					}
				}

				return ok();
			},
			defense({ attacker }) {
				if (attacker.properties.facility === "airport") {
					return ok(110);
				}

				return ok();
			},
		},
	},
	powers: {
		COPower: {
			name: "Lightning Drive",
			stars: 3,
			description: "Air units gain +15% firepower and +10% defense.",
			hooks: {
				attack({ attacker }) {
					if (attacker.properties.facility === "airport") {
						return ok(130);
					}

					return ok();
				},
				defense({ attacker }) {
					if (attacker.properties.facility === "airport") {
						return ok(120);
					}

					return ok();
				},
			},
		},
		superCOPower: {
			name: "Lightning Strike",
			description:
				"Air units gain +15% firepower and +10% defense. All non-footsoldier units may move and fire again, even if built this turn.",
			stars: 9,
			instantEffect(player) {
				for (const playerUnit of player.getUnits().filter((unit) => !unit.isInfantryOrMech())) {
					playerUnit.data.isReady = true;
				}

				return ok();
			},
			hooks: {
				attack({ attacker }) {
					if (attacker.properties.facility === "airport") {
						return ok(130);
					}

					return ok();
				},
				defense({ attacker }) {
					if (attacker.properties.facility === "airport") {
						return ok(120);
					}

					return ok();
				},
			},
		},
	},
};
