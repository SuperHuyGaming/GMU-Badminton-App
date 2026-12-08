// client/src/utils/ime.js

/**
 * Returns true while an IME (e.g. Vietnamese Telex/VNI, Japanese, Chinese) is
 * composing a character. Safari fires compositionend before the Enter keydown
 * with isComposing === false and keyCode === 229, so both checks are required.
 */
export function isComposingKey(e) {
	if (!e) return false;
	return Boolean(
		e.nativeEvent?.isComposing ||
		e.isComposing ||
		e.keyCode === 229 ||
		e.nativeEvent?.keyCode === 229
	);
}
