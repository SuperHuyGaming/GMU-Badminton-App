// Signed-out home showcase: instant overview for recruiters and club members while the API wakes up.
import { Box } from "@mui/material";
import { useVisits } from "../hooks/useVisits";
import HeroSection from "../components/showcase/HeroSection";
import FeaturesShowcase from "../components/showcase/FeaturesShowcase";
import BuildStory from "../components/showcase/BuildStory";
import AboutSection from "../components/showcase/AboutSection";
import RecruiterSection from "../components/showcase/RecruiterSection";

export default function Landing() {
	const visits = useVisits("badminton", "gmubadmintonschedule.bentruong.dev");

	return (
		<Box sx={{ width: "100%", minWidth: 0 }}>
			<HeroSection visits={visits} />
			<FeaturesShowcase />
			<BuildStory />
			<AboutSection />
			<RecruiterSection />
		</Box>
	);
}
