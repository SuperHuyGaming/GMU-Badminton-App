// What the image upload route takes (server/routes/upload.js). Naming the types in `accept` also lets
// iPhones hand over a JPEG instead of their own HEIC format.
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_TOO_BIG = "That photo is over 5 MB. Please pick a smaller one.";
