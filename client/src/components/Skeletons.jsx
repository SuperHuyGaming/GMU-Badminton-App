// client/src/components/Skeletons.jsx
import PropTypes from "prop-types";
import { Box, Divider, Skeleton, Stack } from "@mui/material";

const cardSurfaceSx = {
	border: 1,
	borderColor: "divider",
	borderRadius: 1.5,
	bgcolor: "background.paper",
};

export const PostSkeleton = ({ sx = {} }) => (
	<Box sx={{ ...cardSurfaceSx, p: 2, mb: 2, ...sx }}>
		<Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 1.5 }}>
			<Skeleton variant="circular" width={40} height={40} sx={{ flexShrink: 0 }} />
			<Box sx={{ flex: 1, minWidth: 0 }}>
				<Skeleton variant="text" width="38%" height={20} />
				<Skeleton variant="text" width="22%" height={16} />
			</Box>
		</Box>
		<Stack spacing={0.75}>
			<Skeleton variant="text" width="94%" height={18} />
			<Skeleton variant="text" width="84%" height={18} />
			<Skeleton variant="text" width="58%" height={18} />
		</Stack>
		<Divider sx={{ my: 1.5 }} />
		<Stack direction="row" spacing={1.5}>
			<Skeleton variant="rounded" width={72} height={28} />
			<Skeleton variant="rounded" width={84} height={28} />
			<Skeleton variant="rounded" width={68} height={28} />
		</Stack>
	</Box>
);

PostSkeleton.propTypes = {
	sx: PropTypes.object,
};

export const ListRowSkeleton = ({ showTrailing = false, sx = {} }) => (
	<Box
		sx={{
			...cardSurfaceSx,
			display: "flex",
			alignItems: "center",
			gap: 1.5,
			p: 1.5,
			...sx,
		}}
	>
		<Skeleton variant="circular" width={40} height={40} sx={{ flexShrink: 0 }} />
		<Box sx={{ flex: 1, minWidth: 0 }}>
			<Skeleton variant="text" width="42%" height={20} />
			<Skeleton variant="text" width="26%" height={16} />
		</Box>
		{showTrailing && <Skeleton variant="rounded" width={56} height={24} sx={{ flexShrink: 0 }} />}
	</Box>
);

ListRowSkeleton.propTypes = {
	showTrailing: PropTypes.bool,
	sx: PropTypes.object,
};

export const LeaderboardRowSkeleton = ({ sx = {} }) => (
	<ListRowSkeleton showTrailing sx={{ mb: 1, ...sx }} />
);

LeaderboardRowSkeleton.propTypes = {
	sx: PropTypes.object,
};

export const CardGridSkeleton = ({ count = 6, columns = { xs: 1, sm: 2, md: 3 }, sx = {} }) => (
	<Box
		sx={{
			display: "grid",
			gridTemplateColumns: {
				xs: `repeat(${columns.xs ?? 1}, minmax(0, 1fr))`,
				sm: `repeat(${columns.sm ?? 2}, minmax(0, 1fr))`,
				md: `repeat(${columns.md ?? 3}, minmax(0, 1fr))`,
			},
			gap: 2,
			...sx,
		}}
	>
		{Array.from({ length: count }, (_, index) => (
			<Box key={index} sx={{ ...cardSurfaceSx, overflow: "hidden" }}>
				<Skeleton variant="rounded" width="100%" height={140} sx={{ borderRadius: 0 }} />
				<Box sx={{ p: 2 }}>
					<Skeleton variant="text" width="70%" height={22} />
					<Skeleton variant="text" width="45%" height={16} sx={{ mt: 0.5 }} />
					<Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
						<Skeleton variant="rounded" width={64} height={24} />
						<Skeleton variant="rounded" width={72} height={24} />
					</Stack>
				</Box>
			</Box>
		))}
	</Box>
);

CardGridSkeleton.propTypes = {
	count: PropTypes.number,
	columns: PropTypes.shape({
		xs: PropTypes.number,
		sm: PropTypes.number,
		md: PropTypes.number,
	}),
	sx: PropTypes.object,
};

export const ProfileSkeleton = () => (
	<Stack spacing={2}>
		<Box
			sx={{
				...cardSurfaceSx,
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				p: 3,
			}}
		>
			<Skeleton variant="circular" width={96} height={96} sx={{ mb: 1.5 }} />
			<Skeleton variant="text" width={180} height={28} />
			<Skeleton variant="text" width={120} height={18} sx={{ mt: 0.5 }} />
		</Box>
		<Box
			sx={{
				display: "grid",
				gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
				gap: 2,
			}}
		>
			<Box sx={{ ...cardSurfaceSx, p: 2 }}>
				<Skeleton variant="text" width="45%" height={20} sx={{ mb: 1 }} />
				<Skeleton variant="rounded" height={72} />
			</Box>
			<Box sx={{ ...cardSurfaceSx, p: 2 }}>
				<Skeleton variant="text" width="45%" height={20} sx={{ mb: 1 }} />
				<Skeleton variant="rounded" height={72} />
			</Box>
		</Box>
	</Stack>
);

export const DashboardSkeleton = () => (
	<Stack spacing={3}>
		<CardGridSkeleton count={3} columns={{ xs: 1, sm: 2, md: 3 }} />
		<Box
			sx={{
				display: "grid",
				gridTemplateColumns: { xs: "1fr", md: "2fr 1fr" },
				gap: 3,
			}}
		>
			<PostSkeleton sx={{ mb: 0 }} />
			<Stack spacing={1.5}>
				<ListRowSkeleton />
				<ListRowSkeleton />
			</Stack>
		</Box>
	</Stack>
);
