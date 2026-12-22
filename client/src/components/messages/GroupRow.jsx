// client/src/components/messages/GroupRow.jsx
// One group in the inbox (desktop list and phone inbox), drawn from an inbox item (see inbox.js).
import { memo } from "react";
import { Avatar, AvatarGroup, Badge, Box, ButtonBase, Typography } from "@mui/material";
import NotificationsOffOutlinedIcon from "@mui/icons-material/NotificationsOffOutlined";
import { getOptimizedAvatar } from "../../utils/image";
import { formatShortAgo } from "../chat/chatFormat";

const GroupRow = memo(function GroupRow({ item, isSelected = false, onSelect }) {
	const hasUnread = item.unread > 0;
	return (
		<Box role="listitem" sx={{ width: "100%" }}>
			<ButtonBase
				onClick={() => onSelect(item.id)}
				aria-label={`Group chat ${item.title}${hasUnread ? `, ${item.unread} unread` : ""}${item.muted ? ", muted" : ""}`}
				aria-current={isSelected ? "true" : undefined}
				sx={(theme) => ({
					width: "100%",
					minHeight: 64,
					px: 1.5,
					py: 1,
					gap: 1.5,
					borderRadius: 2,
					justifyContent: "flex-start",
					textAlign: "left",
					bgcolor: isSelected ? "action.selected" : "transparent",
					"@media (hover: hover)": { "&:hover": { bgcolor: "action.hover" } },
					"&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
					[theme.breakpoints.down("md")]: {
						minHeight: 72,
						px: 2,
						borderRadius: 0,
						"&:active": { bgcolor: "action.hover" },
					},
				})}
			>
				<Badge color="primary" variant="dot" invisible={!hasUnread} overlap="circular" sx={{ flexShrink: 0 }}>
					<AvatarGroup
						max={2}
						spacing="medium"
						sx={(theme) => ({
							"& .MuiAvatar-root": { width: 36, height: 36, fontSize: 15 },
							[theme.breakpoints.down("md")]: {
								width: 56,
								height: 56,
								alignItems: "center",
								justifyContent: "center",
								"& .MuiAvatar-root": { width: 34, height: 34, fontSize: 14 },
								"& .MuiAvatar-root:not(:last-of-type)": { ml: "-20px", alignSelf: "flex-end" },
								"& .MuiAvatar-root:last-of-type:not(:first-of-type)": { alignSelf: "flex-start" },
							},
						})}
					>
						{item.people.slice(0, 2).map((p) => (
							<Avatar key={String(p._id)} alt="" src={getOptimizedAvatar(p.profilePic || "", 72) || undefined}>
								{p.name?.[0]}
							</Avatar>
						))}
					</AvatarGroup>
				</Badge>
				<Box sx={{ minWidth: 0, flex: 1 }}>
					<Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
						<Typography
							variant="body2"
							noWrap
							sx={(theme) => ({
								fontWeight: hasUnread ? 700 : 600,
								flex: 1,
								minWidth: 0,
								[theme.breakpoints.down("md")]: { fontSize: "1rem", lineHeight: 1.35 },
							})}
						>
							{item.title}
						</Typography>
						{item.muted && <NotificationsOffOutlinedIcon fontSize="inherit" color="action" aria-hidden="true" />}
						<Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
							{item.lastAt ? formatShortAgo(item.lastAt) : ""}
						</Typography>
					</Box>
					<Typography variant="body2" noWrap color={hasUnread ? "text.primary" : "text.secondary"} sx={{ fontWeight: hasUnread ? 600 : 400 }}>
						{item.preview}
					</Typography>
				</Box>
			</ButtonBase>
		</Box>
	);
});

export default GroupRow;
