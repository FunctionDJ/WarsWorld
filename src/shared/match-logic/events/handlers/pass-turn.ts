import { err, ok, Result } from "neverthrow";
import type { PassTurnEvent, Turn } from "shared/events";
import { getRandomWeather } from "shared/match-logic/weather";
import type { PassTurnAction } from "shared/schemas/action";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import type { Unit } from "shared/wrappers/unit";
import type { RO } from "shared/ww-readonly";
import type { ApplyEvent, MainActionToEvent } from "../handler-types";
import { getTurnFuelConsumption } from "./passTurn/consume-fuel-and-crash";
import { propertyRepairAndResupply } from "./passTurn/property-repair-and-resupply";
import { updateWeather } from "./passTurn/update-weather";

function getNewWeather(nextTurnPlayer: RO<PlayerInMatchWrapper>): Turn["newWeather"] {
	const { match } = nextTurnPlayer;

	if (match.playerToRemoveWeatherEffect !== undefined) {
		if (
			match.playerToRemoveWeatherEffect.data.slot === nextTurnPlayer.data.slot &&
			match.weatherDaysLeft - 1 <= 0
		) {
			// after non-clear weather, clear weather is always forced for at least one turn
			// (no random weather on the turn we're passing to, unless that player uses a power)
			return "clear";
		}

		// weather stays the same when there's a "playerToRemoveWeatherEffect" and it's not clearing
		return;
	}

	if (match.rules.weatherSetting === "random") {
		return getRandomWeather(match);
	}

	return;
}

export const passTurnActionToEvent: MainActionToEvent<PassTurnAction> = (match, action) => {
	const turns: Turn[] = [];

	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
	turnLoop: while (true) {
		const nextTurnPlayerResult = match.getCurrentTurnPlayer().getNextAlivePlayer();

		if (nextTurnPlayerResult.isErr()) {
			return err(nextTurnPlayerResult.error);
		}

		const nextTurnPlayer = nextTurnPlayerResult.value;

		unitLoop: for (const unit of nextTurnPlayer.getUnits()) {
			if (unit.properties.facility === "base") {
				// land units can't crash
				continue unitLoop;
			}

			const tileResult = unit.getTile();

			if (tileResult.isErr()) {
				return err(tileResult.error);
			}

			const tile = tileResult.value;
			const isInRepairFacility = unit.properties.facility === tile.type;

			// if units are on top of a repair property, they can't crash
			if (!isInRepairFacility || !unit.player.owns(tile)) {
				const fuelConsumption = getTurnFuelConsumption(unit);
				const fuelAfterConsumption = unit.getFuel() - fuelConsumption;
				const willCrash = fuelAfterConsumption <= 0;

				if (willCrash && nextTurnPlayer.getUnits().length === 0) {
					// i'm pretty sure even on a turn where a player gets eliminated due to crashing
					// the game still generates a random weather first and sets it if applicable.
					turns.push({
						newWeather: getNewWeather(nextTurnPlayer),
						eliminationReason: "all-units-crashed",
					});

					const singleTeamAlive =
						match.teams.filter((t) => t.players.some((p) => p.data.status === "alive")).length <= 1;

					if (singleTeamAlive) {
						break turnLoop; // TODO not quite sure what should happen then. some MatchEndEvent logic i guess. maybe another field on PassTurnEvent?
					}

					continue turnLoop;
				}
			}
		}

		turns.push({ newWeather: getNewWeather(nextTurnPlayer) });
		break turnLoop;
	}

	return ok({
		...action,
		turns,
	});
};

export const applyPassTurnEvent: ApplyEvent<PassTurnEvent> = (match, event) => {
	/**
	 * Things that probably need to be done here (ordered by best effort)
	 *
	 * - day limit tracking if the turns have looped back around (= "next day") and maybe ending the match
	 * - (done) unwait all current player units
	 * - (done) disable other player CO powers
	 * - random weather or d2d weather influence (use getRandomWeather!!)
	 * - (done) active power weather removal
	 * - (done) funds
	 * - (done) repairs
	 * - (done) fuel drain
	 * - (done) refuel (property + apc/blackboat)
	 */

	for (const turn of event.turns) {
		// TODO when we pass multiple turns, getCurrentTurnPlayer relies on the just eliminated / previous player still having a turn
		// i'm just marking this in case this doesn't work as planned.
		const lastTurnPlayer = match.getCurrentTurnPlayer();
		unwaitUnits(lastTurnPlayer);
		lastTurnPlayer.data.hasCurrentTurn = false;
		const nextTurnPlayer = lastTurnPlayer.getNextAlivePlayer()._unsafeUnwrap();
		nextTurnPlayer.data.hasCurrentTurn = true;
		nextTurnPlayer.data.COPowerState = "no-power";
		updateWeather(nextTurnPlayer, turn.newWeather);
		nextTurnPlayer.data.funds += nextTurnPlayer.getFundsPerTurn();

		// update units
		for (const unit of nextTurnPlayer.getUnits()) {
			const tileResult = unit.getTile();

			if (tileResult.isErr()) {
				return err(tileResult.error);
			}

			const tile = tileResult.value;

			const isInRepairFacility =
				unit.properties.facility === tile.type ||
				(unit.properties.facility === "base" && (tile.type === "city" || tile.type === "hq"));

			// if units are on top of a repair property, they can't crash
			if (isInRepairFacility && unit.player.owns(tile)) {
				propertyRepairAndResupply(unit);
			} else {
				const fuelConsumed = getTurnFuelConsumption(unit);
				unit.drainFuel(fuelConsumed);

				if (unit.properties.facility !== "base" && unit.getFuel() <= 0) {
					// unit crashes
					// (has to be done here cause eagle copters consume 0 fuel per turn, but still crash if they start turn at 0 fuel)
					const removeResult = unit.remove();

					if (removeResult.isErr()) {
						return err(removeResult.error);
					}
				}
			}

			APCresupply(unit);
		}
	}

	// TODO improve this. maybe later. not priority
	return Result.combine(
		match.teams.map((team) => team.vision?.recalculateVision(team.getUnits()) ?? ok()),
	).map(() => void 0);
};

function unwaitUnits(player: PlayerInMatchWrapper): void {
	for (const unit of player.getUnits()) {
		unit.data.isReady = true;
	}
}

function APCresupply(unit: Unit): void {
	if (unit.data.type === "apc") {
		for (const neighbourUnit of unit.getNeighbouringUnits()) {
			if (unit.player.owns(neighbourUnit)) {
				neighbourUnit.resupply();
			}
		}
	}
}
