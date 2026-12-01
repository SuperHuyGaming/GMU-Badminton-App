import { Box, Card, CardContent, Chip, Typography } from '@mui/material';
import MilitaryTechOutlinedIcon from '@mui/icons-material/MilitaryTechOutlined';

// Achievements earned from match history, shown as plain labelled chips.
const BADGE_MAP = {
    first_win: { tier: "bronze", label: "First win", description: "Won a first recorded match" },
    streak_3: { tier: "silver", label: "3-match streak", description: "Won three matches in a row" },
    matches_10: { tier: "silver", label: "10 matches", description: "Played ten recorded matches" },
    streak_5: { tier: "gold", label: "5-match streak", description: "Won five matches in a row" },
    matches_50: { tier: "gold", label: "50 matches", description: "Played fifty recorded matches" },
};

export default function BadgeShowcase({ badges = [] }) {
    const earned = (badges || []).map((id) => ({ id, ...BADGE_MAP[id] })).filter((b) => b.label);
    if (earned.length === 0) return null;

    return (
        <Card component="section" aria-labelledby="achievements-heading">
            <CardContent>
                <Typography variant="h6" component="h2" id="achievements-heading" sx={{ mb: 1.5 }}>
                    Achievements
                </Typography>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {earned.map((b) => (
                        <Chip
                            key={b.id}
                            icon={<MilitaryTechOutlinedIcon />}
                            label={b.label}
                            title={b.description}
                            variant="outlined"
                            color={b.tier === 'gold' ? 'primary' : 'default'}
                            aria-label={`${b.label} achievement: ${b.description}`}
                        />
                    ))}
                </Box>
            </CardContent>
        </Card>
    );
}
