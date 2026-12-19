import { err, ok, type Result } from "neverthrow";
import type { Tile } from "shared/schemas/tile";
import type { InvalidStateError } from "./logic-errors";

const notCapturableError = {
	type: "invalid-state",
	content: {
		subType: "not-capturable",
		message: "Tile is not capturable",
	} as const,
} satisfies InvalidStateError;

export type TileIsNotCapturableStateError = typeof notCapturableError;

export const tileWithPlayerSlot = (
	tile: Tile,
): Result<Extract<Tile, { playerSlot: number }>, TileIsNotCapturableStateError> =>
	"playerSlot" in tile ? ok(tile) : err(notCapturableError);

const noHPError = {
	type: "invalid-state",
	content: {
		subType: "no-hp",
		message: "Tile doesn't have HP",
	} as const,
} satisfies InvalidStateError;

export type TileHasNoHPStateError = typeof noHPError;

export const tileWithHP = (
	tile: Tile,
): Result<Extract<Tile, { hp: number }>, TileHasNoHPStateError> =>
	"hp" in tile ? ok(tile) : err(noHPError);
