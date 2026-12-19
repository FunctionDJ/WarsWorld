import { ok } from "neverthrow";
import type { COProperties } from "../../../co";

export const eagleAW1: COProperties = {
	displayName: "Eagle",
	gameVersion: "AW1",
	dayToDay: {
		description:
			"Air units have +15% firepower and +10% defense, and consume -2 fuel per day. Naval units have -20% firepower.",
		hooks: {
			attack({ attacker }) {
				switch (attacker.properties.facility) {
					case "airport": {
						return ok(115);
					}
					case "port": {
						return ok(80);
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
			name: "Lightning Strike",
			description:
				"All non-footsoldier units may move and fire again, even if built this turn. All units (including footsoldiers) are affected with -20% damage and -30% defense (including power boost).",
			stars: 5,
			instantEffect(player) {
				for (const playerUnit of player.getUnits().filter((unit) => !unit.isInfantryOrMech())) {
					playerUnit.data.isReady = true;
				}

				return ok();
			},
			hooks: {
				attack({ attacker }) {
					switch (attacker.properties.facility) {
						case "airport": {
							return ok(85);
						} // 115 + (-10 - 20) = 85, -10 to counteract the passive +10, which is not +10 in aw1 but whatever power boost
						case "port": {
							return ok(50);
						}
						default: {
							return ok(70);
						}
					}
				},
				defense({ attacker }) {
					if (attacker.properties.facility === "airport") {
						return ok(80);
					}

					return ok(60);
				},
			},
		},
	},
};
