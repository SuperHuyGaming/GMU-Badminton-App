// Signed-out home showcase: instant overview for club members and visitors while the API wakes up.
import { lazy, Suspense } from "react";
import { Box } from "@mui/material";
import HeroSection from "../components/showcase/HeroSection";
import FeaturesShowcase from "../components/showcase/FeaturesShowcase";
import AboutSection from "../components/showcase/AboutSection";
import LandingFooter from "../components/showcase/LandingFooter";
import { shouldShowBuildStory } from "../components/showcase/buildStoryVisibility";

const BuildStory = lazy(() => import("../components/showcase/BuildStory"));

export default function Landing() {
	const showBuildStory = shouldShowBuildStory();

	return (
		<Box sx={{ width: "100%", minWidth: 0 }}>
			<HeroSection />
			<FeaturesShowcase />
			{showBuildStory && (
				<Suspense fallback={null}>
					<BuildStory />
				</Suspense>
			)}
			<AboutSection />
			<LandingFooter />
		</Box>
	);
}
