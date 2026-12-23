// client/src/hooks/useMentionAutocomplete.js
import React, { useState, useEffect, useRef, useCallback } from "react";
import { Box } from "@mui/material";
import apiFetch from "../utils/api";
import { isComposingKey } from "../utils/ime";

/**
 * Helper: extract mention query and cursor position from text.
 * Matches '@' at the start of a string or preceded by whitespace,
 * capturing alphanumeric, period, underscore, or hyphen characters.
 */
export const getMentionMatch = (value, cursorPosition) => {
	if (typeof value !== "string" || cursorPosition === undefined || cursorPosition === null) {
		return null;
	}
	const textBeforeCursor = value.slice(0, cursorPosition);
	// Match '@' followed by non-space chars up to cursor
	const match = textBeforeCursor.match(/(?:^|\s)@([a-zA-Z0-9._-]*)$/);
	if (!match) return null;

	const query = match[1] || "";
	// Calculate the exact index of '@'
	const atIndex = match.index + (match[0].startsWith("@") ? 0 : 1);

	return {
		query,
		atIndex,
		cursorPosition,
	};
};

/**
 * Helper: parse text content containing @User Name or @username
 * and return formatted elements with clickable mention chips.
 */
export const renderContentWithMentions = (content, options = {}) => {
	if (!content || typeof content !== "string") return content || null;
	if (!content.includes("@")) return content;
	const { onMentionClick, navigate, userMap = new Map() } = options;

	const normalizedMap = new Map();
	const entries = userMap instanceof Map
		? Array.from(userMap.entries())
		: Object.entries(userMap || {});
	for (const [name, id] of entries) {
		if (typeof name === "string" && name.trim()) {
			normalizedMap.set(name.trim().toLowerCase(), { name: name.trim(), id });
		}
	}

	const knownNamesPattern = Array.from(normalizedMap.values())
		.map((entry) => entry.name)
		.sort((a, b) => b.length - a.length)
		.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

	// Require start-of-string or whitespace/opening delimiter before @ so emails (alice@gmu.edu) never match.
	// Prefer exact known userMap names; otherwise match @Word plus an optional capitalized second word (e.g. @Alex Lee, not @Bob for).
	const tokenPattern = knownNamesPattern.length > 0
		? `@(?:${knownNamesPattern.join("|")})(?=$|[^a-zA-Z0-9_])|@[a-zA-Z0-9._-]+(?:\\s+[A-Z][a-zA-Z0-9._-]*)?`
		: `@[a-zA-Z0-9._-]+(?:\\s+[A-Z][a-zA-Z0-9._-]*)?`;
	const mentionRegex = new RegExp(`(^|[\\s([{"'])(${tokenPattern})`, "gi");

	const nodes = [];
	let lastIndex = 0;
	let match;
	let idx = 0;
	let matchedAny = false;

	while ((match = mentionRegex.exec(content)) !== null) {
		matchedAny = true;
		const prefix = match[1];
		let part = match[2];
		const mentionStart = match.index + prefix.length;
		if (mentionStart > lastIndex) {
			nodes.push(content.slice(lastIndex, mentionStart));
		}

		let rawName = part.substring(1).trim();
		let known = normalizedMap.get(rawName.toLowerCase());
		if (!known && /\s/.test(part)) {
			const [firstWord, secondWord] = part.split(/\s+/);
			if (!secondWord || !/^[A-Z]/.test(secondWord)) {
				part = firstWord;
				rawName = part.substring(1).trim();
				known = normalizedMap.get(rawName.toLowerCase());
				mentionRegex.lastIndex = mentionStart + part.length;
			}
		}
		const displayName = known?.name || rawName;
		const userId = known?.id;

		const handleClick = (e) => {
			e?.stopPropagation();
			if (onMentionClick) {
				onMentionClick(displayName, userId);
			} else if (navigate && userId) {
				navigate(`/profile/${userId}`);
			}
		};

		const handleKeyDown = (e) => {
			if (e.key === "Enter" || e.key === " ") {
				e.preventDefault();
				handleClick(e);
			}
		};

		nodes.push(
			React.createElement(
				Box,
				{
					component: "span",
					key: idx++,
					role: "link",
					tabIndex: 0,
					"data-testid": `mention-chip-${displayName.replace(/\s+/g, "-").toLowerCase()}`,
					"aria-label": `Mentioned user ${displayName}`,
					onClick: handleClick,
					onKeyDown: handleKeyDown,
					sx: {
						color: "primary.main",
						bgcolor: "action.selected",
						fontWeight: "bold",
						px: "6px",
						py: "2px",
						borderRadius: "6px",
						cursor: "pointer",
						display: "inline-block",
						mx: "2px",
						textDecoration: "none",
						transition: "background-color 0.2s ease",
					},
				},
				part
			)
		);
		lastIndex = mentionStart + part.length;
	}

	if (!matchedAny) return content;
	if (lastIndex < content.length) {
		nodes.push(content.slice(lastIndex));
	}
	return nodes;
};

/**
 * Reusable React Hook for user mention autocomplete (@mentions) in inputs/textareas.
 */
export function useMentionAutocomplete({
	text = "",
	setText,
	inputRef,
	apiEndpoint = "/api/forum/members",
	debounceMs = 150,
	limit = 10,
	customFetch,
} = {}) {
	const [isOpen, setIsOpen] = useState(false);
	const [suggestions, setSuggestions] = useState([]);
	const [isLoading, setIsLoading] = useState(false);
	const [selectedIndex, setSelectedIndex] = useState(0);
	const [mentionMatch, setMentionMatch] = useState(null);

	const fetchRef = useRef(customFetch || apiFetch);
	useEffect(() => {
		fetchRef.current = customFetch || apiFetch;
	}, [customFetch]);

	const latestRequestRef = useRef(0);
	const mentionActiveRef = useRef(false);

	// Detect mention under cursor whenever text changes
	const updateMentionState = useCallback(() => {
		const el = inputRef?.current;
		const cursor = el?.selectionStart ?? text.length;
		const match = getMentionMatch(text, cursor);

		if (match) {
			mentionActiveRef.current = true;
			setMentionMatch((prev) =>
				prev &&
				prev.query === match.query &&
				prev.atIndex === match.atIndex &&
				prev.cursorPosition === match.cursorPosition
					? prev
					: match
			);
		} else if (mentionActiveRef.current) {
			mentionActiveRef.current = false;
			setMentionMatch(null);
			setIsOpen(false);
			setSuggestions([]);
			setSelectedIndex(0);
		}
	}, [text, inputRef]);

	useEffect(() => {
		updateMentionState();
	}, [updateMentionState]);

	// Fetch suggestions when mentionMatch is active
	useEffect(() => {
		if (!mentionMatch) {
			return;
		}

		const requestId = ++latestRequestRef.current;

		const timer = setTimeout(async () => {
			setIsLoading(true);
			try {
				const query = mentionMatch.query.trim();
				const url = `${apiEndpoint}?q=${encodeURIComponent(query)}&limit=${limit}`;
				const res = await fetchRef.current(url);
				if (requestId !== latestRequestRef.current) return;

				if (res && res.ok) {
					const data = await res.json();
					if (requestId !== latestRequestRef.current) return;
					const members = Array.isArray(data)
						? data
						: data.users || data.members || [];
					setSuggestions(members);
					setIsOpen(members.length > 0);
					setSelectedIndex(0);
				} else {
					setSuggestions([]);
					setIsOpen(false);
				}
			} catch (err) {
				if (requestId === latestRequestRef.current) {
					console.error("Mention search error:", err);
					setSuggestions([]);
					setIsOpen(false);
				}
			} finally {
				if (requestId === latestRequestRef.current) {
					setIsLoading(false);
				}
			}
		}, debounceMs);

		return () => {
			clearTimeout(timer);
		};
	}, [mentionMatch, apiEndpoint, limit, debounceMs]);

	/**
	 * Select a user suggestion and replace @query with @User Name
	 */
	const selectSuggestion = useCallback(
		(user) => {
			if (!user || !user.name || !mentionMatch) return;
			const { atIndex, cursorPosition } = mentionMatch;
			const replacement = `@${user.name} `;
			const before = text.slice(0, atIndex);
			const after = text.slice(cursorPosition);
			const newText = `${before}${replacement}${after}`;

			if (typeof setText === "function") {
				setText(newText);
			}

			mentionActiveRef.current = false;
			setIsOpen(false);
			setSuggestions([]);
			setMentionMatch(null);
			setSelectedIndex(0);

			// Reposition cursor and refocus input
			const newCursorPos = atIndex + replacement.length;
			setTimeout(() => {
				if (inputRef?.current) {
					inputRef.current.focus();
					inputRef.current.selectionStart = newCursorPos;
					inputRef.current.selectionEnd = newCursorPos;
				}
			}, 0);

			return newText;
		},
		[mentionMatch, text, setText, inputRef]
	);

	const closeSuggestions = useCallback(() => {
		setIsOpen(false);
		setSuggestions([]);
		setSelectedIndex(0);
	}, []);

	/**
	 * Keyboard navigation handler for the input/textarea.
	 */
	const handleKeyDown = useCallback(
		(e) => {
			if (isComposingKey(e)) return;
			if (!isOpen || suggestions.length === 0) return;

			if (e.key === "ArrowDown") {
				e.preventDefault();
				setSelectedIndex((prev) => (prev + 1) % suggestions.length);
			} else if (e.key === "ArrowUp") {
				e.preventDefault();
				setSelectedIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
			} else if (e.key === "Enter" || e.key === "Tab") {
				if (selectedIndex >= 0 && selectedIndex < suggestions.length) {
					e.preventDefault();
					selectSuggestion(suggestions[selectedIndex]);
				}
			} else if (e.key === "Escape") {
				e.preventDefault();
				closeSuggestions();
			}
		},
		[isOpen, suggestions, selectedIndex, selectSuggestion, closeSuggestions]
	);

	return {
		isOpen,
		suggestions,
		isLoading,
		selectedIndex,
		mentionQuery: mentionMatch?.query ?? "",
		mentionMatch,
		handleKeyDown,
		selectSuggestion,
		closeSuggestions,
		setSelectedIndex,
		updateMentionState,
	};
}

export default useMentionAutocomplete;
