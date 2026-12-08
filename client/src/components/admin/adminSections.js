import EmojiEventsOutlinedIcon from "@mui/icons-material/EmojiEventsOutlined";
import ReportOutlinedIcon from "@mui/icons-material/ReportOutlined";
import FlagOutlinedIcon from "@mui/icons-material/FlagOutlined";
import PolicyOutlinedIcon from "@mui/icons-material/PolicyOutlined";
import FeedbackOutlinedIcon from "@mui/icons-material/FeedbackOutlined";
import ReportProblemOutlinedIcon from "@mui/icons-material/ReportProblemOutlined";
import BugReportOutlinedIcon from "@mui/icons-material/BugReportOutlined";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import CommentOutlinedIcon from "@mui/icons-material/CommentOutlined";
import GroupOutlinedIcon from "@mui/icons-material/GroupOutlined";
import ArticleOutlinedIcon from "@mui/icons-material/ArticleOutlined";

// Every admin section, in menu order. `countKey` names its number in GET /api/admin/summary.
export const adminGroups = [
	{
		title: "Review",
		items: [
			{ id: "tournaments", label: "Tournament approvals", icon: EmojiEventsOutlinedIcon, countKey: "tournaments" },
			{ id: "moderation", label: "Moderation queue", icon: ReportOutlinedIcon, countKey: "moderation", subtitle: "Posts and comments flagged as spam or reported by members." },
			{ id: "reported-messages", label: "Reported private messages", icon: FlagOutlinedIcon, countKey: "reportedMessages", subtitle: "Private messages flagged or reported by members." },
			{ id: "spam-check", label: "Spam check", icon: PolicyOutlinedIcon, subtitle: "Look through every post and comment for spam. New posts are checked as they are written." },
		],
	},
	{
		title: "Support",
		items: [
			{ id: "feedback", label: "User feedback", icon: FeedbackOutlinedIcon, countKey: "feedback", subtitle: "Suggestions and feature requests from members." },
			{ id: "errors", label: "Error reports", icon: BugReportOutlinedIcon, countKey: "errors", subtitle: "Bugs reported by members." },
			{ id: "crashes", label: "Crash reports", icon: ReportProblemOutlinedIcon, subtitle: "Saved automatically when the site breaks in someone's browser. No names are kept." },
		],
	},
	{
		title: "Records",
		items: [
			{ id: "chat-logs", label: "Chat logs", icon: ForumOutlinedIcon, subtitle: "Who talks to whom in the last 90 days; pick dates to see older chats. Opening a chat asks why, and is saved under Who looked." },
			{ id: "users", label: "Users", icon: GroupOutlinedIcon, subtitle: "Everyone with an account. Open a member to see the site from their side." },
			{ id: "posts", label: "Posts", icon: ArticleOutlinedIcon, subtitle: "Community posts. Hidden posts can be restored." },
			{ id: "comments", label: "Comments", icon: CommentOutlinedIcon, subtitle: "Every comment and reply, newest first." },
		],
	},
];

export const adminSections = adminGroups.flatMap((group) => group.items);
export const adminPath = (id) => (id ? `/admin/${id}` : "/admin");
