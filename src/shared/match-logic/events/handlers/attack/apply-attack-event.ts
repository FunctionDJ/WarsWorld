import { err, ok, type Result } from "neverthrow";
import type { AttackEvent, EmittableAttackEvent } from "shared/events";
import { getVisualHP } from "shared/get-visual-hp";
import { invalidStateError, type InvalidStateError } from "shared/match-logic/logic-errors";
import type { Position } from "shared/schemas/position";
import type { MatchWrapper } from "shared/wrappers/match";
import { canAttackWithPrimary } from "./can-attack-with-primary";
import { getPowerChargeGain } from "./get-power-charge-gain";
import { applySashaFundsDamage, handleSashaScopFunds } from "./handle-sasha-scop-funds";

export const applyAttackEvent = (
	match: MatchWrapper,
	event: AttackEvent,
	position: Position,
): Result<void, InvalidStateError> => {
	const attacker = match.getUnit(position);
	const defender = match.getUnit(event.defenderPosition, "dont-throw");

	if (defender === undefined) {
		// pipe seam

		return match.getTile(event.defenderPosition).andThen((pipeTile) => {
			if (pipeTile.type !== "pipeSeam") {
				return invalidStateError("Received pipe seam attack event, but no pipe seam was found");
			}

			if (canAttackWithPrimary(attacker, "pipe-seam")) {
				attacker.useOneAmmo();
			}

			// hp updates (0 means removed)
			pipeTile.hp = event.defenderHP;
			return ok();
		});
	}

	// Calculate visible hp difference:
	const attackerHpDiff =
		attacker.getVisualHP() - getVisualHP(event.attackerHP ?? attacker.getHPOr100());

	const defenderHpDiff = defender.getVisualHP() - getVisualHP(event.defenderHP);

	handleSashaScopFunds(attacker, defender, attackerHpDiff, defenderHpDiff);

	const { attackerPowerCharge, defenderPowerCharge } = getPowerChargeGain(
		attacker,
		attackerHpDiff,
		defender,
		defenderHpDiff,
	);

	attacker.player.gainPowerCharge(attackerPowerCharge);
	defender.player.gainPowerCharge(defenderPowerCharge);

	if (canAttackWithPrimary(attacker, defender.data.type)) {
		attacker.useOneAmmo();
	}

	if (event.attackerHP !== undefined && canAttackWithPrimary(defender, attacker.data.type)) {
		defender.useOneAmmo();
	}

	// hp updates (+ removal if unit dies)

	return (event.defenderHP === 0 ? defender.remove() : defender.setHp(event.defenderHP)).andThen(
		() => {
			if (event.attackerHP !== undefined) {
				return event.attackerHP === 0 ? attacker.remove() : attacker.setHp(event.attackerHP);
			}

			return ok();
		},
	);
};

export const applyEmittableAttackEvent = (
	match: MatchWrapper,
	event: EmittableAttackEvent,
): Result<void, InvalidStateError> => {
	if (event.attacker) {
		// power charge
		if (event.attacker.powerChargeGained != undefined) {
			const player = match.getPlayerBySlot(event.attacker.playerSlot);
			player.gainPowerCharge(event.attacker.powerChargeGained);
		}

		if (event.attacker.position) {
			const attackerUnit = match.getUnit(event.attacker.position);

			// HP change
			if (event.attacker.HP != undefined) {
				if (event.attacker.HP === 0) {
					const removeResult = attackerUnit.remove();

					if (removeResult.isErr()) {
						return err(removeResult.error);
					}
				} else {
					const setHpResult = attackerUnit.setHp(event.attacker.HP);

					if (setHpResult.isErr()) {
						return err(setHpResult.error);
					}
				}
			}

			// ammo consumption (if usedAmmo is true)
			if (event.attacker.usedAmmo ?? false) {
				attackerUnit.useOneAmmo();
			}
		}

		// special case for Sasha SCOP (damage taken in funds for money)
		if (event.attacker.damageTakenInFunds != undefined && event.defender) {
			const defendingPlayer = match.getPlayerBySlot(event.defender.playerSlot);

			// ^ should always be true
			applySashaFundsDamage(defendingPlayer, event.attacker.damageTakenInFunds);
		}
	}

	if (event.defender) {
		// power charge
		if (event.defender.powerChargeGained != undefined) {
			const player = match.getPlayerBySlot(event.defender.playerSlot);
			player.gainPowerCharge(event.defender.powerChargeGained);
		}

		if (event.defender.position) {
			const defenderUnit = match.getUnit(event.defender.position, "dont-throw");

			if (defenderUnit === undefined) {
				// pipe seam

				const pipeTileResult = match.getTile(event.defender.position);

				if (pipeTileResult.isErr()) {
					return err(pipeTileResult.error);
				}

				const pipeTile = pipeTileResult.value;

				if (pipeTile.type !== "pipeSeam") {
					return invalidStateError("Received pipe seam attack event, but no pipe seam was found");
				}

				if (event.defender.HP != undefined) {
					// ^ should always be true
					pipeTile.hp = event.defender.HP;
				}
			} else {
				// HP change
				if (event.defender.HP != undefined) {
					if (event.defender.HP === 0) {
						const removeResult = defenderUnit.remove();

						if (removeResult.isErr()) {
							return err(removeResult.error);
						}
					} else {
						const setHpResult = defenderUnit.setHp(event.defender.HP);

						if (setHpResult.isErr()) {
							return err(setHpResult.error);
						}
					}
				}

				// ammo consumption (if usedAmmo is true)
				if (event.defender.usedAmmo ?? false) {
					defenderUnit.useOneAmmo();
				}
			}
		}

		// special case for Sasha SCOP (damage taken in funds for money)
		if (event.defender.damageTakenInFunds != undefined && event.attacker) {
			const attackingPlayer = match.getPlayerBySlot(event.attacker.playerSlot);
			applySashaFundsDamage(attackingPlayer, event.defender.damageTakenInFunds);
		}
	}

	return ok();
};
