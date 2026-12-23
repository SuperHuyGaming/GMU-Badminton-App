// server/tests/uploadMedia.test.js
require("dotenv").config();
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const fs = require("fs");
const path = require("path");
const os = require("os");
const cloudinary = require("cloudinary").v2;

const uploadRoutes = require("../routes/upload");

const JWT_SECRET = process.env.JWT_SECRET || "gmu_badminton_super_secret_key_2026";
const testUserId = "650000000000000000000088";
const testUserToken = jwt.sign(
	{ id: testUserId, userId: testUserId, role: "user", username: "MediaTester", email: "media@gmu.edu" },
	JWT_SECRET
);

const app = express();
app.use(express.json());
app.use("/api/upload", uploadRoutes);

describe("Media Upload Routes (Disk-Storage Video & Audio Streaming)", () => {
	const uploadDir = path.join(os.tmpdir(), "gmu_badminton_uploads");
	const savedEnv = { ...process.env };

	beforeEach(() => {
		jest.clearAllMocks();
		process.env.CLOUDINARY_CLOUD_NAME = "mock_cloud";
	});

	afterEach(() => {
		process.env = { ...savedEnv };
		jest.restoreAllMocks();
	});

	describe("Authentication Guards", () => {
		it("rejects unauthenticated POST /api/upload/video with 401", async () => {
			const res = await request(app).post("/api/upload/video");
			expect(res.status).toBe(401);
		});

		it("rejects unauthenticated POST /api/upload/audio with 401", async () => {
			const res = await request(app).post("/api/upload/audio");
			expect(res.status).toBe(401);
		});
	});

	describe("POST /api/upload/image without Cloudinary keys (local test site)", () => {
		// A 1x1 PNG.
		const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

		it("gives a chat photo a stand-in address instead of crashing", async () => {
			const res = await request(app)
				.post("/api/upload/image")
				.set("Authorization", `Bearer ${testUserToken}`)
				.field("type", "postAttachment")
				.attach("image", png, { filename: "dot.png", contentType: "image/png" });
			expect(res.status).toBe(200);
			expect(res.body.imageUrl).toMatch(/^https:\/\/res\.cloudinary\.com\/mock_cloud\/image\/upload\//);
		});

		it("says photo uploads aren't set up for a profile photo, rather than saving a stand-in", async () => {
			const res = await request(app)
				.post("/api/upload/image")
				.set("Authorization", `Bearer ${testUserToken}`)
				.field("type", "profilePic")
				.attach("image", png, { filename: "dot.png", contentType: "image/png" });
			expect(res.status).toBe(503);
		});

		it("says which photo types work, instead of failing, for one it can't take (HEIC)", async () => {
			for (const [path, field] of [["image", "image"], ["images", "images"]]) {
				const res = await request(app)
					.post(`/api/upload/${path}`)
					.set("Authorization", `Bearer ${testUserToken}`)
					.attach(field, png, { filename: "photo.heic", contentType: "image/heic" });
				expect(res.status).toBe(400);
				expect(res.body.message).toMatch(/Only JPEG, PNG, WEBP, and GIF/);
			}
		});

		it("says so when a photo is over 5 MB", async () => {
			const res = await request(app)
				.post("/api/upload/image")
				.set("Authorization", `Bearer ${testUserToken}`)
				.attach("image", Buffer.alloc(5 * 1024 * 1024 + 1), { filename: "big.png", contentType: "image/png" });
			expect(res.status).toBe(413);
		});

		it("never uses a stand-in in production", async () => {
			process.env.NODE_ENV = "production";
			const res = await request(app)
				.post("/api/upload/image")
				.set("Authorization", `Bearer ${testUserToken}`)
				.field("type", "postAttachment")
				.attach("image", png, { filename: "dot.png", contentType: "image/png" });
			expect(res.status).toBe(503);
		});
	});

	describe("POST /api/upload/video", () => {
		it("returns 400 if no video file is provided", async () => {
			const res = await request(app)
				.post("/api/upload/video")
				.set("Authorization", `Bearer ${testUserToken}`);

			expect(res.status).toBe(400);
			expect(res.body.message).toContain("No video provided");
		});

		it("returns 400 if invalid video MIME type is uploaded", async () => {
			const textBuffer = Buffer.from("plain text instead of video", "utf-8");
			const res = await request(app)
				.post("/api/upload/video")
				.set("Authorization", `Bearer ${testUserToken}`)
				.attach("video", textBuffer, "document.txt");

			expect(res.status).toBe(400);
			expect(res.body.message).toContain("Invalid file format");
		});

		it("successfully uploads valid MP4 video and cleans up disk file", async () => {
			const dummyVideoBuffer = Buffer.from("fake-mp4-video-stream-content-bytes", "utf-8");

			const unlinkSpy = jest.spyOn(fs.promises, "unlink");

			const res = await request(app)
				.post("/api/upload/video")
				.set("Authorization", `Bearer ${testUserToken}`)
				.attach("video", dummyVideoBuffer, {
					filename: "badminton_smash.mp4",
					contentType: "video/mp4",
				});

			expect(res.status).toBe(200);
			expect(res.body.message).toContain("Video uploaded successfully");
			expect(res.body.videoUrl).toBeDefined();
			expect(typeof res.body.videoUrl).toBe("string");
			expect(res.body.videoThumbnail).toBeDefined();

			// Guaranteed resource cleanup: unlink must have been called
			expect(unlinkSpy).toHaveBeenCalled();
			unlinkSpy.mockRestore();
		});

		it("successfully uploads valid WebM video file", async () => {
			const dummyWebmBuffer = Buffer.from("fake-webm-video-bytes", "utf-8");

			const res = await request(app)
				.post("/api/upload/video")
				.set("Authorization", `Bearer ${testUserToken}`)
				.attach("video", dummyWebmBuffer, {
					filename: "rally_clip.webm",
					contentType: "video/webm",
				});

			expect(res.status).toBe(200);
			expect(res.body.videoUrl).toBeDefined();
		});

		it("invokes Cloudinary upload when configured and extracts media metadata", async () => {
			const originalCloud = process.env.CLOUDINARY_CLOUD_NAME;
			process.env.CLOUDINARY_CLOUD_NAME = "real_cloud_prod";

			const uploadSpy = jest.spyOn(cloudinary.uploader, "upload").mockResolvedValueOnce({
				secure_url: "https://res.cloudinary.com/real_cloud_prod/video/upload/v1234/videos/smash.mp4",
				duration: 15.4,
				width: 1920,
				height: 1080,
			});

			const dummyVideoBuffer = Buffer.from("production-video-sample", "utf-8");
			const res = await request(app)
				.post("/api/upload/video")
				.set("Authorization", `Bearer ${testUserToken}`)
				.attach("video", dummyVideoBuffer, {
					filename: "match_final.mp4",
					contentType: "video/mp4",
				});

			expect(res.status).toBe(200);
			expect(uploadSpy).toHaveBeenCalledWith(
				expect.stringContaining(uploadDir),
				expect.objectContaining({ resource_type: "video" })
			);
			expect(res.body.videoUrl).toBe("https://res.cloudinary.com/real_cloud_prod/video/upload/v1234/videos/smash.mp4");
			expect(res.body.videoDuration).toBe(15.4);
			expect(res.body.videoWidth).toBe(1920);

			process.env.CLOUDINARY_CLOUD_NAME = originalCloud;
			uploadSpy.mockRestore();
		});

		it("returns 500 and cleans up disk if Cloudinary upload throws", async () => {
			const originalCloud = process.env.CLOUDINARY_CLOUD_NAME;
			process.env.CLOUDINARY_CLOUD_NAME = "real_cloud_prod";

			const uploadSpy = jest.spyOn(cloudinary.uploader, "upload").mockRejectedValueOnce(
				new Error("Cloudinary connection timeout")
			);
			const unlinkSpy = jest.spyOn(fs.promises, "unlink");

			const dummyVideoBuffer = Buffer.from("video-timeout-test", "utf-8");
			const res = await request(app)
				.post("/api/upload/video")
				.set("Authorization", `Bearer ${testUserToken}`)
				.attach("video", dummyVideoBuffer, {
					filename: "timeout.mp4",
					contentType: "video/mp4",
				});

			expect(res.status).toBe(500);
			expect(res.body.message).toContain("Server error during video upload");
			expect(unlinkSpy).toHaveBeenCalled();

			process.env.CLOUDINARY_CLOUD_NAME = originalCloud;
			uploadSpy.mockRestore();
			unlinkSpy.mockRestore();
		});
	});

	describe("POST /api/upload/audio", () => {
		it("returns 400 if no audio file is provided", async () => {
			const res = await request(app)
				.post("/api/upload/audio")
				.set("Authorization", `Bearer ${testUserToken}`);

			expect(res.status).toBe(400);
			expect(res.body.message).toContain("No audio provided");
		});

		it("returns 400 if invalid audio MIME type is uploaded", async () => {
			const textBuffer = Buffer.from("not audio content", "utf-8");
			const res = await request(app)
				.post("/api/upload/audio")
				.set("Authorization", `Bearer ${testUserToken}`)
				.attach("audio", textBuffer, "sound.exe");

			expect(res.status).toBe(400);
			expect(res.body.message).toContain("Invalid file format");
		});

		it("successfully uploads MP3 audio and returns audioUrl & duration", async () => {
			const dummyAudioBuffer = Buffer.from("fake-mp3-audio-bytes-content", "utf-8");
			const unlinkSpy = jest.spyOn(fs.promises, "unlink");

			const res = await request(app)
				.post("/api/upload/audio")
				.set("Authorization", `Bearer ${testUserToken}`)
				.attach("audio", dummyAudioBuffer, {
					filename: "coach_memo.mp3",
					contentType: "audio/mpeg",
				});

			expect(res.status).toBe(200);
			expect(res.body.message).toContain("Audio uploaded successfully");
			expect(res.body.audioUrl).toBeDefined();
			expect(typeof res.body.audioUrl).toBe("string");
			expect(res.body.audioDuration).toBeDefined();

			expect(unlinkSpy).toHaveBeenCalled();
			unlinkSpy.mockRestore();
		});

		it("successfully uploads WAV audio file with Cloudinary streaming", async () => {
			const originalCloud = process.env.CLOUDINARY_CLOUD_NAME;
			process.env.CLOUDINARY_CLOUD_NAME = "real_cloud_prod";

			const uploadSpy = jest.spyOn(cloudinary.uploader, "upload").mockResolvedValueOnce({
				secure_url: "https://res.cloudinary.com/real_cloud_prod/video/upload/v1234/audio/note.wav",
				duration: 6.5,
			});

			const dummyAudioBuffer = Buffer.from("fake-wav-stream-bytes", "utf-8");
			const res = await request(app)
				.post("/api/upload/audio")
				.set("Authorization", `Bearer ${testUserToken}`)
				.attach("audio", dummyAudioBuffer, {
					filename: "court_announcement.wav",
					contentType: "audio/wav",
				});

			expect(res.status).toBe(200);
			expect(uploadSpy).toHaveBeenCalledWith(
				expect.stringContaining(uploadDir),
				expect.objectContaining({ resource_type: "video" })
			);
			expect(res.body.audioUrl).toBe("https://res.cloudinary.com/real_cloud_prod/video/upload/v1234/audio/note.wav");
			expect(res.body.audioDuration).toBe(6.5);

			process.env.CLOUDINARY_CLOUD_NAME = originalCloud;
			uploadSpy.mockRestore();
		});
	});
});

describe("Photo uploads that fail halfway", () => {
	const { PassThrough } = require("stream");
	const User = require("../models/User");
	const png = { filename: "me.png", contentType: "image/png" };
	// Answers each upload in turn: an address, or an error.
	const uploadsAnswer = (...answers) =>
		jest.spyOn(cloudinary.uploader, "upload_stream").mockImplementation((options, done) => {
			const answer = answers.shift();
			const stream = new PassThrough();
			stream.on("finish", () => (answer instanceof Error ? done(answer) : done(undefined, answer)));
			stream.resume();
			return stream;
		});
	let destroy;

	beforeEach(() => {
		destroy = jest.spyOn(cloudinary.uploader, "destroy").mockResolvedValue({ result: "ok" });
	});
	afterEach(() => jest.restoreAllMocks());

	it("answers, and takes the photo back, when the account can't be saved", async () => {
		uploadsAnswer({ secure_url: "https://res.cloudinary.com/x/a.png", public_id: "a" });
		jest.spyOn(User, "findByIdAndUpdate").mockReturnValue({ select: () => Promise.reject(new Error("connection lost")) });
		const res = await request(app)
			.post("/api/upload/image")
			.set("Authorization", `Bearer ${testUserToken}`)
			.field("type", "profilePic")
			.attach("image", Buffer.from("x"), png);
		expect(res.status).toBe(500);
		expect(destroy).toHaveBeenCalledWith("a");
	});

	it("keeps none of several photos when one fails", async () => {
		uploadsAnswer({ secure_url: "https://res.cloudinary.com/x/a.png", public_id: "a" }, new Error("too busy"));
		const res = await request(app)
			.post("/api/upload/images")
			.set("Authorization", `Bearer ${testUserToken}`)
			.attach("images", Buffer.from("x"), png)
			.attach("images", Buffer.from("y"), png);
		expect(res.status).toBe(500);
		expect(destroy.mock.calls).toEqual([["a"]]);
	});

	it("never answers with a stand-in video or audio address on the live server", async () => {
		const saved = { env: process.env.NODE_ENV, cloud: process.env.CLOUDINARY_CLOUD_NAME };
		process.env.NODE_ENV = "production";
		process.env.CLOUDINARY_CLOUD_NAME = "mock_cloud";
		try {
			for (const [kind, name, contentType] of [["video", "a.mp4", "video/mp4"], ["audio", "a.mp3", "audio/mpeg"]]) {
				const res = await request(app)
					.post(`/api/upload/${kind}`)
					.set("Authorization", `Bearer ${testUserToken}`)
					.attach(kind, Buffer.from("x"), { filename: name, contentType });
				expect(res.status).toBe(503);
			}
		} finally {
			process.env.NODE_ENV = saved.env;
			if (saved.cloud === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
			else process.env.CLOUDINARY_CLOUD_NAME = saved.cloud;
		}
	});
});
