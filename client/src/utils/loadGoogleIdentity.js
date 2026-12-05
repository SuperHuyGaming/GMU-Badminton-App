export const GSI_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

let pendingPromise = null;

export function __resetGoogleIdentityLoaderForTests() {
	pendingPromise = null;
}

export default function loadGoogleIdentity() {
	if (typeof window !== "undefined" && window.google?.accounts?.id) {
		return Promise.resolve(window.google.accounts.id);
	}

	if (pendingPromise) {
		return pendingPromise;
	}

	if (typeof document === "undefined") {
		return Promise.reject(new Error("Document is not available."));
	}

	pendingPromise = new Promise((resolve, reject) => {
		let script = document.querySelector(`script[src="${GSI_SCRIPT_SRC}"]`);
		const created = !script;

		if (!script) {
			script = document.createElement("script");
			script.src = GSI_SCRIPT_SRC;
			script.async = true;
			script.defer = true;
		}

		const cleanup = () => {
			script.removeEventListener("load", handleLoad);
			script.removeEventListener("error", handleError);
		};

		const handleLoad = () => {
			cleanup();
			if (window.google?.accounts?.id) {
				resolve(window.google.accounts.id);
			} else {
				pendingPromise = null;
				reject(new Error("Google Identity Services did not initialize."));
			}
		};

		const handleError = () => {
			cleanup();
			pendingPromise = null;
			script.remove();
			reject(new Error("Failed to load Google Identity Services."));
		};

		script.addEventListener("load", handleLoad);
		script.addEventListener("error", handleError);

		if (created) {
			document.head.appendChild(script);
		}
	});

	return pendingPromise;
}
