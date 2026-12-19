import { Err, Ok, type Result } from "neverthrow";

export const isResult = <T, E>(value: unknown): value is Result<T, E> =>
	value instanceof Ok || value instanceof Err;
