import { ok } from "neverthrow";
import type { COProperties } from "../../../co";

export const sonjaAW2: COProperties = {
	displayName: "Sonja",
	gameVersion: "AW2",
	dayToDay: {
		description:
			"Units have 1 additional vision range (during FOW), their stats are hidden to the enemies, have 10% bad luck and their counter attacks deal 50% extra damage.",
		hooks: {
			// counters handled in calculateDamage
			maxBadLuck: () => ok(10),
			// vision handled in unit class
		},
	},
	powers: {
		COPower: {
			name: "Enhanced Vision",
			description:
				"Units gain +1 additional vision range (for a total of +2), and all woods and reefs inside vision range are revealed.",
			stars: 3,
			hooks: {
				// woods and reefs in vision handler
				// vision handled in unit class
			},
		},
		superCOPower: {
			name: "Counter Break",
			description:
				"Units gain +1 additional vision range (for a total of +2), and all woods and reefs inside vision range are revealed. Units attack first when being attacked.",
			stars: 5,
			hooks: {
				// attacking first considered in attack event generation
				// vision handled in unit class
			},
		},
	},
};
