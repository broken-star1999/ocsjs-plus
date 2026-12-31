/** Read the same current DOM value for querying, filling and retrying a CX question. */
export function readCXQuestionTypeCode(inputs: HTMLInputElement[] = []): number {
	const specific = inputs.filter(
		(input) => input && [input.name, input.id].some((key) => /^(?:answertype|type)\d+$/.test(key))
	);
	const candidates = specific.length ? specific : inputs.length === 1 && inputs[0] ? inputs : [];
	if (!candidates.length) return -1;
	const codes = candidates.map((input) => (/^\d+$/.test(input.value.trim()) ? Number(input.value.trim()) : -1));
	return codes.every((code) => code >= 0 && code === codes[0]) ? codes[0] : -1;
}
