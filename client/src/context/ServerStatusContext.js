import { createContext, useContext } from "react";

// Whether the API has answered yet. Public pages read it to show "Preparing the app…" and to make
// Sign in say "Almost ready…" instead of failing while the free server wakes up. Defaults to ready
// so components rendered outside ServerWarmup (tests, storybook-style renders) behave normally.
export const ServerStatusContext = createContext({ ready: true });

export const useServerStatus = () => useContext(ServerStatusContext);
