// client/src/components/BackToClose.jsx
// Drop-in form of useBackToClose: <BackToClose active={open} onClose={close} />.
// Does nothing outside the app's router (some tests render these views on their own).
import { useInRouterContext } from "react-router-dom";
import useBackToClose from "../hooks/useBackToClose";

function Closer({ active, onClose, name }) {
	useBackToClose(active, onClose, name);
	return null;
}

export default function BackToClose({ active, onClose, name = "detail" }) {
	return useInRouterContext() ? <Closer active={active} onClose={onClose} name={name} /> : null;
}
