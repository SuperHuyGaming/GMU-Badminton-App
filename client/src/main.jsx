import './i18n.js';
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { installErrorReporter } from "./utils/errorReporter.js";
import { AuthProvider } from "./context/AuthContext.jsx";
import { registerSW } from 'virtual:pwa-register';

installErrorReporter();

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
	registerSW({
		immediate: true,
		onNeedRefresh() {
			window.location.reload();
		}
	});
}

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			staleTime: 1000 * 60 * 5, // 5 minutes
		},
	},
});

createRoot(document.getElementById("root")).render(
	<StrictMode>
		<QueryClientProvider client={queryClient}>
			<AuthProvider>
				<App />
			</AuthProvider>
		</QueryClientProvider>
	</StrictMode>,
);

