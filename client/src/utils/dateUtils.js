export const formatNotificationTime = (dateString) => {
    if (!dateString) return "";
    
    const date = new Date(dateString);
    const now = new Date();
    
    // Difference in hours
    const diffInMs = now - date;
    const diffInHours = diffInMs / (1000 * 60 * 60);
    
    if (diffInHours < 24) {
        // Less than 24 hours ago, just show time
        return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } else {
        // More than 24 hours ago, show Date + Time
        return date.toLocaleDateString([], { month: "short", day: "numeric" }) + 
               " at " + 
               date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
};

// Tournament days are saved as midnight UTC, which is still the evening before in the US. These read
// the day that was meant; a value with a real time of day is left alone.
export const isDayOnly = (value) => {
    const date = new Date(value);
    return !Number.isNaN(date.getTime()) && date.getTime() % 86400000 === 0;
};

export const asDay = (value) => {
    const date = new Date(value);
    return isDayOnly(value) ? new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) : date;
};

// When that day is over.
export const dayEnd = (value) => {
    const date = asDay(value);
    if (isDayOnly(value)) date.setHours(23, 59, 59, 999);
    return date;
};
