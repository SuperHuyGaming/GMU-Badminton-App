// client/src/pages/NotFound.jsx
import { Box, Button, Paper, Typography } from "@mui/material";
import SearchOffOutlinedIcon from "@mui/icons-material/SearchOffOutlined";
import { useNavigate } from "react-router-dom";

export default function NotFound() {
    const navigate = useNavigate();

    return (
        <Box sx={{ display: "flex", justifyContent: "center", py: { xs: 2, md: 8 } }}>
            <Paper variant="outlined" sx={{ p: { xs: 3, sm: 4 }, maxWidth: 520, width: "100%" }}>
                <Box
                    aria-hidden="true"
                    sx={{ width: 48, height: 48, borderRadius: "50%", display: "grid", placeItems: "center", bgcolor: "action.selected", color: "primary.main", mb: 2 }}
                >
                    <SearchOffOutlinedIcon />
                </Box>
                <Typography variant="overline" color="text.secondary" component="p">
                    Error 404
                </Typography>
                <Typography variant="h1" sx={{ mb: 1 }}>
                    Page not found
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                    The link may be broken, or the page may have been moved or removed.
                </Typography>
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                    <Button variant="contained" onClick={() => navigate("/")}>
                        Go to home
                    </Button>
                    <Button variant="outlined" onClick={() => navigate("/community")}>
                        Open community feed
                    </Button>
                </Box>
            </Paper>
        </Box>
    );
}
