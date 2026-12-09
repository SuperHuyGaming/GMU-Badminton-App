// The only skill levels the server accepts. Every skill picker uses this list.
export const SKILL_LEVELS = [
	{ value: "D Level", title: "Beginner", desc: "Just starting out or playing casually." },
	{ value: "C Level", title: "Intermediate", desc: "Plays regularly, knows basic positioning." },
	{ value: "B Level", title: "Advanced", desc: "Competitive player, strong fundamentals." },
];

export const isSkillLevel = (value) => SKILL_LEVELS.some((s) => s.value === value);
