import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import FeedbackModal from "../components/FeedbackModal";
import { readFromPage } from "../utils/feedbackLink";

export default function Feedback() {
	const { search } = useLocation();

	useEffect(() => {
		const previous = document.title;
		document.title = "Feedback & Report Bug";
		return () => {
			document.title = previous;
		};
	}, []);

	return <FeedbackModal asPage fromPage={readFromPage(search)} />;
}
