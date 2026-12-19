/* eslint-disable no-debugger */
/* eslint-disable @typescript-eslint/explicit-module-boundary-types */
/* eslint-disable @typescript-eslint/explicit-function-return-type */

import { err } from "neverthrow";

type FromErrorFactory<Factory extends (...arguments_: never[]) => { error: unknown }> =
	ReturnType<Factory>["error"];

export interface WWError {
	type: string;
	stack?: string;
	content: unknown;
}

export const illegalActionError = <
	const SubType extends string | { subType: string; message?: string },
>(
	content: SubType,
) => {
	debugger;

	return err({
		type: "illegal-action",
		stack: new TypeError("_").stack,
		content,
	} as const);
};

export type IllegalActionError = FromErrorFactory<typeof illegalActionError>;

export interface InvalidStateError extends WWError {
	type: "invalid-state";
	content: string | { subType: string; message?: string };
	subError?: InvalidStateError;
}

export const invalidStateError = <
	const SubType extends string | { subType: string; message?: string },
>(
	content: SubType,
	subError?: InvalidStateError,
) => {
	debugger;

	return err({
		type: "invalid-state",
		stack: new TypeError("_").stack,
		content,
		subError,
	} as const);
};

export const notOwnedStateError = () =>
	illegalActionError({
		subType: "not-owned",
		message: "Invalid action on tile or unit not owned by player",
	});

export const outOfRangeError = () =>
	illegalActionError({
		subType: "out-of-range",
		message: "Target is out of range for this unit",
	});

export const unitCantAttackError = () =>
	illegalActionError({
		subType: "unit-cant-attack",
		message: "Unit cannot attack",
	});

export type UnitCantAttackActionError = FromErrorFactory<typeof unitCantAttackError>;

export const unloadPositionError = () =>
	illegalActionError({
		subType: "unload-position",
		message: "One of the positions for unload is invalid",
	});

export const outOfBoundsActionError = () =>
	illegalActionError({
		subType: "out-of-bounds",
		message: "Some position is out of bounds",
	});

export const outOfBoundsStateError = () =>
	invalidStateError({
		subType: "out-of-bounds",
		message: "Some position is out of bounds",
	});

export const notATransportStateError = () =>
	invalidStateError({
		subType: "not-a-transport",
		message: "Unit is not a transport",
	});

export const tileOutOfBoundsStateError = () =>
	invalidStateError({
		subType: "tile-out-of-bounds",
		message: "Tile position is out of bounds",
	});

export const hooksStateError = (subError?: InvalidStateError | IllegalActionError) =>
	invalidStateError({
		subType: "hooks",
		message: "An error occurred in one of the hooks",
		subError,
	});

export type HooksStateError = FromErrorFactory<typeof hooksStateError>;

export type NotOwnedStateError = FromErrorFactory<typeof notOwnedStateError>;

export type NotATransportStateError = FromErrorFactory<typeof notATransportStateError>;

export type OutOfBoundsActionError = FromErrorFactory<typeof outOfBoundsActionError>;
export type OutOfBoundsStateError = FromErrorFactory<typeof outOfBoundsStateError>;
export type TileOutOfBoundsStateError = FromErrorFactory<typeof tileOutOfBoundsStateError>;
