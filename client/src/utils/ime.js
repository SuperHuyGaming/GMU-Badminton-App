// client/src/utils/ime.js
import { useCallback, useMemo, useRef } from "react";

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

/**
 * Tracks active IME composition on a text box and flushes any uncommitted word
 * before send-and-clear. Normal (non-composing) sends never blur the input.
 */
export function useImeComposition(externalRef) {
	const internalRef = useRef(null);
	const inputRef = externalRef || internalRef;
	const composingRef = useRef(false);

	const onCompositionStart = useCallback(() => {
		composingRef.current = true;
	}, []);

	const onCompositionEnd = useCallback(() => {
		composingRef.current = false;
	}, []);

	const compositionProps = useMemo(
		() => ({ onCompositionStart, onCompositionEnd }),
		[onCompositionStart, onCompositionEnd]
	);

	// Only when composing: blur commits the IME word synchronously,
	// read the real DOM value, then refocus so typing can continue.
	const commitText = useCallback((fallbackValue = "") => {
		const el = inputRef.current;
		if (composingRef.current && el) {
			el.blur?.();
			composingRef.current = false;
			const value = typeof el.value === "string" ? el.value : fallbackValue;
			el.focus?.();
			return value;
		}
		return fallbackValue;
	}, [inputRef]);

	return {
		inputRef,
		compositionProps,
		commitText,
	};
}
