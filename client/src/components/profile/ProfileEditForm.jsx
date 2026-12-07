// client/src/components/profile/ProfileEditForm.jsx
import { useState } from "react";
import {
	Paper,
	Typography,
	TextField,
	MenuItem,
	Button,
	Box,
	Divider,
	Alert,
	List,
	ListItemButton,
} from "@mui/material";
import PersonOutlineOutlinedIcon from "@mui/icons-material/PersonOutlineOutlined";
import SportsTennisOutlinedIcon from "@mui/icons-material/SportsTennisOutlined";
import TuneOutlinedIcon from "@mui/icons-material/TuneOutlined";
import KeyOutlinedIcon from "@mui/icons-material/KeyOutlined";
import ShieldOutlinedIcon from "@mui/icons-material/ShieldOutlined";
import PasswordSettingsSection from "./PasswordSettingsSection";
import DeleteAccountSection from "./DeleteAccountSection";

const SECTIONS = [
	{ id: "general", label: "General Info", Icon: PersonOutlineOutlinedIcon },
	{ id: "badminton", label: "Player Profile", Icon: SportsTennisOutlinedIcon },
	{ id: "preferences", label: "Preferences", Icon: TuneOutlinedIcon },
	{ id: "password", label: "Password", Icon: KeyOutlinedIcon },
	{ id: "privacy", label: "Data & Privacy", Icon: ShieldOutlinedIcon },
];

export default function ProfileEditForm({
	formData,
	handleChange,
	handleSubmit,
	isSaving,
	error,
}) {
	const [activeSection, setActiveSection] = useState("general");

	return (
		<Paper
			elevation={1}
			sx={{
				borderRadius: { xs: 0, md: 3 },
				mx: { xs: -2, sm: -3, md: 0 },
				width: { xs: "calc(100% + 32px)", sm: "calc(100% + 48px)", md: "100%" },
				display: "flex",
				flexDirection: { xs: "column", md: "row" },
				overflow: "hidden",
				border: "1px solid",
				borderLeft: { xs: 0, md: "1px solid" },
				borderRight: { xs: 0, md: "1px solid" },
				borderColor: "divider",
				minHeight: { xs: "auto", md: "450px" },
			}}
		>
			{/* --- LEFT SIDEBAR NAVIGATION --- */}
			<Box
				sx={{
					width: { xs: "100%", md: "280px" },
					borderRight: { xs: "none", md: "1px solid" },
					borderBottom: { xs: "1px solid", md: "none" },
					borderColor: "divider",
					bgcolor: "action.hover",
					p: { xs: 0, md: 3 },
				}}
			>
				<Typography
					variant="overline"
					color="text.secondary"
					sx={{ display: { xs: "none", md: "block" }, px: 1.5, mb: 1, fontWeight: 700, letterSpacing: 1 }}
				>
					Settings
				</Typography>
				<List
					component="nav"
					aria-label="Settings sections"
					sx={{
						display: "flex",
						flexDirection: { xs: "row", md: "column" },
						overflowX: { xs: "auto", md: "visible" },
						p: { xs: 1, md: 0 },
						gap: 0.5,
					}}
				>
					{SECTIONS.map(({ id, label, Icon }) => {
						const active = activeSection === id;
						return (
							<ListItemButton
								key={id}
								selected={active}
								aria-current={active ? "page" : undefined}
								onClick={() => setActiveSection(id)}
								sx={{
									// Phones: one row that scrolls sideways, each tab at full width.
									// Desktop: a column, every row the full width of the menu.
									flex: { xs: "0 0 auto", md: "0 0 auto" },
									minHeight: 44,
									px: 1.5,
									gap: 1.25,
									borderRadius: 2,
									whiteSpace: "nowrap",
									color: active ? "primary.main" : "text.primary",
									"&.Mui-selected, &.Mui-selected:hover": { bgcolor: "action.selected" },
								}}
							>
								<Icon fontSize="small" sx={{ color: active ? "primary.main" : "text.secondary" }} />
								<Typography component="span" sx={{ fontSize: "0.95rem", fontWeight: active ? 700 : 500 }}>
									{label}
								</Typography>
							</ListItemButton>
						);
					})}
				</List>
			</Box>

			{/* --- RIGHT CONTENT PANE --- */}
			<Box
				sx={{
					flexGrow: 1,
					minWidth: 0,
					p: { xs: 2, sm: 4, md: 6 },
					backgroundColor: "background.paper",
				}}
			>
				{activeSection === "password" ? (
					<PasswordSettingsSection />
				) : (
					<>
						{error && (
							<Alert severity="error" sx={{ mb: 4, borderRadius: 2 }}>
								{error}
							</Alert>
						)}

						<form
							onSubmit={handleSubmit}
							style={{
								height: "100%",
								display: "flex",
								flexDirection: "column",
							}}
						>
					{activeSection === "general" && (
						<Box sx={{ flexGrow: 1, pt: 1, px: { xs: 0, sm: 1 } }}>
							<Typography variant="h5" fontWeight="800" mb={1.5}>
								General Information
							</Typography>
							<Typography variant="body1" color="text.primary" sx={{ mb: { xs: 3, md: 4 } }}>
								Update your personal details and how they appear to the community.
							</Typography>
							<Box
								sx={{
									display: "flex",
									flexDirection: "column",
									gap: { xs: 2.5, md: 4 },
									mt: 2,
								}}
							>
								<Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 2 }}>
									<TextField
										fullWidth
										label="First Name"
										name="firstName"
										value={formData.firstName}
										onChange={handleChange}
										required
										variant="outlined"
										slotProps={{ input: { sx: { borderRadius: 2 } } }}
									/>
									<TextField
										fullWidth
										label="Last Name"
										name="lastName"
										value={formData.lastName}
										onChange={handleChange}
										required
										variant="outlined"
										slotProps={{ input: { sx: { borderRadius: 2 } } }}
									/>
								</Box>
								<TextField
									fullWidth
									multiline
									rows={5}
									label="Bio"
									name="bio"
									placeholder="Tell the community about yourself..."
									value={formData.bio}
									onChange={handleChange}
									variant="outlined"
									slotProps={{ input: { sx: { borderRadius: 2 } } }}
								/>
							</Box>
						</Box>
					)}

					{activeSection === "badminton" && (
						<Box sx={{ flexGrow: 1, pt: 1, px: { xs: 0, sm: 1 } }}>
							<Typography variant="h5" fontWeight="800" mb={1.5}>
								Player Profile
							</Typography>
							<Typography variant="body1" color="text.primary" sx={{ mb: { xs: 3, md: 4 } }}>
								Let others know your play style to find the best match-ups!
							</Typography>
							<Box
								sx={{
									display: "flex",
									flexDirection: "column",
									gap: { xs: 2.5, md: 4 },
									mt: 2,
								}}
							>
								<Box
									sx={{
										display: "flex",
										gap: 3,
										flexDirection: {
											xs: "column",
											sm: "row",
										},
									}}
								>
									<TextField
										select
										fullWidth
										label="Skill Level"
										name="skillLevel"
										value={formData.skillLevel}
										onChange={handleChange}
										slotProps={{ input: { sx: { borderRadius: 2 } } }}
									>
										<MenuItem value="D Level">
											D Level (Beginner)
										</MenuItem>
										<MenuItem value="C Level">
											C Level (Intermediate)
										</MenuItem>
										<MenuItem value="B Level">
											B Level (Advanced)
										</MenuItem>
									</TextField>
									<TextField
										select
										fullWidth
										label="Preferred Play"
										name="preferredPlay"
										value={formData.preferredPlay}
										onChange={handleChange}
										slotProps={{ input: { sx: { borderRadius: 2 } } }}
									>
										<MenuItem value="Any">Any Format</MenuItem>
										<MenuItem value="Singles">
											Singles
										</MenuItem>
										<MenuItem value="Doubles">
											Doubles
										</MenuItem>
										<MenuItem value="Mixed">Mixed Doubles</MenuItem>
									</TextField>
								</Box>
								<TextField
									fullWidth
									label="Weapon of Choice (Racket)"
									name="racket"
									placeholder="e.g. Yonex Astrox 100zz"
									value={formData.racket}
									onChange={handleChange}
									variant="outlined"
									slotProps={{ input: { sx: { borderRadius: 2 } } }}
								/>
							</Box>
						</Box>
					)}

					{activeSection === "preferences" && (
						<Box sx={{ flexGrow: 1, pt: 1, px: { xs: 0, sm: 1 } }}>
							<Typography variant="h5" fontWeight="800" mb={1.5}>
								Preferences
							</Typography>
							<Typography variant="body1" color="text.primary" sx={{ mb: { xs: 3, md: 4 } }}>
								Customize your tournament discovery radius and home university.
							</Typography>
							<Box
								sx={{
									display: "flex",
									flexDirection: "column",
									gap: { xs: 2.5, md: 4 },
									mt: 2,
								}}
							>
								<TextField
									select
									fullWidth
									label="Home University"
									name="homeUniversity"
									value={formData.homeUniversity}
									onChange={handleChange}
									variant="outlined"
									slotProps={{ input: { sx: { borderRadius: 2 } } }}
								>
									<MenuItem value="George Mason University">George Mason University (GMU)</MenuItem>
									<MenuItem value="Virginia Tech">Virginia Tech (VT)</MenuItem>
									<MenuItem value="University of Virginia">University of Virginia (UVA)</MenuItem>
									<MenuItem value="Virginia Commonwealth University">Virginia Commonwealth University (VCU)</MenuItem>
									<MenuItem value="University of Maryland">University of Maryland (UMD)</MenuItem>
									<MenuItem value="George Washington University">George Washington University (GWU)</MenuItem>
									<MenuItem value="American University">American University</MenuItem>
									<MenuItem value="Georgetown University">Georgetown University</MenuItem>
									<MenuItem value="Other">Other</MenuItem>
								</TextField>
								<TextField
									fullWidth
									type="number"
									label="Search Radius (Miles)"
									name="searchRadius"
									placeholder="50"
									value={formData.searchRadius}
									onChange={(e) => {
										const val = e.target.value;
										handleChange({ target: { name: "searchRadius", value: val === "" ? "" : Number(val) } });
									}}
									onFocus={(e) => e.target.select()}
									variant="outlined"
									slotProps={{ input: { sx: { borderRadius: 2 } }, htmlInput: { min: 1, max: 500 } }}
								/>
							</Box>
						</Box>
					)}

					{activeSection === "privacy" && (
						<Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
							<Typography variant="h5" fontWeight="bold" color="primary.main" mb={1}>
								Data & Privacy
							</Typography>
							
							<Box sx={{ p: { xs: 2, sm: 3 }, border: '1px solid', borderColor: 'divider', borderRadius: 3, bgcolor: 'transparent' }}>
								<Typography variant="h6" fontWeight="bold" gutterBottom>
									Download Your Data
								</Typography>
								<Typography variant="body2" color="text.primary" paragraph>
									Get a copy of your GMU Badminton data. This includes your profile information, match history, and forum posts. The file will be formatted as a downloadable ZIP archive containing JSON files.
								</Typography>
								<Button
									variant="outlined"
									color="primary"
									onClick={async () => {
										try {
											const token = localStorage.getItem("accessToken");
											let API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
											if (API_URL && !API_URL.startsWith("http")) API_URL = "https://" + API_URL;
											
											const response = await fetch(`${API_URL}/api/profile/export`, {
												headers: { 'Authorization': `Bearer ${token}` }
											});
											
											if (!response.ok) throw new Error("The server could not generate your data export. Please try again later.");
											
											const blob = await response.blob();
											const url = window.URL.createObjectURL(blob);
											const a = document.createElement('a');
											a.href = url;
											a.download = `GMU_Badminton_Export.zip`;
											document.body.appendChild(a);
											a.click();
											window.URL.revokeObjectURL(url);
											document.body.removeChild(a);
										} catch (err) {
											console.error("Export failed:", err);
											// Show inline error instead of raw browser alert
											const exportBox = document.getElementById("export-error");
											if (exportBox) {
												exportBox.textContent = err.message;
												exportBox.style.display = "block";
											}
										}
									}}
									sx={{ mt: 1, borderRadius: 2, fontWeight: 'bold', minHeight: 44, width: { xs: '100%', sm: 'auto' } }}
								>
									Request Data Export
								</Button>
								<Typography id="export-error" variant="body2" color="error" sx={{ mt: 1, display: "none" }} />
							</Box>

							<DeleteAccountSection />
						</Box>
					)}

					{/* ALWAYS VISIBLE SAVE BUTTON */}
					{activeSection !== "privacy" && (
						<>
							<Divider sx={{ mt: 4, mb: 3 }} />
							<Box sx={{ display: "flex", justifyContent: "flex-end" }}>
								<Button
									type="submit"
									variant="contained"
									color="primary"
									size="large"
									disableElevation
									sx={{
										fontWeight: "bold",
										px: 4,
										py: 1.2,
										minHeight: { xs: 48, sm: 44 },
										width: { xs: "100%", sm: "auto" },
										borderRadius: 2,
									}}
									disabled={
										isSaving || 
										!formData.firstName?.trim() || 
										!formData.lastName?.trim()
									}
								>
									{isSaving ? "Saving..." : "Save Changes"}
								</Button>
							</Box>
						</>
					)}
						</form>
					</>
				)}
			</Box>
		</Paper>
	);
}
