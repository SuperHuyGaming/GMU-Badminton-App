// client/src/components/chat/FloatingGroupWindow.jsx
// A group chat in the desktop chat dock: the same GroupChat screen as on the Messages page, in a
// small window placed like the one-to-one windows (FloatingChatPopup).
import { Paper } from "@mui/material";
import GroupChat from "../messages/GroupChat";

export default function FloatingGroupWindow({ chat, index = 0, selfId, onMinimize, onClose }) {
	return (
		<Paper
			elevation={0}
			data-testid="floating-chat-window"
			sx={{
				position: "fixed",
				bottom: 0,
				right: `${index * 340 + 72}px`,
				width: 328,
				height: 420,
				maxHeight: "calc(100vh - 40px)",
				display: "flex",
				flexDirection: "column",
				borderRadius: "12px 12px 0 0",
				overflow: "hidden",
				zIndex: (t) => t.zIndex.speedDial + index, // below drawers and dialogs
				bgcolor: "background.paper",
				border: "1px solid",
				borderBottom: "none",
				borderColor: "divider",
				boxShadow: 6,
			}}
		>
			<GroupChat
				groupId={chat.groupId}
				selfId={selfId}
				onBack={() => onClose(chat._id)}
				onMinimize={() => onMinimize(chat._id)}
				compact
			/>
		</Paper>
	);
}
