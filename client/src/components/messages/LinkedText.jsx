// client/src/components/messages/LinkedText.jsx
import { Fragment } from "react";
import PropTypes from "prop-types";
import { chatText, splitTextWithLinks } from "./messageUtils";

/** The text of a chat message, with its links clickable. */
export default function LinkedText({ text }) {
	if (typeof text !== "string" || !text) return null;
	const shown = chatText(text);
	const parts = splitTextWithLinks(shown);
	if (parts.length === 1 && parts[0].type === "text") {
		return shown;
	}
	return parts.map((part, idx) =>
		part.type === "link" ? (
			<a
				key={idx}
				href={part.href}
				target="_blank"
				rel="noopener noreferrer"
				onClick={(e) => e.stopPropagation()}
				style={{
					color: "inherit",
					textDecoration: "underline",
					wordBreak: "break-word",
					overflowWrap: "anywhere",
				}}
			>
				{part.value}
			</a>
		) : (
			<Fragment key={idx}>{part.value}</Fragment>
		)
	);
}

LinkedText.propTypes = {
	text: PropTypes.string,
};
