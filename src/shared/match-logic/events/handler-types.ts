import type { Result } from "neverthrow";
import type { MainEventWithSubEvents, SubEvent } from "shared/events";
import type { MainAction, SubAction } from "shared/schemas/action";
import type { Position } from "shared/schemas/position";
import type { MatchWrapper } from "shared/wrappers/match";
import type { RO } from "shared/ww-readonly";
import type { IllegalActionError, InvalidStateError, WWError } from "../logic-errors";

export type MainActionToEvent<T extends MainAction> = (
	match: RO<MatchWrapper>,
	action: T,
) => Result<
	Extract<MainEventWithSubEvents, { type: T["type"] }>,
	IllegalActionError | InvalidStateError
>;

export type SubActionToEvent<T extends SubAction> = (
	match: MatchWrapper,
	action: T,
	fromPosition: Position,
) => Result<Extract<SubEvent, { type: T["type"] }>, WWError>;

export type ApplyEvent<Event extends MainEventWithSubEvents | SubEvent> = (
	match: MatchWrapper,
	event: Event,
) => Result<void, WWError>;

export type ApplySubEvent<Event extends SubEvent> = (
	match: MatchWrapper,
	subEvent: Event,
	fromPosition: Position,
) => Result<void, WWError>;
