import type { Result } from "neverthrow";
import type { WWError } from "shared/match-logic/logic-errors";
import type { MatchWrapper } from "shared/wrappers/match";
import type { DeleteEvent } from "../../../events";
import type { DeleteAction } from "../../../schemas/action";
import type { MainActionToEvent } from "../handler-types";

export const deleteActionToEvent: MainActionToEvent<DeleteAction> = (match, action) => {
	const player = match.getCurrentTurnPlayer();
	const deletedUnit = match.getUnit(action.position);

	return player.withOwned(deletedUnit).map(() =>
		player.getUnits().length <= 1
			? {
					...action,
					eliminationReason: "all-units-destroyed",
				}
			: action,
	);
};

export const applyDeleteEvent = (match: MatchWrapper, event: DeleteEvent): Result<void, WWError> =>
	match.getUnit(event.position).remove();
