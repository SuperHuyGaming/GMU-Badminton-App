// server/tests/feedback.test.js
require("dotenv").config();
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

jest.mock("../utils/notifyAdmins", () => jest.fn().mockResolvedValue());

const feedbackRoutes = require("../routes/feedback");
const Feedback = require("../models/Feedback");
const Notification = require("../models/Notification");
const notifyAdmins = require("../utils/notifyAdmins");

const JWT_SECRET = process.env.JWT_SECRET || "gmu_badminton_super_secret_key_2026";
const regularUserId = "650000000000000000000001";
const regularUserToken = jwt.sign(
	{ id: regularUserId, userId: regularUserId, role: "user", username: "RegularPlayer", email: "player@gmu.edu" },
	JWT_SECRET
);
const adminId = "650000000000000000000002";
const adminToken = jwt.sign(
	{ id: adminId, userId: adminId, role: "admin", username: "AppAdmin", email: "admin@gmu.edu" },
	JWT_SECRET
);

const app = express();
app.use(express.json());
app.use("/api/feedback", feedbackRoutes);

describe("Feedback & Error Reporting API", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	describe("POST /api/feedback/upload (Picture & Screenshot Uploads)", () => {
		it("uploads an image file and returns an imageUrl", async () => {
			const dummyPngBuffer = Buffer.from(
				"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
				"base64"
			);

			const res = await request(app)
				.post("/api/feedback/upload")
				.attach("image", dummyPngBuffer, "screenshot.png");

			expect(res.status).toBe(200);
			expect(res.body.success).toBe(true);
			expect(res.body.imageUrl).toBeDefined();
			expect(typeof res.body.imageUrl).toBe("string");
		});

		it("returns 400 if no image file is provided in request", async () => {
			const res = await request(app).post("/api/feedback/upload");
			expect(res.status).toBe(400);
			expect(res.body.message).toContain("No image file provided");
		});

		it("returns 400 if non-image file format is uploaded", async () => {
			const textBuffer = Buffer.from("hello text file", "utf8");
			const res = await request(app)
				.post("/api/feedback/upload")
				.attach("image", textBuffer, "badfile.txt");

			expect(res.status).toBe(400);
			expect(res.body.message).toContain("Invalid file format");
		});
	});

	describe("POST /api/feedback (Public & Authenticated Submissions)", () => {
		it("allows a guest user to submit a bug report with attached screenshots", async () => {
			let saved = null;
			jest.spyOn(Feedback.prototype, "save").mockImplementation(function () {
				saved = this.toObject();
				return Promise.resolve(saved);
			});

			const res = await request(app)
				.post("/api/feedback")
				.send({
					type: "bug",
					title: "Courts tab fails to load on mobile",
					description: "When opening the courts tab on iOS Safari, the spinner keeps turning.",
					severity: "high",
					pageUrl: "/courts",
					userName: "Guest Tester",
					userEmail: "guest@example.com",
					images: ["https://res.cloudinary.com/demo/image/upload/sample.jpg"],
				});

			expect(res.status).toBe(201);
			expect(res.body.success).toBe(true);
			expect(res.body.message).toContain("Thank you for your feedback");
			expect(saved).toBeDefined();
			expect(saved.title).toBe("Courts tab fails to load on mobile");
			expect(saved.images).toHaveLength(1);
			expect(saved.images[0]).toContain("sample.jpg");
			// Live socket payload carries imageCount and leaves out raw images.
			expect(notifyAdmins).toHaveBeenCalledWith(
				undefined,
				"feedbackCreated",
				expect.objectContaining({
					title: "Courts tab fails to load on mobile",
					imageCount: 1,
				})
			);
			expect(notifyAdmins.mock.calls[0][2].images).toBeUndefined();
		});

		it("associates submission with authenticated user and handles multiple images", async () => {
			let createdPayload = null;
			jest.spyOn(Feedback.prototype, "save").mockImplementation(function () {
				createdPayload = this.toObject();
				return Promise.resolve(createdPayload);
			});

			const res = await request(app)
				.post("/api/feedback")
				.set("Authorization", `Bearer ${regularUserToken}`)
				.send({
					type: "feature",
					title: "Add doubles tournament bracket format",
					description: "Would love to see round robin pools before single elimination brackets.",
					pageUrl: "/tournaments",
					images: [
						"https://example.com/mock-bracket-1.png",
						"https://example.com/mock-bracket-2.png",
						"https://example.com/mock-bracket-3.png",
						"https://example.com/mock-bracket-4.png",
						"https://example.com/mock-bracket-5.png", // exceeds max 4
					],
				});

			expect(res.status).toBe(201);
			expect(createdPayload).toBeDefined();
			expect(createdPayload.user.toString()).toBe(regularUserId);
			expect(createdPayload.type).toBe("feature");
			expect(createdPayload.status).toBe("pending");
			expect(createdPayload.images).toHaveLength(4); // capped at 4
		});

		it("rejects submission if title is missing or too short", async () => {
			const res = await request(app)
				.post("/api/feedback")
				.send({
					type: "bug",
					title: "ab",
					description: "Something is broken here and there.",
				});

			expect(res.status).toBe(400);
			expect(res.body.message).toContain("Title must be at least 3 characters");
		});

		it("rejects submission if description is missing or too short", async () => {
			const res = await request(app)
				.post("/api/feedback")
				.send({
					type: "bug",
					title: "Buttons are unclickable",
					description: "bad",
				});

			expect(res.status).toBe(400);
			expect(res.body.message).toContain("Description must be at least 5 characters");
		});

		it("rejects submission if userEmail format is invalid", async () => {
			const res = await request(app)
				.post("/api/feedback")
				.send({
					type: "feedback",
					title: "Great platform update",
					description: "The new UI is much smoother and responsive.",
					userEmail: "not-an-email",
				});

			expect(res.status).toBe(400);
			expect(res.body.message).toContain("valid email address");
		});

		it("sanitizes script tags in title, description, and pageUrl", async () => {
			let saved = null;
			jest.spyOn(Feedback.prototype, "save").mockImplementation(function () {
				saved = this.toObject();
				return Promise.resolve(saved);
			});

			const res = await request(app)
				.post("/api/feedback")
				.send({
					type: "bug",
					title: "Malicious <script>alert('xss')</script> Bug",
					description: "Testing sanitization <img src=x onerror=alert(1)> description details",
					pageUrl: "/tournaments?test=<script>bad()</script>",
				});

			expect(res.status).toBe(201);
			expect(saved.title).not.toContain("<script>");
			expect(saved.description).not.toContain("<img src=x");
			expect(saved.pageUrl).not.toContain("<script>");
		});
	});

	describe("Admin Feedback Management Routes", () => {
		describe("Security & Role Checks", () => {
			it("returns 401 when unauthenticated user calls admin endpoints", async () => {
				expect((await request(app).get("/api/feedback/admin")).status).toBe(401);
				expect((await request(app).get("/api/feedback/admin/650000000000000000000101")).status).toBe(401);
			});

			it("returns 403 when non-admin user calls admin endpoints", async () => {
				const listRes = await request(app)
					.get("/api/feedback/admin")
					.set("Authorization", `Bearer ${regularUserToken}`);
				expect(listRes.status).toBe(403);

				const detailRes = await request(app)
					.get("/api/feedback/admin/650000000000000000000101")
					.set("Authorization", `Bearer ${regularUserToken}`);
				expect(detailRes.status).toBe(403);
			});
		});

		describe("GET /api/feedback/admin", () => {
			it("fetches paged feedback list without images, with imageCount and counts", async () => {
				const mockFeedbackList = [
					{
						_id: "650000000000000000000101",
						type: "bug",
						title: "Bracket score update delay",
						status: "pending",
						severity: "high",
						imageCount: 2,
						createdAt: new Date(),
					},
					{
						_id: "650000000000000000000102",
						type: "feature",
						title: "Dark mode contrast in scoreboard",
						status: "resolved",
						severity: "medium",
						imageCount: 0,
						createdAt: new Date(),
					},
				];

				const aggSpy = jest.spyOn(Feedback, "aggregate").mockResolvedValue(mockFeedbackList);
				jest.spyOn(Feedback, "countDocuments")
					.mockResolvedValueOnce(2) // filtered total
					.mockResolvedValueOnce(2) // scope total
					.mockResolvedValueOnce(1) // pending
					.mockResolvedValueOnce(0) // in_progress
					.mockResolvedValueOnce(1) // resolved
					.mockResolvedValueOnce(0); // dismissed

				const res = await request(app)
					.get("/api/feedback/admin")
					.set("Authorization", `Bearer ${adminToken}`);

				expect(res.status).toBe(200);
				expect(res.body.feedback).toHaveLength(2);
				expect(res.body.feedback[0].imageCount).toBe(2);
				expect(res.body.feedback[0].images).toBeUndefined();
				expect(res.body.total).toBe(2);
				expect(res.body.page).toBe(1);
				expect(res.body.limit).toBe(25);
				expect(res.body.counts).toEqual({
					total: 2,
					pending: 1,
					inProgress: 0,
					resolved: 1,
					dismissed: 0,
				});

				const pipeline = aggSpy.mock.calls[0][0];
				const projectStage = pipeline.find((s) => s.$project).$project;
				expect(projectStage.images).toBeUndefined();
				expect(projectStage.imageCount).toEqual({ $cond: [{ $isArray: "$images" }, { $size: "$images" }, 0] });
			});

			it("applies paging, filters, and escaped text search over title, description, and userName", async () => {
				const aggSpy = jest.spyOn(Feedback, "aggregate").mockResolvedValue([]);
				const countSpy = jest.spyOn(Feedback, "countDocuments").mockResolvedValue(0);

				const res = await request(app)
					.get(`/api/feedback/admin?page=3&limit=10&status=pending&type=feature,feedback&scope=feature,feedback&severity=high&q=${encodeURIComponent("a.b*(")}`)
					.set("Authorization", `Bearer ${adminToken}`);

				expect(res.status).toBe(200);
				expect(res.body).toMatchObject({ page: 3, limit: 10, total: 0 });

				const pipeline = aggSpy.mock.calls[0][0];
				const match = pipeline.find((s) => s.$match).$match;
				expect(match).toEqual({
					status: "pending",
					type: { $in: ["feature", "feedback"] },
					severity: "high",
					$or: [
						{ title: { $regex: "a\\.b\\*\\(", $options: "i" } },
						{ description: { $regex: "a\\.b\\*\\(", $options: "i" } },
						{ userName: { $regex: "a\\.b\\*\\(", $options: "i" } },
					],
				});
				expect(pipeline.find((s) => s.$skip).$skip).toBe(20);
				expect(pipeline.find((s) => s.$limit).$limit).toBe(10);
				// Filtered total uses match; status counts use scope only.
				expect(countSpy.mock.calls[0][0]).toEqual(match);
				expect(countSpy.mock.calls[1][0]).toEqual({ type: { $in: ["feature", "feedback"] } });
			});

			it("ignores invalid or operator-injected status, severity, type, and search params", async () => {
				const aggSpy = jest.spyOn(Feedback, "aggregate").mockResolvedValue([]);
				jest.spyOn(Feedback, "countDocuments").mockResolvedValue(0);

				const res = await request(app)
					.get("/api/feedback/admin?status[$ne]=resolved&severity[$ne]=low&type[$ne]=bug&q[$ne]=x&page=-2&limit=999")
					.set("Authorization", `Bearer ${adminToken}`);

				expect(res.status).toBe(200);
				expect(res.body).toMatchObject({ page: 1, limit: 100 });
				const match = aggSpy.mock.calls[0][0].find((s) => s.$match).$match;
				expect(match).toEqual({});
			});
		});

		describe("GET /api/feedback/admin/:id", () => {
			it("returns the full report with images and populated user", async () => {
				const fullReport = {
					_id: "650000000000000000000101",
					type: "bug",
					title: "Bracket score update delay",
					description: "Full description here",
					status: "pending",
					severity: "high",
					images: ["data:image/png;base64,abc123"],
					user: { _id: regularUserId, name: "Regular Player", email: "player@gmu.edu", role: "user" },
					userName: "Regular Player",
					userEmail: "player@gmu.edu",
				};

				const populate = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(fullReport) });
				jest.spyOn(Feedback, "findById").mockReturnValue({ populate });

				const res = await request(app)
					.get("/api/feedback/admin/650000000000000000000101")
					.set("Authorization", `Bearer ${adminToken}`);

				expect(res.status).toBe(200);
				expect(res.body.feedback).toEqual(fullReport);
				expect(populate).toHaveBeenCalledWith("user", "name email firstName lastName role");
			});

			it("returns 400 for invalid ObjectId format", async () => {
				const res = await request(app)
					.get("/api/feedback/admin/not-a-valid-id")
					.set("Authorization", `Bearer ${adminToken}`);

				expect(res.status).toBe(400);
				expect(res.body.message).toContain("Invalid feedback ID format");
			});

			it("returns 404 when report does not exist", async () => {
				const populate = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
				jest.spyOn(Feedback, "findById").mockReturnValue({ populate });

				const res = await request(app)
					.get("/api/feedback/admin/650000000000000000000999")
					.set("Authorization", `Bearer ${adminToken}`);

				expect(res.status).toBe(404);
			});
		});

		describe("POST /api/feedback/admin/:id/reply", () => {
			const id = "650000000000000000000105";
			const reply = (text, token = adminToken) =>
				request(app).post(`/api/feedback/admin/${id}/reply`).set("Authorization", `Bearer ${token}`).send({ reply: text });

			it("tells the member and saves the reply", async () => {
				const doc = { _id: id, title: "Broken link", user: regularUserId, save: jest.fn() };
				jest.spyOn(Feedback, "findById").mockResolvedValue(doc);
				const notify = jest.spyOn(Notification, "create").mockResolvedValue({});
				const res = await reply("  Fixed, thank you!  ");
				expect(res.status).toBe(200);
				expect(doc.reply).toBe("Fixed, thank you!");
				expect(notify).toHaveBeenCalledWith(expect.objectContaining({ targetUserId: regularUserId, message: 'Reply to your report "Broken link": Fixed, thank you!' }));
			});

			it("refuses members, empty replies and guests' reports", async () => {
				const notify = jest.spyOn(Notification, "create").mockResolvedValue({});
				expect((await reply("hi", regularUserToken)).status).toBe(403);
				for (const bad of ["", "  ", "x".repeat(501), { $ne: 1 }]) expect((await reply(bad)).status).toBe(400);
				jest.spyOn(Feedback, "findById").mockResolvedValue({ _id: id, title: "x", user: null });
				expect((await reply("hi")).status).toBe(400);
				expect(notify).not.toHaveBeenCalled();
			});
		});

		describe("PATCH /api/feedback/admin/:id", () => {
			it("updates feedback status, admin notes, and images", async () => {
				const mockDoc = {
					_id: "650000000000000000000105",
					status: "pending",
					adminNotes: "",
					images: [],
					save: jest.fn().mockResolvedValue(true),
				};
				jest.spyOn(Feedback, "findById").mockResolvedValue(mockDoc);

				const res = await request(app)
					.patch("/api/feedback/admin/650000000000000000000105")
					.set("Authorization", `Bearer ${adminToken}`)
					.send({
						status: "in_progress",
						adminNotes: "Investigating WebSocket reconnect event on courts tab.",
						images: ["https://example.com/resolved-fix.png"],
					});

				expect(res.status).toBe(200);
				expect(res.body.success).toBe(true);
				expect(mockDoc.status).toBe("in_progress");
				expect(mockDoc.adminNotes).toContain("Investigating WebSocket");
				expect(mockDoc.images).toHaveLength(1);
				expect(mockDoc.save).toHaveBeenCalled();
				// Live socket payload carries imageCount and no raw image data.
				expect(notifyAdmins).toHaveBeenCalledWith(
					undefined,
					"feedbackUpdated",
					expect.objectContaining({
						_id: "650000000000000000000105",
						status: "in_progress",
						imageCount: 1,
					})
				);
				expect(notifyAdmins.mock.calls[0][2].images).toBeUndefined();
			});

			it("rejects invalid status", async () => {
				const mockDoc = {
					_id: "650000000000000000000105",
					status: "pending",
					save: jest.fn(),
				};
				jest.spyOn(Feedback, "findById").mockResolvedValue(mockDoc);

				const res = await request(app)
					.patch("/api/feedback/admin/650000000000000000000105")
					.set("Authorization", `Bearer ${adminToken}`)
					.send({ status: "invalid_status" });

				expect(res.status).toBe(400);
				expect(res.body.message).toContain("Invalid status value");
			});

			it("returns 404 if feedback report does not exist", async () => {
				jest.spyOn(Feedback, "findById").mockResolvedValue(null);

				const res = await request(app)
					.patch("/api/feedback/admin/650000000000000000000999")
					.set("Authorization", `Bearer ${adminToken}`)
					.send({ status: "resolved" });

				expect(res.status).toBe(404);
			});

			it("returns 400 for invalid ObjectId format", async () => {
				const res = await request(app)
					.patch("/api/feedback/admin/not-a-valid-id")
					.set("Authorization", `Bearer ${adminToken}`)
					.send({ status: "resolved" });

				expect(res.status).toBe(400);
				expect(res.body.message).toContain("Invalid feedback ID format");
			});
		});

		describe("DELETE /api/feedback/admin/:id", () => {
			it("permanently deletes feedback report", async () => {
				jest.spyOn(Feedback, "findByIdAndDelete").mockResolvedValue({
					_id: "650000000000000000000105",
				});

				const res = await request(app)
					.delete("/api/feedback/admin/650000000000000000000105")
					.set("Authorization", `Bearer ${adminToken}`);

				expect(res.status).toBe(200);
				expect(res.body.success).toBe(true);
				expect(res.body.message).toContain("permanently deleted");
			});

			it("returns 404 when deleting nonexistent feedback report", async () => {
				jest.spyOn(Feedback, "findByIdAndDelete").mockResolvedValue(null);

				const res = await request(app)
					.delete("/api/feedback/admin/650000000000000000000999")
					.set("Authorization", `Bearer ${adminToken}`);

				expect(res.status).toBe(404);
			});

			it("returns 400 for invalid ObjectId format", async () => {
				const res = await request(app)
					.delete("/api/feedback/admin/bad-id")
					.set("Authorization", `Bearer ${adminToken}`);

				expect(res.status).toBe(400);
			});
		});
	});
});
