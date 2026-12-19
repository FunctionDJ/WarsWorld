/* eslint-disable max-lines */
import { ok, Result } from "neverthrow";
import { getVisualHP } from "shared/get-visual-hp";
import { hookResultOr } from "shared/match-logic/co-hooks";
import { unitPropertiesMap } from "shared/match-logic/game-constants/unit-properties";
import type { UnitProperties } from "shared/match-logic/game-constants/unit-properties-utilities";
import type {
	HooksStateError,
	InvalidStateError,
	NotATransportStateError,
	TileOutOfBoundsStateError,
	UnitCantAttackActionError,
	WWError,
} from "shared/match-logic/logic-errors";
import {
	invalidStateError,
	notATransportStateError,
	tileOutOfBoundsStateError,
	unitCantAttackError,
} from "shared/match-logic/logic-errors";
import { clamp } from "shared/math-utilities";
import type { Direction } from "shared/schemas/direction";
import type { Position } from "shared/schemas/position";
import type { Tile } from "shared/schemas/tile";
import type { UnitData } from "shared/schemas/unit-schemas";
import { safeRemoveFromArray, throwIfUndefined } from "shared/throw-helper";
import { getBaseMovementCost } from "../match-logic/movement-cost";
import { getWeatherSpecialMovement } from "../match-logic/weather";
import type { PlayerInMatchWrapper } from "./player-in-match";

export class Unit {
	public readonly properties: UnitProperties;

	constructor(
		public readonly player: PlayerInMatchWrapper,
		public readonly data: UnitData,
	) {
		this.properties = unitPropertiesMap[data.type];
	}

	/**
	 * subs or stealths
	 */
	isHiddenByAbility(): boolean {
		return "hiddenByAbility" in this.data && this.data.hiddenByAbility;
	}

	getFuel(): number {
		return this.data.fuel;
	}

	/** returns HP or 100 if hidden because of Sonja (happens only client-side) */
	getHPOr100(): number {
		return this.data.hp === "sonja-hidden" ? 100 : this.data.hp;
	}

	/**
	 * returning `undefined` means this unit doesn't use ammo
	 */
	getAmmo(): number | undefined {
		if (!("ammo" in this.data)) {
			return;
		}

		return this.data.ammo;
	}

	/** 1-10, whole numbers */
	getVisualHP(): number {
		return getVisualHP(this.data.hp);
	}

	getTile(): Result<Tile, TileOutOfBoundsStateError> {
		return this.player.match
			.getTile(this.data.position)
			.mapErr(() => tileOutOfBoundsStateError().error);
	}

	getNeighbouringUnits(): readonly Unit[] {
		const neighbourPositions = this.data.position.getNeighbours();

		return this.player.match.units.filter((unit) =>
			neighbourPositions.some((p) => p.isSame(unit.data.position)),
		);
	}

	// TODO checking fuel twice?
	getMovementPoints(): Result<number, WWError> {
		const { movementPoints } = this.properties;

		const hook = this.player.getHooks()?.movementPoints;

		if (hook === undefined) {
			return ok(Math.min(movementPoints, this.data.fuel));
		}

		return hook(movementPoints, this).map((modifiedMovement) =>
			Math.min(modifiedMovement ?? movementPoints, this.data.fuel),
		);
	}

	/**
	 * returns the amount of movement points which must be spent to *enter* the tile
	 * `undefined` means impassible terrain.
	 */
	getMovementCost(position: Position): Result<number | undefined, WWError> {
		return this.player.match.getTile(position).andThen((tile) => {
			const baseMovementCost = getBaseMovementCost(
				unitPropertiesMap[this.data.type].movementType,
				getWeatherSpecialMovement(this.player),
				tile.type,
				this.player.match.rules.gameVersion ?? this.player.data.coId.version,
			);

			if (baseMovementCost === undefined) {
				return ok(void 0);
			}

			return hookResultOr({
				fallback: baseMovementCost,
				hookResult: this.player.getHooks()?.movementCost?.(baseMovementCost, this),
			});
		});
	}

	getBuildCost(): number {
		return (
			this.player.getHooks()?.buildCost?.(this.properties.cost, this.player.match) ??
			this.properties.cost
		);
	}

	isIndirect(): boolean {
		if (!("attackRange" in this.properties)) {
			return false;
		}

		return this.properties.attackRange[1] > 1;
	}

	getAttackRange(): Result<{ minRange: number; maxRange: number }, UnitCantAttackActionError> {
		const unitProperties = unitPropertiesMap[this.data.type];

		if (!("attackRange" in unitProperties)) {
			return unitCantAttackError();
		}

		const weatherDebuff = this.player.match.getCurrentWeather() === "sandstorm" ? 1 : 0;
		const maximumAttackRange = unitProperties.attackRange[1] - weatherDebuff;
		const modifiedMaximumAttackRange =
			this.player.getHooks()?.attackRange?.(maximumAttackRange, this) ?? maximumAttackRange;

		// we'll need this logic to prevent e.g. Max from having
		// [2, 1] (invalid) artillery attack range in sandstorms.
		const limitedMaximumAttackRange = Math.max(
			unitProperties.attackRange[0],
			modifiedMaximumAttackRange,
		);
		return ok({ minRange: unitProperties.attackRange[0], maxRange: limitedMaximumAttackRange });
	}

	isInfantryOrMech(): boolean {
		return this.data.type === "infantry" || this.data.type === "mech";
	}

	isTransport(): boolean {
		return ["apc", "lander", "blackBoat", "carrier", "transportCopter", "cruiser"].includes(
			this.data.type,
		);
	}

	/**
	 * doesn't check for fuel or move range, just checks if current tile/position
	 * is passable (relevant for e.g. transports) and if destination tile is passable.
	 * as of writing only used by unload logic.
	 */
	canMoveTo(targetPosition: Position): Result<boolean, TileOutOfBoundsStateError> {
		/**
		 * units can't move to a position if their baseMovementCost
		 * is undefined for the destination AND their current position.
		 * current position / origin is relevant for e.g. loaded units in transports.
		 */

		const { player } = this;
		const { match } = player;
		const gameVersion = match.rules.gameVersion ?? player.data.coId.version;
		const { movementType } = this.properties;
		const weather = getWeatherSpecialMovement(player);

		return Result.combine(
			[this.data.position, targetPosition].map((position) =>
				match
					.getTile(position)
					.map((tile) => getBaseMovementCost(movementType, weather, tile.type, gameVersion)),
			),
		).map((results) => results.every((cost) => cost !== undefined));
	}

	setFuel(newFuel: number): void {
		this.data.fuel = clamp(0, newFuel, this.properties.initialFuel);
	}

	drainFuel(fuelAmount: number): void {
		this.setFuel(this.data.fuel - fuelAmount);
	}

	setAmmo(newAmmo: number): void {
		if (!("ammo" in this.data) || !("initialAmmo" in this.properties)) {
			return;
		}

		this.data.ammo = clamp(0, newAmmo, this.properties.initialAmmo);
	}

	// eslint-disable-next-line @eslint-react/no-unnecessary-use-prefix
	useOneAmmo(): void {
		this.setAmmo((this.getAmmo() ?? 1) - 1);
	}

	resupply(): void {
		this.setFuel(this.properties.initialFuel);

		if ("initialAmmo" in this.properties) {
			this.setAmmo(this.properties.initialAmmo);
		}
	}

	/**
	 * IMPORTANT!
	 * Param is VISUAL hp, since all sources of damaging without killing
	 * are "multiples of 10" (nothing does 25 damage, for example)
	 */
	damageUntil1HP(visualHpAmount: number): void {
		if (this.data.hp === "sonja-hidden") {
			return;
		}

		this.data.hp = Math.max(1, this.data.hp - visualHpAmount * 10);
	}

	/**
	 * IMPORTANT!
	 * Param is VISUAL hp, since all sources of healing round the up to
	 * the highest "real" hp that corresponds to the resulting visual hp.
	 */
	heal(visualHpAmount: number): void {
		if (this.data.hp === "sonja-hidden") {
			return;
		}

		const newVisualHP = this.getVisualHP() + visualHpAmount;
		this.data.hp = Math.min(10, newVisualHP) * 10;
	}

	/**
	 * Unit WILL die if hp is set to 0
	 */
	setHp(newPreciseHp: number): Result<void, TileOutOfBoundsStateError | HooksStateError> {
		if (this.data.hp === "sonja-hidden") {
			return ok();
		}

		this.data.hp = Math.max(0, Math.min(100, newPreciseHp));

		if (this.data.hp === 0) {
			return this.remove();
		}

		return ok();
	}

	/**
	 * used by at least the "destroy" action
	 */
	remove(): Result<void, TileOutOfBoundsStateError | HooksStateError> {
		return (
			this.player.team.vision?.removeUnitVision(this).map(() => {
				// [improvement] maybe `u => u === this` could work ..?
				safeRemoveFromArray(this.player.match.units, (u) =>
					u.data.position.isSame(this.data.position),
				);
			}) ?? ok()
		);
	}

	getLoadedUnit(slot: 1 | 2): Result<Unit, NotATransportStateError> {
		if (!("loadedUnits" in this.data)) {
			return notATransportStateError();
		}

		return ok(
			new Unit(this.player, {
				...throwIfUndefined(this.data.loadedUnits[slot === 1 ? 0 : 1]),
				playerSlot: this.data.playerSlot,
				isReady: false,
				position: this.data.position,
			}),
		);
	}

	unload({
		slot,
		direction,
	}: Readonly<{ slot: 1 | 2; direction: Direction }>): Result<void, InvalidStateError> {
		if (!("loadedUnits" in this.data)) {
			return invalidStateError("Not a transport");
		}

		const { loadedUnits } = this.data;

		return this.getLoadedUnit(slot)
			.andThen((loadedUnit) =>
				this.player.addUnwrappedUnit({
					...loadedUnit.data,
					position: this.data.position.addDirection(direction),
				}),
			)
			.map(() => {
				if (loadedUnits.length === 1) {
					loadedUnits[0] = undefined;
				} else {
					if (slot === 1) {
						// move loaded unit 2 to slot 1
						// eslint-disable-next-line @typescript-eslint/prefer-destructuring
						loadedUnits[0] = loadedUnits[1];
						loadedUnits[1] = undefined;
					} else {
						loadedUnits[1] = undefined;
					}
				}
			});
	}

	getVisionRange(): Result<number, TileOutOfBoundsStateError> {
		return this.getTile().map((tile) => {
			const { vision: baseVision } = unitPropertiesMap[this.data.type];
			const hasMountainBonus = this.isInfantryOrMech() && tile.type === "mountain";

			let withSonjaMods = baseVision;

			if (this.player.data.coId.name === "sonja") {
				switch (this.player.data.COPowerState) {
					case "no-power": {
						withSonjaMods += 1;
						break;
					}
					case "co-power": {
						withSonjaMods += this.player.data.coId.version === "AW1" ? 3 : 2;
						break;
					}
					case "super-co-power": {
						withSonjaMods += 3;
						break;
					}
				}
			}

			const coVisionRange = withSonjaMods + (hasMountainBonus ? 3 : 0);

			const weatherVisionRange =
				this.player.match.getCurrentWeather() === "rain" ? coVisionRange - 1 : coVisionRange;

			return Math.max(weatherVisionRange, 0);
		});
	}
}
