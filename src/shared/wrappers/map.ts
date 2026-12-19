import type { WWMap } from "generated/browser";
import { ok, type Result } from "neverthrow";
import { arrayAtOrThrow } from "shared/array-utilities";
import {
	outOfBoundsStateError,
	tileOutOfBoundsStateError,
	type OutOfBoundsStateError,
	type TileOutOfBoundsStateError,
} from "shared/match-logic/logic-errors";
import { Position } from "shared/schemas/position";
import type { Tile } from "shared/schemas/tile";
import type { RO } from "shared/ww-readonly";

export class MapWrapper {
	public readonly width: number;
	public readonly height: number;

	constructor(public readonly data: RO<WWMap>) {
		this.width = arrayAtOrThrow(this.data.tiles, 0).length;
		this.height = this.data.tiles.length;
	}

	withTile(position: Position): Result<Tile, TileOutOfBoundsStateError> {
		return this.withInBounds(position)
			.mapErr(() => tileOutOfBoundsStateError().error)
			.map(() => {
				const row = arrayAtOrThrow(this.data.tiles, position.data[1]);
				return arrayAtOrThrow(row, position.data[0]);
			});
	}

	isOutOfBounds(position: Position): boolean {
		const { data } = position;
		return data[0] < 0 || data[0] >= this.width || data[1] < 0 || data[1] >= this.height;
	}

	withInBounds(position: Position): Result<Position, OutOfBoundsStateError> {
		return this.isOutOfBounds(position) ? outOfBoundsStateError() : ok(position);
	}

	allPositions(): Position[] {
		const positions: Position[] = [];

		for (let y = 0; y < this.height; y++) {
			for (let x = 0; x < this.width; x++) {
				positions.push(new Position([x, y]));
			}
		}

		return positions;
	}
}
