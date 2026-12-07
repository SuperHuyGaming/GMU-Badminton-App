const BUILD_STORY_HOSTS = new Set([
	"staging.gmubadmintonschedule.bentruong.dev",
	"localhost",
	"127.0.0.1",
]);

export function shouldShowBuildStory(
	hostname = typeof window !== "undefined" ? window.location.hostname : ""
) {
	return BUILD_STORY_HOSTS.has(String(hostname || "").toLowerCase());
}
